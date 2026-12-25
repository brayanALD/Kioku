//! Todo lo que el motor dice a la persona, en cada idioma: errores y diálogos de Windows.
//!
//! Los textos de la interfaz están en `ui/src/i18n`. Para añadir un idioma basta con sumar un
//! campo a [`Text`]: el compilador señala lo que falte por traducir.

use std::{
    fmt,
    sync::atomic::{AtomicU8, Ordering},
};

/// Idioma en el que se escriben los mensajes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Language {
    Spanish,
    English,
}

impl Language {
    /// Código con el que lo nombra la interfaz.
    pub fn code(self) -> &'static str {
        match self {
            Self::Spanish => "es",
            Self::English => "en",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        [Self::Spanish, Self::English]
            .into_iter()
            .find(|language| language.code() == code)
    }
}

/// Es de todo el proceso: el idioma no cambia de una parte de Kioku a otra.
static CURRENT: AtomicU8 = AtomicU8::new(Language::Spanish as u8);

/// Variable de entorno con la que se lo dice Kioku al proceso que lee los PDF.
pub const LANGUAGE_VARIABLE: &str = "KIOKU_LANGUAGE";

pub fn language() -> Language {
    if CURRENT.load(Ordering::Relaxed) == Language::English as u8 {
        Language::English
    } else {
        Language::Spanish
    }
}

pub fn set_language(language: Language) {
    CURRENT.store(language as u8, Ordering::Relaxed);
}

/// Un mensaje en todos los idiomas. `{}` es el sitio de un dato.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Text {
    es: &'static str,
    en: &'static str,
}

impl Text {
    pub fn get(self) -> &'static str {
        match language() {
            Language::Spanish => self.es,
            Language::English => self.en,
        }
    }

    /// Pone un dato en su sitio.
    pub fn with(self, value: impl fmt::Display) -> String {
        self.get().replacen("{}", &value.to_string(), 1)
    }
}

impl fmt::Display for Text {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.get())
    }
}

impl From<Text> for String {
    fn from(text: Text) -> Self {
        text.get().into()
    }
}

/// Declara cada mensaje como una constante y los reúne todos en `ALL`, para comprobarlos.
macro_rules! messages {
    ($($name:ident: $es:literal, $en:literal;)*) => {
        $(pub const $name: Text = Text { es: $es, en: $en };)*

        #[cfg(test)]
        const ALL: &[(&str, Text)] = &[$((stringify!($name), $name)),*];
    };
}

