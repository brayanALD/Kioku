//! Pruebas con archivos reales, creados en una carpeta temporal.

use std::{
    fs,
    io::{Cursor, Write},
    path::PathBuf,
};

use comic_formats::{ComicError, open};
use tempfile::TempDir;
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

/// Cabecera JPEG seguida de un texto que identifica la página.
fn jpeg(tag: &str) -> Vec<u8> {
    [b"\xff\xd8\xff\xe0", tag.as_bytes()].concat()
}

fn zip_bytes(entries: &[(&str, Vec<u8>)], method: CompressionMethod) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        let options = SimpleFileOptions::default().compression_method(method);
        writer.start_file(*name, options).unwrap();
        writer.write_all(content).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

fn save(dir: &TempDir, name: &str, bytes: &[u8]) -> PathBuf {
    let path = dir.path().join(name);
    fs::write(&path, bytes).unwrap();
    path
}

fn open_error(bytes: &[u8]) -> ComicError {
    let dir = TempDir::new().unwrap();
    let path = save(&dir, "prueba.cbz", bytes);
    open(&path).err().expect("debía fallar")
}

#[test]
fn reads_pages_in_order_without_changing_the_file() {
    let dir = TempDir::new().unwrap();
    let bytes = zip_bytes(
        &[
            ("p10.jpg", jpeg("diez")),
            (
                "ComicInfo.xml",
                b"<ComicInfo><Series>Akira</Series></ComicInfo>".to_vec(),
            ),
            ("p2.jpg", jpeg("dos")),
            ("__MACOSX/p1.jpg", jpeg("basura")),
            ("p1.jpg", jpeg("uno")),
        ],
        CompressionMethod::Deflated,
    );
    let path = save(&dir, "Ñandú 01.cbz", &bytes);

    let mut comic = open(&path).unwrap();
    assert_eq!(comic.page_count(), 3);
    assert_eq!(comic.info().unwrap().details.series, "Akira");
    for (index, tag) in ["uno", "dos", "diez"].into_iter().enumerate() {
        let page = comic.read_page(index).unwrap();
        assert_eq!(page.mime, "image/jpeg");
        assert_eq!(page.bytes, jpeg(tag));
    }
    assert!(matches!(
        comic.read_page(3),
        Err(ComicError::PageOutOfRange)
    ));
    assert_eq!(fs::read(&path).unwrap(), bytes);
    assert_eq!(comic.read_page_start(0, 6).unwrap(), jpeg("uno")[..6]);
    assert_eq!(comic.read_page_start(0, 999).unwrap(), jpeg("uno"));
}

#[test]
fn a_damaged_page_does_not_break_the_others() {
    let mut bytes = zip_bytes(
        &[("1.jpg", jpeg("PRIMERA")), ("2.jpg", jpeg("SEGUNDA"))],
        CompressionMethod::Stored,
    );
    let position = bytes.windows(7).position(|w| w == b"PRIMERA").unwrap();
    bytes[position] = b'X';
    let dir = TempDir::new().unwrap();

    let mut comic = open(&save(&dir, "a.cbz", &bytes)).unwrap();
    assert!(matches!(comic.read_page(0), Err(ComicError::Damaged)));
    assert!(comic.read_page(1).is_ok());
}

#[test]
fn rejects_files_that_only_pretend_to_be_images() {
    let bytes = zip_bytes(
        &[("1.jpg", b"<script>".to_vec())],
        CompressionMethod::Stored,
    );
    let dir = TempDir::new().unwrap();
    let mut comic = open(&save(&dir, "a.cbz", &bytes)).unwrap();
    assert!(matches!(comic.read_page(0), Err(ComicError::InvalidImage)));
}

#[test]
fn explains_why_a_file_cannot_be_opened() {
    let valid = zip_bytes(&[("1.jpg", jpeg("a"))], CompressionMethod::Stored);
    assert!(matches!(open_error(&valid[..30]), ComicError::Damaged));
    assert!(matches!(
        open_error(b"no soy un zip"),
        ComicError::Unrecognized
    ));
    assert!(matches!(open_error(b""), ComicError::Unrecognized));
    assert!(matches!(
        open_error(b"7z\xbc\xaf\x27\x1c\x00\x04"),
        ComicError::NotSupportedYet(_)
    ));
    let empty = zip_bytes(&[("nota.txt", vec![1])], CompressionMethod::Stored);
    assert!(matches!(open_error(&empty), ComicError::NoPages));

    let dir = TempDir::new().unwrap();
    assert!(matches!(
        open(&dir.path().join("no_existe.cbz")),
        Err(ComicError::NotFound)
    ));
}
