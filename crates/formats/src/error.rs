use std::io;

use comic_core::{
    io_reason,
    messages::{self, Text},
};

/// Fallos al abrir o leer un cómic, con mensajes listos para mostrar.
#[derive(Debug, thiserror::Error)]
pub enum ComicError {
    #[error("{}", messages::NOT_FOUND)]
    NotFound,
    #[error("{}", messages::FILE_UNREADABLE.with(io_reason(.0)))]
    Io(io::Error),
    /// Error de lectura ya explicado por el proceso que lee los PDF.
    #[error("{}", messages::FILE_UNREADABLE.with(.0))]
    Unreadable(String),
    #[error("{}", messages::UNRECOGNIZED)]
    Unrecognized,
    #[error("{}", messages::NOT_SUPPORTED_YET.with(.0))]
    NotSupportedYet(Text),
    #[error("{}", messages::DAMAGED)]
    Damaged,
    #[error("{}", messages::ENCRYPTED)]
    Encrypted,
    #[error("{}", messages::MULTI_VOLUME)]
    MultiVolume,
    #[error("{}", messages::NO_PAGES)]
    NoPages,
    #[error("{}", messages::TOO_MANY_ENTRIES)]
    TooManyEntries,
    #[error("{}", messages::FILE_TOO_LARGE)]
    FileTooLarge,
    #[error("{}", messages::PAGE_TOO_LARGE)]
    PageTooLarge,
    #[error("{}", messages::TOO_DEMANDING)]
    TooDemanding,
    #[error("{}", messages::PAGE_OUT_OF_RANGE)]
    PageOutOfRange,
    #[error("{}", messages::INVALID_IMAGE)]
    InvalidImage,
}

impl From<io::Error> for ComicError {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::NotFound => Self::NotFound,
            _ => Self::Io(error),
        }
    }
}
