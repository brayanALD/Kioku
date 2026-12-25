use std::io::{self, ErrorKind};

use crate::messages::{self, Text};

/// Explica un error de lectura o escritura.
///
/// Rust describe los suyos en inglés, y Windows usa el idioma del equipo, que puede ser
/// otro. Los casos habituales se nombran aquí; en los demás queda el código, que sirve
/// para buscarlos.
pub fn io_reason(error: &io::Error) -> String {
    let known: Option<Text> = match error.kind() {
        ErrorKind::NotFound => Some(messages::IO_NOT_FOUND),
        ErrorKind::PermissionDenied => Some(messages::IO_DENIED),
        ErrorKind::OutOfMemory => Some(messages::IO_NO_MEMORY),
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => Some(messages::IO_DISK_FULL),
        ErrorKind::ReadOnlyFilesystem => Some(messages::IO_READ_ONLY),
        ErrorKind::ResourceBusy | ErrorKind::ExecutableFileBusy => Some(messages::IO_BUSY),
        ErrorKind::TimedOut => Some(messages::IO_TIMED_OUT),
        ErrorKind::InvalidFilename | ErrorKind::InvalidInput => Some(messages::IO_INVALID_NAME),
        ErrorKind::InvalidData | ErrorKind::UnexpectedEof => Some(messages::IO_DAMAGED),
        ErrorKind::BrokenPipe => Some(messages::IO_INTERRUPTED),
        _ => None,
    };
    if let Some(known) = known {
        return known.into();
    }
    match error.raw_os_error() {
        #[cfg(windows)]
        Some(32 | 33) => messages::IO_BUSY.into(),
        // La unidad no está lista, se desconectó o se perdió la red.
        #[cfg(windows)]
        Some(21 | 53 | 55 | 59 | 64 | 67 | 433 | 1006 | 1110 | 1112 | 1167 | 1231) => {
            messages::IO_DISCONNECTED.into()
        }
        #[cfg(windows)]
        Some(23 | 483 | 1117) => messages::IO_FAILING.into(),
        Some(code) => messages::IO_CODE.with(code),
        None => messages::IO_UNKNOWN.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_shows_the_english_text_of_the_standard_library() {
        assert_eq!(
            io_reason(&ErrorKind::OutOfMemory.into()),
            "no hay memoria suficiente"
        );
        assert_eq!(
            io_reason(&io::Error::other("something failed")),
            "error desconocido"
        );
        assert_eq!(
            io_reason(&io::Error::from_raw_os_error(9999)),
            "error 9999 del sistema"
        );
    }

    #[cfg(windows)]
    #[test]
    fn names_a_disconnected_drive_and_a_file_in_use() {
        let reason = |code| io_reason(&io::Error::from_raw_os_error(code));
        assert_eq!(reason(1167), "su unidad no está conectada");
        assert_eq!(reason(32), "otro programa lo está usando");
        assert_eq!(reason(5), "Windows no permite acceder a él");
    }
}
