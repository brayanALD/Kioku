//! Núcleo del lector: modelos y reglas que no dependen de Tauri ni de la interfaz.
#![forbid(unsafe_code)]

mod details;
mod format;
mod io_reason;
pub mod messages;
mod naming;
mod natural;

pub use details::Details;
pub use format::ComicFormat;
pub use io_reason::io_reason;
pub use natural::natural_cmp;
