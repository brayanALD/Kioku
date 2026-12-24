//! Pruebas con 7Z creados en una carpeta temporal. Los cifrados están en
//! `tests/data`, porque Kioku compila la biblioteca sin cifrado.

use std::{fs, io::Cursor, path::Path};

use comic_formats::{ComicError, ComicSource, open};
use sevenz_rust2::{ArchiveEntry, ArchiveWriter};
use tempfile::TempDir;

/// Página JPEG falsa y reconocible, con contenido que se puede comprimir.
fn jpeg(number: u8) -> Vec<u8> {
    let mut bytes = b"\xff\xd8\xff\xe0".to_vec();
    bytes.extend((0..20_000u32).map(|i| (i / 7) as u8 ^ number));
    bytes
}

/// Cada grupo de `blocks` se comprime junto: sus páginas dependen entre sí.
fn cb7(blocks: &[&[(&str, Vec<u8>)]]) -> Vec<u8> {
    let mut writer = ArchiveWriter::new(Cursor::new(Vec::new())).unwrap();
    for block in blocks {
        let entries = block
            .iter()
            .map(|(name, _)| ArchiveEntry::new_file(name))
            .collect();
        let readers = block
            .iter()
            .map(|(_, data)| data.as_slice().into())
            .collect();
        writer.push_archive_entries(entries, readers).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

fn save(dir: &TempDir, bytes: &[u8]) -> std::path::PathBuf {
    let path = dir.path().join("prueba.cb7");
    fs::write(&path, bytes).unwrap();
    path
}

fn check_every_page(comic: &mut dyn ComicSource) {
    assert_eq!(comic.page_count(), 4);
    // Avanzar, retroceder y saltar deben dar siempre la página pedida.
    for (index, number) in [(0, 1), (1, 2), (3, 10), (0, 1), (2, 3), (3, 10)] {
        let page = comic.read_page(index).unwrap();
        assert!(page.bytes == jpeg(number), "página {index}");
        assert_eq!(comic.read_page_start(index, 9).unwrap(), jpeg(number)[..9]);
    }
    assert!(matches!(
        comic.read_page(4),
        Err(ComicError::PageOutOfRange)
    ));
}

#[test]
fn reads_any_page_of_solid_and_divided_archives() {
    let dir = TempDir::new().unwrap();
    let info = b"<ComicInfo><Series>Akira</Series></ComicInfo>".to_vec();
    let entries = [
        ("tomo/p10.jpg", jpeg(10)),
        ("tomo/p2.jpg", jpeg(2)),
        ("tomo/p1.jpg", jpeg(1)),
        ("tomo/p3.jpg", jpeg(3)),
        ("ComicInfo.xml", info),
    ];

    let solid = save(&dir, &cb7(&[&entries]));
    let mut comic = open(&solid).unwrap();
    check_every_page(&mut *comic);
    // Obligaría a descomprimir antes todas las páginas.
    assert!(comic.info().is_none());
    drop(comic);

    let blocks: Vec<_> = entries.iter().map(std::slice::from_ref).collect();
    let mut comic = open(&save(&dir, &cb7(&blocks))).unwrap();
    check_every_page(&mut *comic);
    assert_eq!(comic.info().unwrap().details.series, "Akira");
}

#[test]
fn a_damaged_block_does_not_break_the_others() {
    let dir = TempDir::new().unwrap();
    let first = [("1.jpg", jpeg(1))];
    let second = [("2.jpg", jpeg(2))];
    let mut bytes = cb7(&[&first, &second]);
    // Los datos del primer bloque empiezan tras la cabecera de 32 bytes.
    bytes[60] ^= 0xff;
    let mut comic = open(&save(&dir, &bytes)).unwrap();
    for _ in 0..2 {
        assert!(matches!(comic.read_page(0), Err(ComicError::Damaged)));
        assert!(comic.read_page(1).unwrap().bytes == jpeg(2));
    }
}

#[test]
fn explains_why_a_cb7_cannot_be_opened() {
    let dir = TempDir::new().unwrap();
    let valid = cb7(&[&[("1.jpg", jpeg(1))]]);
    for damaged in [&valid[..40], &valid[..valid.len() - 5]] {
        assert!(matches!(
            open(&save(&dir, damaged)),
            Err(ComicError::Damaged)
        ));
    }
    let empty = cb7(&[&[("nota.txt", b"hola".to_vec())]]);
    assert!(matches!(
        open(&save(&dir, &empty)),
        Err(ComicError::NoPages)
    ));

    let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/data");
    for name in ["contenido_cifrado.cb7", "indice_cifrado.cb7"] {
        assert!(
            matches!(open(&data.join(name)), Err(ComicError::Encrypted)),
            "{name}"
        );
    }
    assert!(matches!(
        open(&data.join("bzip2.cb7")),
        Err(ComicError::NotSupportedYet(_))
    ));
}
