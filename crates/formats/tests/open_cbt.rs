//! Pruebas con TAR creados en una carpeta temporal.

use std::fs;

use comic_formats::{ComicError, ComicSource, open};
use tar::{Builder, EntryType, Header};
use tempfile::TempDir;

fn jpeg(tag: &str) -> Vec<u8> {
    [b"\xff\xd8\xff\xe0", tag.as_bytes()].concat()
}

/// Con `old` se usa el formato original, que no lleva firma.
fn cbt(entries: &[(&str, Vec<u8>)], old: bool) -> Vec<u8> {
    let mut builder = Builder::new(Vec::new());
    for (name, data) in entries {
        let mut header = if old {
            Header::new_old()
        } else {
            Header::new_gnu()
        };
        header.set_size(data.len() as u64);
        header.set_mode(0o644);
        builder
            .append_data(&mut header, name, data.as_slice())
            .unwrap();
    }
    builder.into_inner().unwrap()
}

fn open_named(name: &str, bytes: &[u8]) -> Result<Box<dyn ComicSource>, ComicError> {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join(name);
    fs::write(&path, bytes).unwrap();
    let result = open(&path);
    assert_eq!(fs::read(&path).unwrap(), bytes);
    result
}

#[test]
fn reads_pages_in_order_even_with_long_names() {
    let long = format!("{}/p3.jpg", "Capítulo larguísimo ".repeat(8));
    let entries = [
        ("p10.jpg", jpeg("diez")),
        (long.as_str(), jpeg("larga")),
        ("p2.jpg", jpeg("dos")),
        (
            "ComicInfo.xml",
            b"<ComicInfo><Series>Akira</Series></ComicInfo>".to_vec(),
        ),
        ("p1.jpg", jpeg("uno")),
    ];
    let mut comic = open_named("a.cbt", &cbt(&entries, false)).unwrap();
    assert_eq!(comic.page_count(), 4);
    assert_eq!(comic.info().unwrap().details.series, "Akira");
    let found: Vec<_> = (0..4)
        .map(|index| comic.read_page(index).unwrap().bytes)
        .collect();
    assert_eq!(
        found,
        [jpeg("larga"), jpeg("uno"), jpeg("dos"), jpeg("diez")]
    );
    assert_eq!(comic.read_page_start(1, 5).unwrap(), jpeg("uno")[..5]);
    assert_eq!(comic.read_page_start(1, 999).unwrap(), jpeg("uno"));
    assert!(matches!(
        comic.read_page(4),
        Err(ComicError::PageOutOfRange)
    ));
}

#[test]
fn recognizes_a_tar_by_its_content_or_its_extension() {
    let entries = [("1.jpg", jpeg("a"))];
    assert!(open_named("sin_extension", &cbt(&entries, false)).is_ok());
    assert!(open_named("antiguo.cbt", &cbt(&entries, true)).is_ok());
    assert!(matches!(
        open_named("antiguo.txt", &cbt(&entries, true)),
        Err(ComicError::Unrecognized)
    ));
}

#[test]
fn ignores_links_and_explains_damaged_files() {
    let mut builder = Builder::new(Vec::new());
    let mut link = Header::new_gnu();
    link.set_entry_type(EntryType::Symlink);
    link.set_size(0);
    builder
        .append_link(&mut link, "1.jpg", "C:/privado.jpg")
        .unwrap();
    let only_link = builder.into_inner().unwrap();
    assert!(matches!(
        open_named("a.cbt", &only_link),
        Err(ComicError::NoPages)
    ));

    assert!(matches!(
        open_named("a.cbt", &[7; 2000]),
        Err(ComicError::Damaged)
    ));

    // El archivo se corta dentro de la segunda página.
    let pages = [("1.jpg", jpeg("a")), ("2.jpg", vec![0xff; 5000])];
    let bytes = cbt(&pages, false);
    match open_named("a.cbt", &bytes[..2500]) {
        Ok(mut comic) => {
            assert!(comic.read_page(0).is_ok());
            assert!(matches!(comic.read_page(1), Err(ComicError::Damaged)));
        }
        Err(error) => assert!(matches!(error, ComicError::Damaged)),
    }
}