messages! {
    // Al abrir o leer un cómic.
    NOT_FOUND: "No se encontró el archivo. Puede que se haya movido o borrado.",
        "The file was not found. It may have been moved or deleted.";
    FILE_UNREADABLE: "No se pudo leer el archivo: {}.",
        "The file could not be read: {}.";
    UNRECOGNIZED: "El archivo no es un cómic reconocible o está dañado.",
        "The file is not a comic Kioku recognizes, or it is damaged.";
    NOT_SUPPORTED_YET: "Kioku todavía no puede abrir archivos {}.",
        "Kioku cannot open {} files yet.";
    CB7_COMPRESSION: "CB7 con esa compresión",
        "CB7 with that kind of compression";
    DAMAGED: "El archivo está dañado o incompleto.",
        "The file is damaged or incomplete.";
    ENCRYPTED: "El cómic está protegido con contraseña.",
        "The comic is password protected.";
    MULTI_VOLUME: "El cómic está dividido en varias partes. Únelas en un solo archivo para leerlo.",
        "The comic is split into several parts. Join them into a single file to read it.";
    NO_PAGES: "El archivo no contiene imágenes compatibles.",
        "The file has no images Kioku can show.";
    TOO_MANY_ENTRIES: "El archivo contiene demasiados elementos.",
        "The file contains too many items.";
    FILE_TOO_LARGE: "El archivo supera el tamaño máximo permitido (16 GB).",
        "The file is larger than the maximum allowed (16 GB).";
    PAGE_TOO_LARGE: "La página supera el tamaño máximo permitido.",
        "The page is larger than the maximum allowed.";
    TOO_DEMANDING: "Este contenido necesita demasiada memoria o demasiado tiempo.",
        "This content needs too much memory or too much time.";
    PAGE_OUT_OF_RANGE: "La página solicitada no existe.",
        "That page does not exist.";
    INVALID_IMAGE: "La página no es una imagen válida.",
        "The page is not a valid image.";
    COMIC_UNREADABLE: "No se pudo leer el cómic: {}.",
        "The comic could not be read: {}.";
    NO_READABLE_PAGE: "Ninguna de las primeras páginas se puede leer.",
        "None of the first pages can be read.";
    INVALID_PATH: "La ruta no es válida: {}.",
        "The path is not valid: {}.";

    // Motivos que da el sistema. Van detrás de otro mensaje, tras dos puntos.
    IO_NOT_FOUND: "no se encontró; puede que se haya movido o borrado",
        "it was not found; it may have been moved or deleted";
    IO_DENIED: "Windows no permite acceder a él",
        "Windows does not allow access to it";
    IO_NO_MEMORY: "no hay memoria suficiente",
        "there is not enough memory";
    IO_DISK_FULL: "no queda espacio en el disco",
        "there is no space left on the disk";
    IO_READ_ONLY: "el disco no permite escribir",
        "the disk does not allow writing";
    IO_BUSY: "otro programa lo está usando",
        "another program is using it";
    IO_TIMED_OUT: "el disco tarda demasiado en responder",
        "the disk is taking too long to respond";
    IO_INVALID_NAME: "su nombre no es válido",
        "its name is not valid";
    IO_DAMAGED: "está dañado o incompleto",
        "it is damaged or incomplete";
    IO_INTERRUPTED: "se interrumpió la lectura",
        "reading was interrupted";
    IO_DISCONNECTED: "su unidad no está conectada",
        "its drive is not connected";
    IO_FAILING: "el disco falla al leerlo",
        "the disk fails to read it";
    IO_CODE: "error {} del sistema",
        "system error {}";
    IO_UNKNOWN: "error desconocido",
        "unknown error";

    // Biblioteca.
    DATA_FOLDER: "No se pudo crear la carpeta de datos: {}.",
        "The data folder could not be created: {}.";
    DATABASE: "No se pudo acceder a los datos de la biblioteca: {}.",
        "The library data could not be accessed: {}.";
    DATABASE_BUSY: "otro programa los está usando",
        "another program is using it";
    DATABASE_DAMAGED: "el archivo kioku.db está dañado",
        "the file kioku.db is damaged";
    DATABASE_DENIED: "Windows no permite abrirlos",
        "Windows does not allow opening it";
    DATABASE_READ_ONLY: "son de solo lectura",
        "it is read-only";
    DATABASE_DISK: "el disco falla",
        "the disk is failing";
    NEWER_LIBRARY: "Los datos de la biblioteca son de una versión más reciente de Kioku.",
        "The library data belongs to a newer version of Kioku.";
    INVALID_CHARACTERS: "La ruta del archivo contiene caracteres no válidos.",
        "The file path contains invalid characters.";
    REPEATED_PATH: "Ese archivo ya está en tu biblioteca: {}.",
        "That file is already in your library: {}.";
    EMPTY_NAME: "Escribe un nombre.",
        "Enter a name.";
    REPEATED_NAME: "Ese nombre ya está en uso.",
        "That name is already in use.";
    COMIC_GONE: "Este cómic ya no está en la biblioteca.",
        "This comic is no longer in the library.";
    CHOOSE_FILE_AGAIN: "Vuelve a elegir el archivo.",
        "Choose the file again.";
    CLOSING: "Kioku se está cerrando.",
        "Kioku is closing.";
    IMPORT_RUNNING: "Kioku está añadiendo cómics. Espera a que termine.",
        "Kioku is adding comics. Wait for it to finish.";
    FOLDER_UNREADABLE: "No se pudo leer la carpeta: {}.",
        "The folder could not be read: {}.";
    NOT_DELETED: "No se pudo borrar: {}.",
        "It could not be deleted: {}.";
    FULLSCREEN: "No se pudo cambiar a pantalla completa: {}",
        "Could not switch to full screen: {}";

    // Copia de seguridad.
    NOT_A_BACKUP: "Ese archivo no es una copia de Kioku.",
        "That file is not a Kioku backup.";
    NEWER_BACKUP: "Esa copia es de una versión más reciente de Kioku.",
        "That backup belongs to a newer version of Kioku.";
    DAMAGED_BACKUP: "La copia está dañada y no se puede usar.",
        "The backup is damaged and cannot be used.";
    BACKUP_NOT_SAVED: "No se pudo guardar la copia: {}.",
        "The backup could not be saved: {}.";
    BACKUP_UNREADABLE: "No se pudo leer la copia: {}.",
        "The backup could not be read: {}.";
    BACKUP_TOO_LARGE: "Ese archivo es demasiado grande para ser una copia de Kioku.",
        "That file is too large to be a Kioku backup.";
    CHOOSE_BACKUP_AGAIN: "Vuelve a elegir la copia.",
        "Choose the backup again.";
    NO_PREVIOUS_LIBRARY: "Ya no está la biblioteca anterior.",
        "The previous library is no longer there.";
    FILE_EXISTS: "Ya hay un archivo llamado {}.",
        "There is already a file called {}.";

    // Títulos y filtros de los diálogos de Windows.
    COMICS_FILTER: "Cómics", "Comics";
    BACKUP_FILTER: "Copia de Kioku", "Kioku backup";
    LOCATE_COMIC: "Localizar el cómic", "Locate the comic";
    IMPORT_COMICS: "Importar cómics", "Import comics";
    IMPORT_FOLDER: "Importar una carpeta", "Import a folder";
    SAVE_BACKUP: "Guardar una copia de seguridad", "Save a backup";
    CHOOSE_BACKUP: "Elegir una copia de seguridad", "Choose a backup";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_message_says_the_same_in_every_language() {
        for (name, Text { es, en }) in ALL {
            assert!(!es.is_empty() && !en.is_empty(), "{name}");
            assert_ne!(es, en, "{name} está sin traducir");
            for text in [es, en] {
                assert_eq!(
                    text.matches("{}").count(),
                    es.matches("{}").count(),
                    "{name}"
                );
                assert_eq!(text.ends_with('.'), es.ends_with('.'), "{name}");
            }
        }
    }

    #[test]
    fn languages_are_known_by_their_code() {
        for language in [Language::Spanish, Language::English] {
            assert_eq!(Language::from_code(language.code()), Some(language));
        }
        assert_eq!(Language::from_code("fr"), None);
    }
}
