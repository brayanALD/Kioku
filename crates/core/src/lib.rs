//! Núcleo del lector: modelos y reglas que no dependen de Tauri ni de la interfaz.
#![forbid(unsafe_code)]

mod details;
mod format;
mod naming;
mod natural;

pub use details::Details;
pub use format::ComicFormat;
pub use natural::natural_cmp;
