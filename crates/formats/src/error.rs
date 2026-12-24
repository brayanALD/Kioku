use std::io;

/// Fallos al abrir o leer un cómic, con mensajes listos para mostrar.
#[derive(Debug, thiserror::Error)]
pub enum ComicError {
    #[error("No se encontró el archivo. Puede que se haya movido o borrado.")]
    NotFound,
    #[error("No se pudo leer el archivo: {0}")]
    Io(io::Error),
    #[error("El archivo no es un cómic reconocible o está dañado.")]
    Unrecognized,
    #[error("Kioku todavía no puede abrir archivos {0}.")]
    NotSupportedYet(&'static str),
    #[error("El archivo está dañado o incompleto.")]
    Damaged,
    #[error("El cómic está protegido con contraseña.")]
    Encrypted,
    #[error("El cómic está dividido en varias partes. Únelas en un solo archivo para leerlo.")]
    MultiVolume,
    #[error("El archivo no contiene imágenes compatibles.")]
    NoPages,
    #[error("El archivo contiene demasiados elementos.")]
    TooManyEntries,
    #[error("El archivo supera el tamaño máximo permitido (1 GB).")]
    FileTooLarge,
    #[error("La página supera el tamaño máximo permitido.")]
    PageTooLarge,
    #[error("Este contenido necesita demasiada memoria o demasiado tiempo.")]
    TooDemanding,
    #[error("La página solicitada no existe.")]
    PageOutOfRange,
    #[error("La página no es una imagen válida.")]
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
