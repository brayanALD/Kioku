//! Pruebas con RAR creados en una carpeta temporal.

use std::fs;

use comic_formats::{ComicError, ComicSource, open};
use rars::{ArchiveReader, ArchiveVersion, Builder};
use tempfile::TempDir;

/// Página JPEG falsa y reconocible, con contenido que se puede comprimir.
fn jpeg(number: u8) -> Vec<u8> {
    let mut bytes = b"\xff\xd8\xff\xe0".to_vec();
    bytes.extend((0..20_000u32).map(|i| (i / 7) as u8 ^ number));
    bytes
}

fn builder(version: ArchiveVersion, solid: bool) -> Builder {
    let mut builder = Builder::new(version).solid(solid);
    for (name, data) in [
        ("tomo/p10.jpg", jpeg(10)),
        ("tomo/p2.jpg", jpeg(2)),
        (
            "tomo/ComicInfo.xml",
            b"<ComicInfo><Series>Akira</Series></ComicInfo>".to_vec(),
        ),
        ("tomo/p1.jpg", jpeg(1)),
        ("tomo/p3.jpg", jpeg(3)),
    ] {
        builder.add_bytes(name.into(), data, None, None).unwrap();
    }
    builder
}

fn open_bytes(bytes: &[u8]) -> Result<Box<dyn ComicSource>, ComicError> {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("prueba.cbr");
    fs::write(&path, bytes).unwrap();
    let result = open(&path);
    assert_eq!(fs::read(&path).unwrap(), bytes);
    result
}

#[test]
fn reads_any_page_of_every_kind_of_rar() {
    for version in [ArchiveVersion::Rar29, ArchiveVersion::Rar50] {
        for solid in [false, true] {
            let case = format!("{version:?}, sólido: {solid}");
            let bytes = builder(version, solid).to_bytes().unwrap();
            let mut comic = open_bytes(&bytes).unwrap();
            assert_eq!(comic.page_count(), 4, "{case}");
            // En los sólidos se omite: obligaría a descomprimir las páginas anteriores.
            assert_eq!(comic.info().is_some(), !solid, "{case}");
            // Avanzar, retroceder y saltar deben dar siempre la página pedida.
            for (index, number) in [(0, 1), (1, 2), (3, 10), (0, 1), (2, 3), (3, 10)] {
                let page = comic.read_page(index).unwrap();
                assert_eq!(page.mime, "image/jpeg", "{case}");
                assert!(page.bytes == jpeg(number), "{case}, página {index}");
                let start = comic.read_page_start(index, 9).unwrap();
                assert_eq!(start, jpeg(number)[..9], "{case}");
            }
            assert!(matches!(
                comic.read_page(4),
                Err(ComicError::PageOutOfRange)
            ));
        }
    }
}

#[test]
fn a_damaged_page_does_not_break_the_others() {
    let mut bytes = builder(ArchiveVersion::Rar50, false)
        .store(true)
        .to_bytes()
        .unwrap();
    let position = bytes
        .windows(64)
        .position(|window| window == &jpeg(2)[..64])
        .unwrap();
    bytes[position + 5000] ^= 1;

    let mut comic = open_bytes(&bytes).unwrap();
    assert!(matches!(comic.read_page(1), Err(ComicError::Damaged)));
    for index in [0, 2, 3] {
        assert!(comic.read_page(index).is_ok(), "página {index}");
    }
}

#[test]
fn a_damaged_solid_rar_keeps_the_pages_before_the_damage() {
    let mut bytes = builder(ArchiveVersion::Rar50, true).to_bytes().unwrap();
    // p3 es la última que se guardó: las demás no dependen de ella.
    let archive = ArchiveReader::read(&bytes).unwrap();
    let data = archive.member_refs().last().unwrap().packed_range();
    bytes[(data.start + data.end) as usize / 2] ^= 0xff;

    let mut comic = open_bytes(&bytes).unwrap();
    for _ in 0..2 {
        assert!(matches!(comic.read_page(2), Err(ComicError::Damaged)));
        for (index, number) in [(0, 1), (1, 2), (3, 10)] {
            assert!(comic.read_page(index).unwrap().bytes == jpeg(number));
        }
    }
}

#[test]
fn explains_why_a_rar_cannot_be_opened() {
    let valid = builder(ArchiveVersion::Rar50, false).to_bytes().unwrap();
    assert!(matches!(
        open_bytes(&valid[..valid.len() / 2]),
        Err(ComicError::Damaged)
    ));
    let garbage = b"Rar!\x1a\x07\x01\x00 y nada valido detras";
    assert!(matches!(open_bytes(garbage), Err(ComicError::Damaged)));
    assert!(matches!(
        open_bytes(&locked_rar()),
        Err(ComicError::Encrypted)
    ));

    let parts = builder(ArchiveVersion::Rar50, false)
        .store(true)
        .volume_size(Some(30_000))
        .build_volumes(None)
        .unwrap();
    assert!(parts.len() > 1);
    for part in &parts {
        assert!(matches!(open_bytes(part), Err(ComicError::MultiVolume)));
    }

    let mut empty = Builder::new(ArchiveVersion::Rar50);
    empty
        .add_bytes("nota.txt".into(), b"hola".to_vec(), None, None)
        .unwrap();
    assert!(matches!(
        open_bytes(&empty.to_bytes().unwrap()),
        Err(ComicError::NoPages)
    ));
}

/// RAR5 cuyo índice está cifrado: tras la firma solo hay una cabecera de cifrado.
fn locked_rar() -> Vec<u8> {
    // Tamaño, tipo 4, opciones, versión, opciones de cifrado, iteraciones y sal.
    let mut header = vec![21, 4, 0, 0, 0, 15];
    header.extend([7; 16]);
    let mut bytes = b"Rar!\x1a\x07\x01\x00".to_vec();
    bytes.extend(crc32(&header).to_le_bytes());
    bytes.extend(header);
    // Contenido cifrado, ilegible sin la contraseña.
    bytes.extend([0x5a; 64]);
    bytes
}

fn crc32(bytes: &[u8]) -> u32 {
    !bytes.iter().fold(!0u32, |crc, byte| {
        (0..8).fold(crc ^ u32::from(*byte), |crc, _| {
            (crc >> 1) ^ (0xedb8_8320 & (crc & 1).wrapping_neg())
        })
    })
}
