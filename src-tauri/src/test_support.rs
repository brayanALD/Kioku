//! Ayudas compartidas por las pruebas.

use std::io::{Cursor, Write};

use tempfile::TempDir;
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

use crate::state::AppState;

/// PNG válido de un píxel.
pub const PIXEL: &[u8] =
    b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x01\0\0\0\x01\x08\x02\0\0\0\x90wS\xde\
\0\0\0\x0cIDATx\x9cc\xf8\xcf\xc0\0\0\x03\x01\x01\0\xc9\xfe\x92\xef\0\0\0\0IEND\xaeB`\x82";

/// Contenido de los `.xml` que crea [`cbz`].
const INFO: &str = "<ComicInfo><Series>Akira</Series><Writer>Otomo</Writer>\
    <Manga>YesAndRightToLeft</Manga></ComicInfo>";

pub fn state(dir: &TempDir) -> AppState {
    AppState::new(&dir.path().join("datos"), &dir.path().join("caché"), None)
}

pub fn cbz(names: &[&str]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    for name in names {
        writer.start_file(*name, options).unwrap();
        let content = if name.ends_with(".xml") {
            INFO.as_bytes()
        } else {
            PIXEL
        };
        writer.write_all(content).unwrap();
    }
    writer.finish().unwrap().into_inner()
}
