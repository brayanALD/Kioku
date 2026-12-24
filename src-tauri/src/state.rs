use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use comic_formats::{ComicError, ComicSource, PageImage};
use comic_library::{Library, Progress};

/// Cómic abierto. El `id` cambia en cada apertura para no mezclar páginas.
pub struct OpenBook {
    pub id: u64,
    pub path: PathBuf,
    pub page_count: usize,
    source: Mutex<Box<dyn ComicSource>>,
}

impl OpenBook {
    pub fn read_page(&self, index: usize) -> Result<PageImage, ComicError> {
        lock(&self.source).read_page(index)
    }
}

/// Datos que comparten los comandos mientras la aplicación está abierta.
pub struct AppState {
    book: Mutex<Option<Arc<OpenBook>>>,
    /// Si los datos no se pueden abrir se conserva el motivo: leer sigue siendo posible.
    library: Result<Mutex<Library>, String>,
    /// Archivo recibido al arrancar, por ejemplo con "Abrir con…".
    startup_file: Mutex<Option<PathBuf>>,
}

impl AppState {
    pub fn new(data_dir: &Path) -> Self {
        let library = fs::create_dir_all(data_dir)
            .map_err(|error| format!("No se pudo crear la carpeta de datos: {error}"))
            .and_then(|()| {
                Library::open(&data_dir.join("kioku.db")).map_err(|error| error.to_string())
            })
            .map(Mutex::new);
        Self {
            book: Mutex::new(None),
            library,
            startup_file: Mutex::new(std::env::args_os().nth(1).map(PathBuf::from)),
        }
    }

    pub fn library(&self) -> Result<MutexGuard<'_, Library>, String> {
        self.library.as_ref().map(lock).map_err(Clone::clone)
    }

    pub fn take_startup_file(&self) -> Option<PathBuf> {
        lock(&self.startup_file).take()
    }

    /// Abre un cómic y sustituye al anterior. Si falla, el anterior sigue abierto.
    pub fn open_book(&self, path: &Path) -> Result<Arc<OpenBook>, String> {
        let path =
            std::path::absolute(path).map_err(|error| format!("La ruta no es válida: {error}"))?;
        let source = comic_formats::open(&path).map_err(|error| error.to_string())?;
        let book = Arc::new(OpenBook {
            id: new_id(),
            page_count: source.page_count(),
            path,
            source: Mutex::new(source),
        });
        *lock(&self.book) = Some(Arc::clone(&book));
        Ok(book)
    }

    /// Devuelve el cómic abierto solo si es el que se pide.
    pub fn book(&self, id: u64) -> Option<Arc<OpenBook>> {
        lock(&self.book)
            .as_ref()
            .filter(|book| book.id == id)
            .cloned()
    }

    pub fn close_book(&self, id: u64) {
        let mut book = lock(&self.book);
        if book.as_ref().is_some_and(|book| book.id == id) {
            *book = None;
        }
    }

    pub fn save_progress(&self, id: u64, page: usize) -> Result<(), String> {
        // Un aviso tardío de un cómic ya cerrado no tiene nada que guardar.
        let Some(book) = self.book(id) else {
            return Ok(());
        };
        let progress = Progress {
            path: book.path.clone(),
            page: page.min(book.page_count - 1),
            page_count: book.page_count,
        };
        self.library()?
            .save_progress(&progress)
            .map_err(|error| error.to_string())
    }
}

/// Identificador distinto en cada apertura, también entre sesiones.
/// En milisegundos cabe sin pérdida en un número de JavaScript.
fn new_id() -> u64 {
    static LAST: Mutex<u64> = Mutex::new(0);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as u64);
    let mut last = lock(&LAST);
    *last = now.max(*last + 1);
    *last
}

/// Toma el candado aunque otro hilo fallara mientras lo tenía.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_never_repeat() {
        let ids: Vec<u64> = (0..100).map(|_| new_id()).collect();
        assert!(ids.windows(2).all(|pair| pair[0] < pair[1]));
    }
}
