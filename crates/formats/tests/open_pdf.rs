//! Pruebas con PDF mínimos, creados en una carpeta temporal.

use std::fs;

use comic_formats::{ComicError, ComicSource, open};
use tempfile::TempDir;

const JPEG: &[u8] = b"\xff\xd8\xff\xe0 datos de un escaneo";
const SCAN: &str = "/Width 100 /Height 150 /ColorSpace /DeviceRGB /Filter /DCTDecode";
/// Coloca la imagen `I` ocupando toda la página de 200 × 300.
const FULL_PAGE: &str = "q 200 0 0 300 0 0 cm /I Do Q";

/// PDF de una página. No incluye índice: el lector lo reconstruye.
fn pdf(page: &str, content: &str, image: &str, data: &[u8]) -> Vec<u8> {
    let mut bytes = format!(
        "%PDF-1.7\n\
         1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n\
         2 0 obj <</Type /Pages /Count 1 /Kids [3 0 R]>> endobj\n\
         3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] {page}\n\
         /Resources <</XObject <</I 5 0 R>>>> /Contents 4 0 R>> endobj\n\
         4 0 obj <</Length {}>> stream\n{content}\nendstream endobj\n\
         5 0 obj <</Type /XObject /Subtype /Image /BitsPerComponent 8 {image} /Length {}>> stream\n",
        content.len(),
        data.len(),
    )
    .into_bytes();
    bytes.extend(data);
    bytes.extend(b"\nendstream endobj\ntrailer <</Size 6 /Root 1 0 R>>\n%%EOF");
    bytes
}

fn open_bytes(bytes: &[u8]) -> Result<Box<dyn ComicSource>, ComicError> {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("prueba.pdf");
    fs::write(&path, bytes).unwrap();
    let result = open(&path);
    assert_eq!(fs::read(&path).unwrap(), bytes);
    result
}

/// Ancho y alto que declara un BMP de los que genera el lector.
fn bmp_size(bytes: &[u8]) -> (i32, i32) {
    let number = |at: usize| i32::from_le_bytes(bytes[at..at + 4].try_into().unwrap());
    (number(18), -number(22))
}

#[test]
fn delivers_scanned_pages_untouched() {
    let mut comic = open_bytes(&pdf("", FULL_PAGE, SCAN, JPEG)).unwrap();
    assert_eq!(comic.page_count(), 1);
    // Muchos programas añaden instrucciones que no pintan nada.
    let noisy = format!("2 J 0.57 w q {FULL_PAGE} Q q BT 0 300 Td ET Q");
    for content in [FULL_PAGE, &noisy] {
        let page = open_bytes(&pdf("", content, SCAN, JPEG))
            .unwrap()
            .read_page(0)
            .unwrap();
        assert_eq!((page.mime, page.bytes.as_slice()), ("image/jpeg", JPEG));
    }
    assert_eq!(comic.read_page_start(0, 4).unwrap(), JPEG[..4]);
    assert!(matches!(
        comic.read_page(1),
        Err(ComicError::PageOutOfRange)
    ));
}

#[test]
fn draws_pages_that_are_more_than_one_image() {
    let red = "1 0 0 rg 0 0 200 300 re f";
    let half = "q 100 0 0 150 0 0 cm /I Do Q";
    let cmyk = SCAN.replace("RGB", "CMYK");
    let cases = [
        pdf("", red, SCAN, JPEG),
        pdf("", &format!("{FULL_PAGE} {red}"), SCAN, JPEG),
        pdf("", half, SCAN, JPEG),
        pdf("", FULL_PAGE, &cmyk, JPEG),
        pdf("/Rotate 180", FULL_PAGE, SCAN, JPEG),
    ];
    for (case, bytes) in cases.iter().enumerate() {
        let mut comic = open_bytes(bytes).unwrap();
        let page = comic.read_page(0).unwrap();
        assert_eq!(page.mime, "image/bmp", "caso {case}");
        assert_eq!(bmp_size(&page.bytes), (1600, 2400), "caso {case}");
        // El tamaño se conoce sin dibujar.
        assert_eq!(comic.read_page_start(0, 999).unwrap(), page.bytes[..54]);
        if case < 2 {
            assert_eq!(page.bytes[54..57], [0, 0, 255], "caso {case}");
        }
    }
}

#[test]
fn rejects_images_that_would_exhaust_the_memory() {
    let huge = "/Width 30000 /Height 30000 /ColorSpace /DeviceRGB";
    let mut comic = open_bytes(&pdf("", FULL_PAGE, huge, b"x")).unwrap();
    assert!(matches!(comic.read_page(0), Err(ComicError::PageTooLarge)));
}

#[test]
fn reads_the_words_of_a_page_and_where_they_are() {
    let font = "/F <</Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding>>";
    // Cada letra colocada aparte, como hacen algunos programas, y dos palabras seguidas.
    let content = "BT /F 20 Tf 20 250 Td (El) Tj 30 0 Td (faro) Tj ET \
                   BT /F 20 Tf 20 50 Td [(de) -600 (\\301mbar)] TJ ET";
    let bytes = String::from_utf8(pdf("", content, "", b"")).unwrap();
    let bytes = bytes.replace("/Resources <<", &format!("/Resources <</Font <<{font}>> "));
    let words = open_bytes(bytes.as_bytes()).unwrap().read_text(0).unwrap();
    let texts: Vec<_> = words.iter().map(|word| word.text.as_str()).collect();
    assert_eq!(texts, ["El", "faro", "de", "Ámbar"]);
    // La página mide 200 × 300: la primera línea está arriba y la segunda, abajo.
    let (first, last) = (&words[0], &words[3]);
    assert!((first.left - 0.1).abs() < 0.01 && first.top < 0.2 && first.bottom > first.top);
    assert!(last.top > 0.75 && last.right > last.left && last.right < 0.6);

    let mut scan = open_bytes(&pdf("", FULL_PAGE, SCAN, JPEG)).unwrap();
    assert!(scan.read_text(0).unwrap().is_empty());
}

#[test]
fn explains_why_a_pdf_cannot_be_opened() {
    let garbage = [b"%PDF-1.7\n".as_slice(), &[7; 5000]].concat();
    assert!(matches!(open_bytes(&garbage), Err(ComicError::Damaged)));

    assert!(matches!(
        open_bytes(&locked_pdf()),
        Err(ComicError::Encrypted)
    ));
}

/// PDF con contraseña. El cifrado solo se detecta si el archivo tiene índice.
fn locked_pdf() -> Vec<u8> {
    let plain = String::from_utf8(pdf("", "", "", b"")).unwrap();
    let (body, _) = plain.split_once("trailer").unwrap();
    let entries: String = (1..=5)
        .map(|id| {
            let offset = body.find(&format!("{id} 0 obj")).unwrap();
            format!("{offset:010} 00000 n \n")
        })
        .collect();
    let key = "00".repeat(32);
    format!(
        "{body}xref\n0 6\n0000000000 65535 f \n{entries}\
         trailer <</Size 6 /Root 1 0 R /ID [<00> <00>] /Encrypt \
         <</Filter /Standard /V 1 /R 2 /P -4 /O <{key}> /U <{key}>>>>>\n\
         startxref\n{}\n%%EOF",
        body.len()
    )
    .into_bytes()
}
