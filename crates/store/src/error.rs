use std::path::Path;

/// Every store error says what happened and what to do, in words an author can act on.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum StoreError {
    #[error(
        "\"{0}\" can't be used as a name.\n\nAvoid \\ / : * ? \" < > | and names that end with a dot or space."
    )]
    InvalidName(String),
    #[error(
        "A project named \"{0}\" already exists in this folder. Choose another name or folder."
    )]
    AlreadyExists(String),
    #[error(
        "{0} is not a Haoua Studio project, or it is damaged.\n\nOpen the .haoua file inside a project folder, or a .haouapkg export."
    )]
    NotAProject(String),
    #[error(
        "This project was saved by a newer version of Haoua Studio. Update Haoua Studio to open it."
    )]
    NewerFormat,
    #[error(
        "{0} is not a client profile, or it is damaged.\n\nIf it is in a synced folder, wait for it to finish syncing."
    )]
    NotAKit(String),
    #[error(
        "Haoua Studio can't use .{0} files.\n\nSave the file as PNG, JPEG, GIF, WebP or SVG and import it again."
    )]
    UnsupportedFile(String),
    #[error("Haoua Studio could not {action} {path}. {reason}")]
    Io {
        action: &'static str,
        path: String,
        reason: String,
    },
}

impl StoreError {
    /// A file step that failed, with the reason in plain words (haoua-errors).
    pub fn io(action: &'static str, path: &Path, error: impl std::error::Error + 'static) -> Self {
        StoreError::Io {
            action,
            path: path.display().to_string(),
            reason: haoua_errors::plain_reason(&error),
        }
    }
}

pub type Result<T> = std::result::Result<T, StoreError>;
