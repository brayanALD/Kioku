//! Ayudas compartidas por las pruebas.

use std::io::{Cursor, Write};

use comic_library::Progress;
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

/// Lectura que va por esa página.
pub fn at(page: usize) -> Progress {
    Progress {
        page,
        ..Progress::default()
    }
}

pub fn state(dir: &TempDir) -> AppState {
    AppState::new(&dir.path().join("datos"), &dir.path().join("caché"), None)
}

/// Comienzo de una imagen AVIF de ese tamaño: basta para saber cuánto mide.
pub fn sized_page((width, height): (u32, u32)) -> Vec<u8> {
    [
        &b"\0\0\0\x1cftypavif\0\0\0\0\0\0\0\x14ispe\0\0\0\0"[..],
        &width.to_be_bytes(),
        &height.to_be_bytes(),
    ]
    .concat()
}

/// CBZ con imágenes de verdad de esos tamaños, más claras hacia la derecha.
pub fn cbz_with_images(sizes: &[(u32, u32)]) -> Vec<u8> {
    let pages: Vec<_> = sizes
        .iter()
        .map(|(width, height)| {
            let shade = |x: u32| image::Luma([(x * 255 / width) as u8]);
            let image = image::GrayImage::from_fn(*width, *height, |x, _| shade(x));
            let mut png = Cursor::new(Vec::new());
            image.write_to(&mut png, image::ImageFormat::Png).unwrap();
            png.into_inner()
        })
        .collect();
    cbz_of(&pages)
}

/// CBZ con esas páginas, en orden. La extensión no importa: manda el contenido.
pub fn cbz_of(pages: &[Vec<u8>]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
    for (index, page) in pages.iter().enumerate() {
        writer
            .start_file(format!("{index:03}.avif"), options)
            .unwrap();
        writer.write_all(page).unwrap();
    }
    writer.finish().unwrap().into_inner()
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
