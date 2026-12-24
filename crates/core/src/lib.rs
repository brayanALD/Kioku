//! Núcleo del lector: modelos y reglas que no dependen de Tauri ni de la interfaz.
#![forbid(unsafe_code)]

mod format;
mod natural;

pub use format::ComicFormat;
pub use natural::natural_cmp;
