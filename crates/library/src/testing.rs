//! Ayudas compartidas por las pruebas.

use crate::Progress;

/// Lectura que va por esa página.
pub fn at(page: usize) -> Progress {
    Progress {
        page,
        ..Progress::default()
    }
}
