//! A local, line-based request channel between two processes of the same Windows user
//! (stage P, ADR 0037): the open Haoua window serves it, and `Haoua Studio.exe --mcp`, started
//! by an AI app, asks it. It is also the lock that keeps one copy of Haoua per profile folder
//! (ADR 0064). A Windows named pipe that:
//! - only the user who created it can open (its access list names the owner, and the system);
//! - refuses connections from other computers;
//! - can't be created first by another program under the same name, since the first
//!   instance must be ours.
//!
//! No network port is opened. A request is one line of text and so is its answer.

use std::io::{self, BufRead, BufReader, Write};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

/// The pipe's path for a name: `\\.\pipe\<name>`.
pub fn pipe_path(name: &str) -> PathBuf {
    PathBuf::from(format!(r"\\.\pipe\{name}"))
}

/// Why a request got no answer.
#[derive(Debug, PartialEq, Eq)]
pub enum Unanswered {
    /// Nobody serves the pipe: Haoua isn't open, or the setting is off.
    NotServed,
    /// The connection broke or timed out.
    Failed(String),
}

/// Sends one line and returns the answer line. Busy pipes are retried for a few seconds.
pub fn request(name: &str, line: &str, wait: Duration) -> Result<String, Unanswered> {
    let started = Instant::now();
    let mut pipe = loop {
        match std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(pipe_path(name))
        {
            Ok(pipe) => break pipe,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                return Err(Unanswered::NotServed);
            }
            // ERROR_PIPE_BUSY: every instance is in use for a moment.
            Err(error) if error.raw_os_error() == Some(231) && started.elapsed() < wait => {
                thread::sleep(Duration::from_millis(50));
            }
            Err(error) => return Err(Unanswered::Failed(error.to_string())),
        }
    };
    let mut message = line.replace('\n', " ");
    message.push('\n');
    pipe.write_all(message.as_bytes())
        .map_err(|error| Unanswered::Failed(error.to_string()))?;
    let mut answer = String::new();
    BufReader::new(pipe)
        .read_line(&mut answer)
        .map_err(|error| Unanswered::Failed(error.to_string()))?;
    if answer.is_empty() {
        return Err(Unanswered::Failed(
            "the window closed the connection".into(),
        ));
    }
    Ok(answer.trim_end_matches(['\r', '\n']).to_string())
}

