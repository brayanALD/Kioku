//! Lectura de PDF en otro proceso.
//!
//! Un PDF preparado con mala intención puede agotar la memoria o no terminar
//! nunca. En su propio proceso, con límites, solo falla él: Kioku sigue abierto.
//!
//! Kioku envía por la entrada estándar la página que quiere y el otro proceso
//! responde por la salida estándar. Todos los números van en orden little-endian.

use std::{
    collections::HashSet,
    env,
    io::{self, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{self, Child, ChildStdin, Command, Stdio},
    sync::mpsc::{Receiver, channel, sync_channel},
    thread,
    time::Duration,
};

use comic_core::{
    io_reason,
    messages::{LANGUAGE_VARIABLE, Language, language, set_language},
};

use crate::{
    ComicError, ComicSource, PageImage, PageWord,
    pdf_source::{MapFile, PdfSource},
    read::MAX_PAGE_BYTES,
};

/// Argumento con el que el programa actúa como lector de PDF.
pub const PDF_WORKER_ARGUMENT: &str = "--leer-pdf";

/// Leer un archivo grande desde una memoria USB puede tardar cerca de un minuto.
const OPEN_TIMEOUT: Duration = Duration::from_secs(120);
const PAGE_TIMEOUT: Duration = Duration::from_secs(30);

/// Valores de `limit` para pedir una página entera o su texto.
const WHOLE_PAGE: u64 = u64::MAX;
const TEXT: u64 = u64::MAX - 1;

type Reply = Result<PageImage, ComicError>;

/// Atiende peticiones hasta que Kioku cierra la entrada. Entonces termina el proceso, aunque esté
/// a mitad de una página: si Kioku se cerrara de golpe, este no debe quedarse solo.
///
/// El archivo se proyecta con `map`. Si se desconecta su unidad, Windows cierra este
/// proceso, y solo este.
pub fn serve_pdf<T>(path: &Path, map: MapFile<T>) -> io::Result<()>
where
    T: AsRef<[u8]> + Send + Sync + 'static,
{
    // Algunos errores los explica este proceso: que lo haga en el idioma de Kioku.
    if let Some(language) = env::var(LANGUAGE_VARIABLE)
        .ok()
        .and_then(|code| Language::from_code(&code))
    {
        set_language(language);
    }
    let (sender, requests) = channel();
    thread::spawn(move || {
        let mut input = io::stdin().lock();
        while let Ok(Some(request)) = read_request(&mut input) {
            if sender.send(request).is_err() {
                return;
            }
        }
        process::exit(0);
    });
    let mut output = io::stdout().lock();
    let mut source = match PdfSource::open_mapped(path, map) {
        Ok(source) => source,
        Err(error) => return write_error(&mut output, &error),
    };
    write_ok(&mut output, 0, &(source.page_count() as u64).to_le_bytes())?;

    for (index, limit) in requests {
        let plain = |bytes| PageImage {
            mime: MIMES[0],
            bytes,
        };
        let reply = match limit {
            WHOLE_PAGE => source.read_page(index),
            TEXT => source
                .read_text(index)
                .map(|words| plain(encode_words(&words))),
            limit => source.read_page_start(index, limit).map(plain),
        };
        match reply {
            Ok(page) => {
                let mime = MIMES.iter().position(|mime| *mime == page.mime);
                write_ok(&mut output, mime.unwrap_or(0) as u8, &page.bytes)?;
            }
            Err(error) => write_error(&mut output, &error)?,
        }
    }
    Ok(())
}

/// PDF abierto en otro proceso.
pub(crate) struct IsolatedPdf {
    program: PathBuf,
    path: PathBuf,
    page_count: usize,
    /// `None` si terminó por superar sus límites: se crea otro al hacer falta.
    worker: Option<Worker>,
    /// Páginas que superaron los límites. No se vuelven a intentar.
    rejected: HashSet<usize>,
}

impl IsolatedPdf {
    pub(crate) fn open(program: &Path, path: &Path) -> Result<Self, ComicError> {
        let (worker, page_count) = Worker::start(program, path)?;
        Ok(Self {
            program: program.to_path_buf(),
            path: path.to_path_buf(),
            page_count,
            worker: Some(worker),
            rejected: HashSet::new(),
        })
    }

    fn ask(&mut self, index: usize, limit: u64) -> Reply {
        if index >= self.page_count {
            return Err(ComicError::PageOutOfRange);
        }
        if self.rejected.contains(&index) {
            return Err(ComicError::TooDemanding);
        }
        let mut worker = match self.worker.take() {
            Some(worker) => worker,
            None => Worker::start(&self.program, &self.path)?.0,
        };
        let reply = worker.ask(index, limit);
        if !matches!(reply, Err(ComicError::TooDemanding)) {
            self.worker = Some(worker);
            return reply;
        }
        // Si el archivo ya no está, la página no tiene la culpa: al volver a conectar
        // su unidad se podrá leer.
        std::fs::metadata(&self.path)?;
        self.rejected.insert(index);
        reply
    }
}

impl ComicSource for IsolatedPdf {
    fn page_count(&self) -> usize {
        self.page_count
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        self.ask(index, WHOLE_PAGE)
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        Ok(self.ask(index, limit.min(MAX_PAGE_BYTES))?.bytes)
    }

    fn read_text(&mut self, index: usize) -> Result<Vec<PageWord>, ComicError> {
        Ok(decode_words(&self.ask(index, TEXT)?.bytes))
    }
}

struct Worker {
    process: Child,
    requests: ChildStdin,
    /// Un hilo recoge las respuestas: así se puede dejar de esperar.
    replies: Receiver<Reply>,
}

impl Worker {
    fn start(program: &Path, path: &Path) -> Result<(Self, usize), ComicError> {
        let mut command = Command::new(program);
        command
            .arg(PDF_WORKER_ARGUMENT)
            .arg(path)
            .env(LANGUAGE_VARIABLE, language().code())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let mut process = command.spawn().map_err(ComicError::Io)?;
        let (Some(requests), Some(output)) = (process.stdin.take(), process.stdout.take()) else {
            return Err(ComicError::Io(io::ErrorKind::BrokenPipe.into()));
        };
        let (sender, replies) = sync_channel(1);
        thread::spawn(move || {
            let mut output = BufReader::new(output);
            // Termina cuando el otro proceso se cierra o ya nadie espera respuesta.
            while let Ok(reply) = read_reply(&mut output) {
                if sender.send(reply).is_err() {
                    break;
                }
            }
        });
        let worker = Self {
            process,
            requests,
            replies,
        };
        let count = worker.wait(OPEN_TIMEOUT)?.bytes;
        let count = <[u8; 8]>::try_from(count).map_err(|_| ComicError::Damaged)?;
        Ok((worker, u64::from_le_bytes(count) as usize))
    }

    fn ask(&mut self, index: usize, limit: u64) -> Reply {
        let mut request = [0; 16];
        request[..8].copy_from_slice(&(index as u64).to_le_bytes());
        request[8..].copy_from_slice(&limit.to_le_bytes());
        self.requests
            .write_all(&request)
            .map_err(|_| ComicError::TooDemanding)?;
        self.wait(PAGE_TIMEOUT)
    }

    /// Si el proceso termina o no responde a tiempo, superó sus límites.
    fn wait(&self, timeout: Duration) -> Reply {
        self.replies
            .recv_timeout(timeout)
            .unwrap_or(Err(ComicError::TooDemanding))
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        // Puede haber terminado ya; en ambos casos se recoge su final.
        let _ = self.process.kill();
        let _ = self.process.wait();
    }
}

const MIMES: [&str; 2] = ["image/jpeg", "image/bmp"];

fn read_request(input: &mut impl Read) -> io::Result<Option<(usize, u64)>> {
    let mut request = [0; 16];
    match input.read_exact(&mut request) {
        Ok(()) => {
            let number = |at: usize| {
                let mut bytes = [0; 8];
                bytes.copy_from_slice(&request[at..at + 8]);
                u64::from_le_bytes(bytes)
            };
            Ok(Some((number(0) as usize, number(8))))
        }
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => Ok(None),
        Err(error) => Err(error),
    }
}

// Texto: una palabra por línea, con sus cuatro medidas delante.

fn encode_words(words: &[PageWord]) -> Vec<u8> {
    let mut lines = String::new();
    for word in words {
        let text = word.text.replace(['\n', '\r'], "");
        lines += &format!(
            "{} {} {} {} {text}\n",
            word.left, word.top, word.right, word.bottom
        );
    }
    lines.into_bytes()
}

fn decode_words(bytes: &[u8]) -> Vec<PageWord> {
    let read = |line: &str| {
        let mut parts = line.splitn(5, ' ');
        let mut number = || parts.next()?.parse().ok();
        Some(PageWord {
            left: number()?,
            top: number()?,
            right: number()?,
            bottom: number()?,
            text: parts.next()?.to_owned(),
        })
    };
    String::from_utf8_lossy(bytes)
        .lines()
        .filter_map(read)
        .collect()
}

// Respuesta: código (0 si todo fue bien), tipo de imagen, longitud y contenido.

fn write_ok(output: &mut impl Write, mime: u8, bytes: &[u8]) -> io::Result<()> {
    write_reply(output, 0, mime, bytes)
}

fn write_error(output: &mut impl Write, error: &ComicError) -> io::Result<()> {
    let detail = match error {
        ComicError::Io(error) => io_reason(error),
        _ => String::new(),
    };
    write_reply(output, code_of(error), 0, detail.as_bytes())
}

fn write_reply(output: &mut impl Write, code: u8, mime: u8, bytes: &[u8]) -> io::Result<()> {
    output.write_all(&[code, mime])?;
    output.write_all(&(bytes.len() as u64).to_le_bytes())?;
    output.write_all(bytes)?;
    output.flush()
}

fn read_reply(input: &mut impl Read) -> io::Result<Reply> {
    let mut header = [0; 10];
    input.read_exact(&mut header)?;
    let mut length = [0; 8];
    length.copy_from_slice(&header[2..]);
    let length = u64::from_le_bytes(length);
    if length > MAX_PAGE_BYTES {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = vec![0; length as usize];
    input.read_exact(&mut bytes)?;
    Ok(match header[0] {
        0 => Ok(PageImage {
            mime: MIMES.get(usize::from(header[1])).unwrap_or(&MIMES[0]),
            bytes,
        }),
        code => Err(error_of(code, &bytes)),
    })
}

fn code_of(error: &ComicError) -> u8 {
    match error {
        ComicError::Io(_) => 1,
        ComicError::NotFound => 2,
        ComicError::Encrypted => 3,
        ComicError::NoPages => 4,
        ComicError::TooManyEntries => 5,
        ComicError::FileTooLarge => 6,
        ComicError::PageTooLarge => 7,
        ComicError::PageOutOfRange => 8,
        ComicError::InvalidImage => 9,
        _ => 10,
    }
}

fn error_of(code: u8, detail: &[u8]) -> ComicError {
    match code {
        1 => ComicError::Unreadable(String::from_utf8_lossy(detail).into_owned()),
        2 => ComicError::NotFound,
        3 => ComicError::Encrypted,
        4 => ComicError::NoPages,
        5 => ComicError::TooManyEntries,
        6 => ComicError::FileTooLarge,
        7 => ComicError::PageTooLarge,
        8 => ComicError::PageOutOfRange,
        9 => ComicError::InvalidImage,
        _ => ComicError::Damaged,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_survive_the_trip() {
        let word = |text: &str| PageWord {
            text: text.into(),
            left: 0.125,
            top: 0.5,
            right: 0.25,
            bottom: 0.75,
        };
        let words = [word("¿Ámbar?"), word("a b")];
        assert_eq!(decode_words(&encode_words(&words)), words);
        assert!(decode_words(b"basura\n1 2 3\n").is_empty());
    }

    #[test]
    fn replies_survive_the_trip() {
        let mut wire = Vec::new();
        write_ok(&mut wire, 1, b"imagen").unwrap();
        write_error(&mut wire, &ComicError::Encrypted).unwrap();
        write_error(
            &mut wire,
            &io::Error::from(io::ErrorKind::OutOfMemory).into(),
        )
        .unwrap();
        let mut wire = wire.as_slice();
        let page = read_reply(&mut wire).unwrap().unwrap();
        assert_eq!(
            (page.mime, page.bytes.as_slice()),
            ("image/bmp", &b"imagen"[..])
        );
        assert!(matches!(
            read_reply(&mut wire).unwrap(),
            Err(ComicError::Encrypted)
        ));
        assert!(matches!(
            read_reply(&mut wire).unwrap(),
            Err(ComicError::Unreadable(reason)) if reason == "no hay memoria suficiente"
        ));
        assert!(read_reply(&mut wire).is_err());
    }
}
