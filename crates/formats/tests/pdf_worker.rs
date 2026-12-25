//! Prueba la lectura de PDF en otro proceso: este mismo programa hace de lector.
//!
//! No usa el sistema de pruebas habitual porque escribe en la salida estándar,
//! que aquí lleva las respuestas.

use std::{
    env,
    fs::{self, File},
    io::{self, Read},
    path::Path,
    process::{self, Command, Stdio},
    thread,
    time::{Duration, Instant},
};

use comic_formats::{ComicError, PDF_WORKER_ARGUMENT, open_isolating_pdf, serve_pdf};
use tempfile::TempDir;

const JPEG: &[u8] = b"\xff\xd8\xff\xe0 datos de un escaneo";
/// Un PDF con este nombre simula un proceso que muere al poco de abrirse.
const DYING: &str = "muere.pdf";
const LIFETIME: Duration = Duration::from_millis(400);
/// Con este, uno que tarda muchísimo en abrirse.
const ENDLESS: &str = "eterno.pdf";

fn main() {
    let arguments: Vec<_> = env::args_os().skip(1).collect();
    if let [mode, path] = &arguments[..]
        && mode == PDF_WORKER_ARGUMENT
    {
        if Path::new(path).ends_with(DYING) {
            thread::spawn(|| {
                thread::sleep(LIFETIME);
                process::exit(1);
            });
        }
        let endless = Path::new(path).ends_with(ENDLESS);
        serve_pdf(
            Path::new(path),
            if endless { read_forever } else { read_whole },
        )
        .unwrap();
        return;
    }
    reads_pages_and_errors_from_the_other_process();
    survives_the_death_of_the_other_process();
    a_page_returns_when_its_drive_is_connected_again();
    a_file_that_another_program_is_writing_is_still_read();
    ends_with_kioku_even_in_the_middle_of_something();
    println!("lectura aislada de PDF ... ok");
}

fn read_whole(mut file: &File) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    file.read_to_end(&mut bytes).map(|_| bytes)
}

fn read_forever(file: &File) -> io::Result<Vec<u8>> {
    thread::sleep(Duration::from_secs(600));
    read_whole(file)
}

/// Si Kioku desaparece, el sistema cierra su lado de la entrada.
fn ends_with_kioku_even_in_the_middle_of_something() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join(ENDLESS);
    fs::write(&path, pdf()).unwrap();
    let mut worker = Command::new(env::current_exe().unwrap())
        .arg(PDF_WORKER_ARGUMENT)
        .arg(&path)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .spawn()
        .unwrap();
    thread::sleep(LIFETIME);
    assert!(worker.try_wait().unwrap().is_none(), "sigue ocupado");
    drop(worker.stdin.take());
    let begun = Instant::now();
    while worker.try_wait().unwrap().is_none() {
        assert!(begun.elapsed() < Duration::from_secs(5), "se quedó solo");
        thread::sleep(Duration::from_millis(10));
    }
}

/// Dos páginas: un escaneo y un rectángulo que hay que dibujar.
fn pdf() -> Vec<u8> {
    let page = |id: u8, content: u8| {
        format!(
            "{id} 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] \
             /Resources <</XObject <</I 7 0 R>>>> /Contents {content} 0 R>> endobj\n"
        )
    };
    let stream = |id: u8, text: &str| {
        format!(
            "{id} 0 obj <</Length {}>> stream\n{text}\nendstream endobj\n",
            text.len()
        )
    };
    let mut bytes = [
        "%PDF-1.7\n1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj\n\
         2 0 obj <</Type /Pages /Count 2 /Kids [3 0 R 4 0 R]>> endobj\n"
            .to_owned(),
        page(3, 5),
        page(4, 6),
        stream(5, "q 200 0 0 300 0 0 cm /I Do Q"),
        stream(6, "1 0 0 rg 0 0 200 300 re f"),
        format!(
            "7 0 obj <</Type /XObject /Subtype /Image /BitsPerComponent 8 /Width 100 \
             /Height 150 /ColorSpace /DeviceRGB /Filter /DCTDecode /Length {}>> stream\n",
            JPEG.len()
        ),
    ]
    .concat()
    .into_bytes();
    bytes.extend(JPEG);
    bytes.extend(b"\nendstream endobj\ntrailer <</Size 8 /Root 1 0 R>>\n%%EOF");
    bytes
}

fn reads_pages_and_errors_from_the_other_process() {
    let dir = TempDir::new().unwrap();
    let program = env::current_exe().unwrap();
    let path = dir.path().join("Ñandú 1.pdf");
    fs::write(&path, pdf()).unwrap();

    let mut comic = open_isolating_pdf(&path, Some(&program)).unwrap();
    assert_eq!(comic.page_count(), 2);
    assert_eq!(comic.read_page(0).unwrap().bytes, JPEG);
    let drawn = comic.read_page(1).unwrap();
    assert_eq!(drawn.mime, "image/bmp");
    assert_eq!(comic.read_page_start(1, 999).unwrap(), drawn.bytes[..54]);
    assert!(matches!(
        comic.read_page(2),
        Err(ComicError::PageOutOfRange)
    ));

    // Mientras se lee, nadie puede cambiarlo.
    #[cfg(windows)]
    assert!(fs::write(&path, b"otra cosa").is_err());
    drop(comic);
    fs::write(&path, b"%PDF-1.7\nbasura").unwrap();
    assert!(matches!(
        open_isolating_pdf(&path, Some(&program)),
        Err(ComicError::Damaged)
    ));
}

fn survives_the_death_of_the_other_process() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join(DYING);
    fs::write(&path, pdf()).unwrap();

    let mut comic = open_isolating_pdf(&path, Some(&env::current_exe().unwrap())).unwrap();
    thread::sleep(LIFETIME * 2);
    // La página que coincide con la muerte se descarta; las demás siguen.
    for _ in 0..2 {
        assert!(matches!(comic.read_page(1), Err(ComicError::TooDemanding)));
    }
    assert_eq!(comic.read_page(0).unwrap().bytes, JPEG);
}

/// Como al desconectar una memoria USB: el proceso muere y el archivo no está.
fn a_page_returns_when_its_drive_is_connected_again() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join(DYING);
    let away = dir.path().join("desconectado.pdf");
    fs::write(&path, pdf()).unwrap();
    let mut comic = open_isolating_pdf(&path, Some(&env::current_exe().unwrap())).unwrap();
    fs::rename(&path, &away).unwrap();
    thread::sleep(LIFETIME * 2);
    for _ in 0..2 {
        assert!(matches!(comic.read_page(0), Err(ComicError::NotFound)));
    }
    fs::rename(&away, &path).unwrap();
    assert_eq!(comic.read_page(0).unwrap().bytes, JPEG);
}

fn a_file_that_another_program_is_writing_is_still_read() {
    let dir = TempDir::new().unwrap();
    let path = dir.path().join("en uso.pdf");
    fs::write(&path, pdf()).unwrap();
    let _writer = fs::OpenOptions::new().append(true).open(&path).unwrap();
    let mut comic = open_isolating_pdf(&path, Some(&env::current_exe().unwrap())).unwrap();
    assert_eq!(comic.read_page(0).unwrap().bytes, JPEG);
}