/// A running server; dropping it doesn't stop it, `stop` does.
pub struct Server {
    name: String,
    stopping: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Server {
    /// Stops taking connections. Connections being answered finish.
    pub fn stop(mut self) {
        self.stopping.store(true, Ordering::SeqCst);
        // The server waits for a connection: one more, from here, wakes it to see the flag.
        let _ = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .open(pipe_path(&self.name));
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

/// Serves `name`: each connection's line goes to `answer` on a thread of its own, and what it
/// returns is written back. Fails if the name is already served, by Haoua or anything else.
#[cfg(windows)]
pub fn serve(
    name: &str,
    answer: impl Fn(String) -> String + Send + Sync + 'static,
) -> io::Result<Server> {
    let first = windows::create(name, true)?;
    let stopping = Arc::new(AtomicBool::new(false));
    let flag = stopping.clone();
    let owned = name.to_string();
    let answer = Arc::new(answer);
    let thread = thread::spawn(move || {
        let mut next = Some(first);
        while !flag.load(Ordering::SeqCst) {
            let instance = match next.take() {
                Some(instance) => instance,
                None => match windows::create(&owned, false) {
                    Ok(instance) => instance,
                    Err(_) => {
                        thread::sleep(Duration::from_millis(200));
                        continue;
                    }
                },
            };
            let connected = windows::wait_for_client(&instance);
            if flag.load(Ordering::SeqCst) {
                break;
            }
            // The next instance before this one can close: while the server runs, the name is
            // never free for another process to take (ADR 0064).
            next = windows::create(&owned, false).ok();
            if connected.is_err() {
                continue;
            }
            let answer = answer.clone();
            thread::spawn(move || {
                let _ = exchange(instance.into(), |line| answer(line));
            });
        }
    });
    Ok(Server {
        name: name.to_string(),
        stopping,
        thread: Some(thread),
    })
}

/// Reads one line, answers it, and makes sure the answer reaches the other side.
fn exchange(pipe: std::fs::File, answer: impl Fn(String) -> String) -> io::Result<()> {
    let mut reader = BufReader::new(pipe);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut reply = answer(line.trim_end_matches(['\r', '\n']).to_string()).replace('\n', " ");
    reply.push('\n');
    let mut pipe = reader.into_inner();
    pipe.write_all(reply.as_bytes())?;
    // FlushFileBuffers: waits until the client has read it, before the handle closes.
    pipe.sync_all()
}

#[cfg(windows)]
#[allow(unsafe_code)]
mod windows {
    use std::fs::File;
    use std::io;
    use std::os::windows::io::{FromRawHandle, OwnedHandle};
    use std::ptr;

    use windows_sys::Win32::Foundation::{
        ERROR_PIPE_CONNECTED, GetLastError, HLOCAL, INVALID_HANDLE_VALUE, LocalFree,
    };
    use windows_sys::Win32::Security::Authorization::{
        ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
    };
    use windows_sys::Win32::Security::{PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES};
    use windows_sys::Win32::Storage::FileSystem::{
        FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX,
    };
    use windows_sys::Win32::System::Pipes::{
        ConnectNamedPipe, CreateNamedPipeW, PIPE_READMODE_BYTE, PIPE_REJECT_REMOTE_CLIENTS,
        PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES, PIPE_WAIT,
    };

    /// Full access for the pipe's owner (the user who started Haoua) and the system, nobody
    /// else; `P` stops anything being inherited into the list.
    const ACCESS: &str = "D:P(A;;GA;;;OW)(A;;GA;;;SY)";
    const BUFFER: u32 = 64 * 1024;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// One instance of the pipe, waiting for a client.
    pub struct Instance(OwnedHandle);

    pub fn create(name: &str, first: bool) -> io::Result<Instance> {
        let path = wide(&format!(r"\\.\pipe\{name}"));
        let access = wide(ACCESS);
        let mut descriptor: PSECURITY_DESCRIPTOR = ptr::null_mut();
        // SAFETY: `access` is a NUL-terminated UTF-16 string that lives for the call, and
        // `descriptor` is a valid place for the function to write the pointer it allocates.
        let converted = unsafe {
            ConvertStringSecurityDescriptorToSecurityDescriptorW(
                access.as_ptr(),
                SDDL_REVISION_1,
                &mut descriptor,
                ptr::null_mut(),
            )
        };
        if converted == 0 {
            return Err(io::Error::last_os_error());
        }
        let attributes = SECURITY_ATTRIBUTES {
            nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        let mode = PIPE_ACCESS_DUPLEX
            | if first {
                FILE_FLAG_FIRST_PIPE_INSTANCE
            } else {
                0
            };
        // SAFETY: `path` is NUL-terminated UTF-16 and `attributes` points at a security
        // descriptor the conversion above allocated; both outlive the call.
        let handle = unsafe {
            CreateNamedPipeW(
                path.as_ptr(),
                mode,
                PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                BUFFER,
                BUFFER,
                0,
                &attributes,
            )
        };
        let error = io::Error::last_os_error();
        // SAFETY: `descriptor` was allocated by the conversion with LocalAlloc and isn't used
        // after this; the pipe keeps its own copy of the access list.
        unsafe { LocalFree(descriptor as HLOCAL) };
        if handle == INVALID_HANDLE_VALUE {
            return Err(error);
        }
        // SAFETY: `handle` is a valid pipe handle that nothing else owns.
        Ok(Instance(unsafe { OwnedHandle::from_raw_handle(handle) }))
    }

    impl From<Instance> for File {
        /// A connected pipe, read and written as a file.
        fn from(instance: Instance) -> File {
            File::from(instance.0)
        }
    }

    /// Waits for a client.
    pub fn wait_for_client(instance: &Instance) -> io::Result<()> {
        use std::os::windows::io::AsRawHandle;
        // SAFETY: the handle is a pipe instance this process owns, used synchronously.
        let connected = unsafe { ConnectNamedPipe(instance.0.as_raw_handle(), ptr::null_mut()) };
        // A client that connected between creating and waiting is connected too.
        // SAFETY: reads this thread's last error, set by the call above.
        if connected == 0 && unsafe { GetLastError() } != ERROR_PIPE_CONNECTED {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn unique(name: &str) -> String {
        format!("haoua-pipe-test-{name}-{}", std::process::id())
    }

    #[test]
    fn answers_requests_line_by_line() {
        let name = unique("answers");
        let server = serve(&name, |line| format!("you said: {line}")).unwrap();
        for word in ["one", "two", "مرحبا"] {
            assert_eq!(
                request(&name, word, Duration::from_secs(2)).unwrap(),
                format!("you said: {word}")
            );
        }
        // Several at once.
        let handles: Vec<_> = (0..4)
            .map(|i| {
                let name = name.clone();
                thread::spawn(move || request(&name, &format!("n{i}"), Duration::from_secs(5)))
            })
            .collect();
        for (i, handle) in handles.into_iter().enumerate() {
            assert_eq!(handle.join().unwrap().unwrap(), format!("you said: n{i}"));
        }
        server.stop();
        assert_eq!(
            request(&name, "late", Duration::from_secs(1)),
            Err(Unanswered::NotServed)
        );
    }

    #[test]
    fn nobody_serving_is_said_plainly() {
        assert_eq!(
            request(&unique("nobody"), "hello", Duration::from_secs(1)),
            Err(Unanswered::NotServed)
        );
    }

    #[test]
    fn the_name_stays_taken_between_requests() {
        let name = unique("held");
        let server = serve(&name, |line| line).unwrap();
        let asking = {
            let name = name.clone();
            thread::spawn(move || {
                for i in 0..500 {
                    let line = i.to_string();
                    assert_eq!(request(&name, &line, Duration::from_secs(5)), Ok(line));
                }
            })
        };
        while !asking.is_finished() {
            assert!(serve(&name, |_| "stolen".into()).is_err());
        }
        asking.join().unwrap();
        server.stop();
    }

    #[test]
    fn a_name_already_served_is_refused() {
        let name = unique("taken");
        let server = serve(&name, |line| line).unwrap();
        assert!(serve(&name, |line| line).is_err());
        server.stop();
    }
}
