//! Plain words for file errors (checklist: "every error says what happened and how to fix it;
//! no raw error codes"). Windows reports "Access is denied. (os error 5)"; an author needs to
//! know what to do about it.

use std::error::Error;
use std::io;

/// Why a file step failed, as a sentence that says what to do. Looks through the error's
/// causes for the operating system's error; anything else keeps its own message, without an
/// "(os error N)" code.
pub fn plain_reason(error: &(dyn Error + 'static)) -> String {
    let mut current: Option<&(dyn Error + 'static)> = Some(error);
    while let Some(error) = current {
        if let Some(io) = error.downcast_ref::<io::Error>() {
            return io_reason(io);
        }
        current = error.source();
    }
    sentence(&without_code(&error.to_string()))
}

/// The operating system's error in words.
pub fn io_reason(error: &io::Error) -> String {
    let said = match error.raw_os_error() {
        // ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION
        Some(32 | 33) => Some(
            "another program is using it, often OneDrive while it syncs, or Excel. Close that program or wait a moment, then try again",
        ),
        // ERROR_DISK_FULL, ERROR_HANDLE_DISK_FULL
        Some(112 | 39) => Some("the disk is full. Free some space, then try again"),
        // ERROR_FILENAME_EXCED_RANGE
        Some(206) => Some(
            "its path is too long for Windows. Move the project to a folder with a shorter path, such as C:\\Courses",
        ),
        // ERROR_INVALID_NAME
        Some(123) => Some("its name uses characters Windows doesn't allow"),
        // ERROR_CLOUD_FILE_PROVIDER_NOT_RUNNING, ERROR_CLOUD_FILE_NOT_IN_SYNC and friends
        Some(362 | 389 | 390 | 395) => Some(
            "OneDrive isn't running or hasn't downloaded this file yet. Start OneDrive, wait until the file is available, then try again",
        ),
        // ERROR_NETWORK_UNREACHABLE, ERROR_NETNAME_DELETED, ERROR_BAD_NETPATH, ERROR_UNEXP_NET_ERR
        Some(1231 | 64 | 53 | 59) => {
            Some("the network folder can't be reached. Check the connection, then try again")
        }
        _ => None,
    };
    if let Some(said) = said {
        return sentence(said);
    }
    let said = match error.kind() {
        io::ErrorKind::NotFound => {
            "it isn't there any more. It may have been moved, renamed or deleted"
        }
        io::ErrorKind::PermissionDenied => {
            "Windows didn't allow it. Check that the file isn't read-only and that you may save in this folder"
        }
        io::ErrorKind::AlreadyExists => "something with that name is already there",
        io::ErrorKind::StorageFull => "the disk is full. Free some space, then try again",
        io::ErrorKind::InvalidFilename => "its name uses characters Windows doesn't allow",
        io::ErrorKind::TimedOut | io::ErrorKind::Interrupted => "it took too long. Try again",
        io::ErrorKind::UnexpectedEof | io::ErrorKind::InvalidData => {
            "the file is incomplete or damaged"
        }
        _ => {
            return sentence(&format!(
                "{}. Try again; if it keeps happening, restart Haoua Studio",
                without_code(&error.to_string()).trim_end_matches('.')
            ));
        }
    };
    sentence(said)
}

/// Removes Windows' and Rust's "(os error 5)".
fn without_code(message: &str) -> String {
    match message.rfind(" (os error ") {
        Some(at) if message.ends_with(')') => message[..at].to_string(),
        _ => message.to_string(),
    }
}

/// Starts with a capital and ends with a full stop.
fn sentence(text: &str) -> String {
    let text = text.trim().trim_end_matches('.');
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => format!("{}{}.", first.to_uppercase(), chars.as_str()),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_errors_say_what_to_do_without_codes() {
        let in_use = io::Error::from_raw_os_error(32);
        assert_eq!(
            io_reason(&in_use),
            "Another program is using it, often OneDrive while it syncs, or Excel. Close that program or wait a moment, then try again."
        );
        let reasons =
            [5, 2, 112, 206, 362].map(|code| io_reason(&io::Error::from_raw_os_error(code)));
        for reason in &reasons {
            assert!(!reason.contains("os error"), "{reason}");
            assert!(reason.ends_with('.'), "{reason}");
        }
        assert!(reasons[1].starts_with("It isn't there any more"));
    }

    #[test]
    fn other_errors_keep_their_message_without_the_code() {
        let odd = io::Error::other("Something odd happened (os error 999)");
        assert_eq!(
            io_reason(&odd),
            "Something odd happened. Try again; if it keeps happening, restart Haoua Studio."
        );
    }

    #[test]
    fn finds_the_file_error_inside_another_error() {
        #[derive(Debug)]
        struct Wrapper(io::Error);
        impl std::fmt::Display for Wrapper {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "zip trouble: {}", self.0)
            }
        }
        impl Error for Wrapper {
            fn source(&self) -> Option<&(dyn Error + 'static)> {
                Some(&self.0)
            }
        }
        let wrapped = Wrapper(io::Error::from(io::ErrorKind::NotFound));
        assert!(plain_reason(&wrapped).starts_with("It isn't there any more"));

        // An error that isn't a file error, as a JSON parser's: its message, as a sentence.
        #[derive(Debug)]
        struct Parse;
        impl std::fmt::Display for Parse {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "expected a value at line 1")
            }
        }
        impl Error for Parse {}
        assert_eq!(plain_reason(&Parse), "Expected a value at line 1.");
    }
}
