use std::io::{self, ErrorKind};

/// Explica en español un error de lectura o escritura.
///
/// Rust describe los suyos en inglés, y Windows usa el idioma del equipo, que puede ser
/// otro. Los casos habituales se nombran aquí; en los demás queda el código, que sirve
/// para buscarlos.
pub fn io_reason(error: &io::Error) -> String {
    let known = match error.kind() {
        ErrorKind::NotFound => "no se encontró; puede que se haya movido o borrado",
        ErrorKind::PermissionDenied => "Windows no permite acceder a él",
        ErrorKind::OutOfMemory => "no hay memoria suficiente",
        ErrorKind::StorageFull | ErrorKind::QuotaExceeded => "no queda espacio en el disco",
        ErrorKind::ReadOnlyFilesystem => "el disco no permite escribir",
        ErrorKind::ResourceBusy | ErrorKind::ExecutableFileBusy => "otro programa lo está usando",
        ErrorKind::TimedOut => "el disco tarda demasiado en responder",
        ErrorKind::InvalidFilename | ErrorKind::InvalidInput => "su nombre no es válido",
        ErrorKind::InvalidData | ErrorKind::UnexpectedEof => "está dañado o incompleto",
        ErrorKind::BrokenPipe => "se interrumpió la lectura",
        _ => "",
    };
    if !known.is_empty() {
        return known.into();
    }
    match error.raw_os_error() {
        #[cfg(windows)]
        Some(32 | 33) => "otro programa lo está usando".into(),
        // La unidad no está lista, se desconectó o se perdió la red.
        #[cfg(windows)]
        Some(21 | 53 | 55 | 59 | 64 | 67 | 433 | 1006 | 1110 | 1112 | 1167 | 1231) => {
            "su unidad no está conectada".into()
        }
        #[cfg(windows)]
        Some(23 | 483 | 1117) => "el disco falla al leerlo".into(),
        Some(code) => format!("error {code} del sistema"),
        None => "error desconocido".into(),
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
