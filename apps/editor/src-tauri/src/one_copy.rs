//! One copy of Haoua per profile folder (ADR 0064). The profile is the WebView2 user data
//! folder: the author's own, or the one `WEBVIEW2_USER_DATA_FOLDER` names. A second launch with
//! the same profile hands its file to the running window and ends; a launch with another
//! profile, such as a test's throwaway one, never meets it.
//!
//! The lock is a named pipe (`haoua-pipe`) named after the folder. Windows lets only one
//! process create its first instance, and frees the name when that process ends, however it
//! ends.

use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Manager, RunEvent, Wry};

use crate::launch;

/// WebView2's own variable for the profile folder.
const PROFILE_VARIABLE: &str = "WEBVIEW2_USER_DATA_FOLDER";
/// How long a second launch waits for a busy pipe.
const BUSY_WAIT: Duration = Duration::from_secs(10);
/// A running copy that is closing, or closed just now, is asked again this often.
const RETRY_AFTER: Duration = Duration::from_millis(100);
const TRIES: u32 = 50;

const TAKEN: &str = "taken";
const CLOSING: &str = "closing";

/// The profile folder this launch was given in place of the author's own, if any.
pub fn own_profile() -> Option<PathBuf> {
    given(std::env::var_os(PROFILE_VARIABLE))
}

fn given(value: Option<OsString>) -> Option<PathBuf> {
    value.filter(|folder| !folder.is_empty()).map(PathBuf::from)
}

/// Where this copy keeps what belongs to its profile, such as its device ID: the profile
/// folder it was given, or `default`. Two copies with different profiles are two devices, so
/// no device ever has two writers (ADR 0005).
pub fn profile_data_dir(default: PathBuf) -> PathBuf {
    own_profile().unwrap_or(default)
}

/// The lock's name for a profile folder. The folder is created if needed, and its real path
/// is used, so every way of writing the same folder gives the same name.
fn lock_name(profile: &Path) -> String {
    let _ = fs::create_dir_all(profile);
    let real = fs::canonicalize(profile)
        .or_else(|_| std::path::absolute(profile))
        .unwrap_or_else(|_| profile.to_path_buf());
    let hash = haoua_store::sha256_hex(real.as_os_str().as_encoded_bytes());
    format!("haoua-studio-profile-{hash}")
}

/// What asking for the lock came to.
enum Claim {
    /// This is the profile's one copy.
    First,
    /// Another copy has the profile, and took this launch's message.
    HandedOver,
}

/// Takes the lock, or gives `message` to the copy that has it. `on_message` answers `TAKEN` or
/// `CLOSING`; a copy that is closing is waited for.
fn claim(
    name: &str,
    message: &str,
    on_message: impl Fn(String) -> &'static str + Send + Sync + 'static,
) -> io::Result<Claim> {
    let on_message = Arc::new(on_message);
    let mut tries = 0;
    loop {
        let answer = on_message.clone();
        let refused = match haoua_pipe::serve(name, move |line| answer(line).to_string()) {
            // The server runs until the process ends.
            Ok(_) => return Ok(Claim::First),
            Err(error) => error,
        };
        if haoua_pipe::request(name, message, BUSY_WAIT).is_ok_and(|reply| reply == TAKEN) {
            return Ok(Claim::HandedOver);
        }
        tries += 1;
        if tries == TRIES {
            return Err(refused);
        }
        thread::sleep(RETRY_AFTER);
    }
}

