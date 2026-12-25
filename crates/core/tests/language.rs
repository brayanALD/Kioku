//! El idioma es de todo el proceso: se prueba aparte para no cambiárselo a las demás pruebas.

use std::io::ErrorKind;

use comic_core::{
    io_reason,
    messages::{self, Language, set_language},
};

#[test]
fn messages_follow_the_language() {
    assert_eq!(messages::EMPTY_NAME.to_string(), "Escribe un nombre.");
    set_language(Language::English);
    assert_eq!(messages::EMPTY_NAME.to_string(), "Enter a name.");
    let reason = io_reason(&ErrorKind::TimedOut.into());
    assert_eq!(
        messages::FILE_UNREADABLE.with(reason),
        "The file could not be read: the disk is taking too long to respond."
    );
    set_language(Language::Spanish);
    assert_eq!(messages::IO_CODE.with(5), "error 5 del sistema");
}