/// The plugin that keeps one copy per profile. Register it first, so a second launch ends
/// before it opens anything.
pub fn init() -> TauriPlugin<Wry> {
    let closing = Arc::new(AtomicBool::new(false));
    let flag = closing.clone();
    Builder::new("one-copy")
        .setup(move |app: &AppHandle, _| {
            let profile = profile_data_dir(app.path().app_local_data_dir()?);
            let file = launch::launch_path().unwrap_or_default();
            let running = app.clone();
            let claimed = claim(&lock_name(&profile), &file, move |file| {
                if flag.load(Ordering::SeqCst) {
                    return CLOSING;
                }
                launch::open_in_running_window(&running, &file);
                TAKEN
            });
            // On an error nobody can say who has the profile: the author still gets a window.
            if let Ok(Claim::HandedOver) = claimed {
                app.cleanup_before_exit();
                std::process::exit(0);
            }
            Ok(())
        })
        .on_event(move |_, event| {
            // A restart starts the new copy before this one is gone: it must wait, not end.
            if let RunEvent::Exit = event {
                closing.store(true, Ordering::SeqCst);
            }
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::sync::mpsc;

    #[test]
    fn every_way_of_writing_a_folder_gives_one_name() {
        let temp = tempfile::tempdir().unwrap();
        let profile = temp.path().join("Profile");
        let name = lock_name(&profile);
        assert_eq!(name, lock_name(&temp.path().join("PROFILE")));
        assert_eq!(name, lock_name(&profile.join("..").join("profile")));
        assert_eq!(
            name,
            lock_name(Path::new(&format!("{}\\", profile.display())))
        );
        assert!(profile.is_dir());
    }

    #[test]
    fn different_folders_give_different_names() {
        let temp = tempfile::tempdir().unwrap();
        assert_ne!(
            lock_name(&temp.path().join("one")),
            lock_name(&temp.path().join("two"))
        );
        assert_ne!(
            lock_name(temp.path()),
            lock_name(&temp.path().join("inside"))
        );
    }

    #[test]
    fn an_empty_variable_is_no_profile_of_its_own() {
        assert_eq!(given(None), None);
        assert_eq!(given(Some(OsString::new())), None);
        assert_eq!(given(Some("C:/p".into())), Some(PathBuf::from("C:/p")));
    }

    #[test]
    fn a_second_launch_hands_its_file_to_its_own_profile_only() {
        let temp = tempfile::tempdir().unwrap();
        let (one, two) = (
            lock_name(&temp.path().join("one")),
            lock_name(&temp.path().join("two")),
        );
        let (to_one, at_one) = mpsc::channel();
        let (to_two, at_two) = mpsc::channel();
        let first = claim(&one, "", move |file| {
            to_one.send(file).unwrap();
            TAKEN
        });
        assert!(matches!(first, Ok(Claim::First)));
        // Another profile gets a lock of its own, even with a file to open.
        let other = claim(&two, "C:/other.haoua", move |file| {
            to_two.send(file).unwrap();
            TAKEN
        });
        assert!(matches!(other, Ok(Claim::First)));
        assert!(at_one.try_recv().is_err());

        let second = claim(&one, "C:/دورة.haoua", |_| TAKEN);
        assert!(matches!(second, Ok(Claim::HandedOver)));
        assert_eq!(at_one.recv().unwrap(), "C:/دورة.haoua");
        assert!(at_two.try_recv().is_err());
    }

    #[test]
    fn launches_at_the_same_moment_leave_one_first() {
        let temp = tempfile::tempdir().unwrap();
        let name = lock_name(temp.path());
        let taken = Arc::new(Mutex::new(Vec::new()));
        let launches: Vec<_> = (0..8)
            .map(|i| {
                let (name, taken) = (name.clone(), taken.clone());
                thread::spawn(move || {
                    claim(&name, &format!("{i}"), move |file| {
                        taken.lock().unwrap().push(file);
                        TAKEN
                    })
                })
            })
            .collect();
        let first = launches
            .into_iter()
            .map(|launch| launch.join().unwrap().unwrap())
            .filter(|claim| matches!(claim, Claim::First))
            .count();
        assert_eq!(first, 1);
        assert_eq!(taken.lock().unwrap().len(), 7);
    }

    #[test]
    fn a_copy_that_is_closing_is_waited_for() {
        let temp = tempfile::tempdir().unwrap();
        let name = lock_name(temp.path());
        let closing = haoua_pipe::serve(&name, |_| CLOSING.to_string()).unwrap();
        let next = {
            let name = name.clone();
            thread::spawn(move || claim(&name, "", |_| TAKEN))
        };
        thread::sleep(Duration::from_millis(300));
        assert!(!next.is_finished());
        closing.stop();
        assert!(matches!(next.join().unwrap(), Ok(Claim::First)));
    }
}
