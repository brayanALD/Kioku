use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

use comic_core::Details;
use comic_formats::{ComicError, ComicInfo, ComicSource, PageImage};
use comic_imaging::THUMBNAIL;
use comic_library::{
    AddOutcome, Comic, Library, LibraryError, ReadingMode, fingerprint, folder_fingerprint,
};
use serde::Serialize;

/// Cómic abierto. El `id` cambia en cada apertura para no mezclar páginas.
pub struct OpenBook {
    pub id: u64,
    pub title: String,
    pub page_count: usize,
    pub start_page: usize,
    /// Ficha en la biblioteca, o el motivo por el que no se pudo guardar.
    comic_id: Result<i64, String>,
    source: Mutex<Box<dyn ComicSource>>,
    /// Miniaturas ya creadas. Pesan unos KB cada una y se liberan al cerrar.
    thumbnails: Mutex<HashMap<usize, Vec<u8>>>,
    sizes: OnceLock<Vec<Option<PageSize>>>,
}

/// Ancho y alto de una página en píxeles.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct PageSize(u32, u32);

/// Bytes que bastan casi siempre para encontrar el tamaño de una imagen.
const SIZE_SAMPLE: u64 = 64 * 1024;

impl OpenBook {
    pub fn read_page(&self, index: usize) -> Result<PageImage, ComicError> {
        lock(&self.source).read_page(index)
    }

    /// Tamaño de todas las páginas. Se calcula una sola vez, y se abandona si
    /// `still_open` indica que el cómic ya se cerró.
    pub fn page_sizes(&self, still_open: impl Fn() -> bool) -> &[Option<PageSize>] {
        self.sizes.get_or_init(|| {
            // El archivo se libera entre página y página: así no retrasa a la que se lee.
            (0..self.page_count)
                .take_while(|_| still_open())
                .map(|index| self.page_size(index))
                .collect()
        })
    }

    /// Tamaño de una página, o `None` si no se puede conocer sin mostrarla.
    fn page_size(&self, index: usize) -> Option<PageSize> {
        let start = lock(&self.source)
            .read_page_start(index, SIZE_SAMPLE)
            .ok()?;
        comic_imaging::dimensions(&start).map(|(width, height)| PageSize(width, height))
    }

    /// Miniatura de una página. `turn` evita reducir varias imágenes a la vez.
    fn thumbnail(&self, index: usize, turn: &Mutex<()>) -> Result<PageImage, ComicError> {
        let cached = || lock(&self.thumbnails).get(&index).cloned();
        let jpeg = |bytes| PageImage {
            mime: "image/jpeg",
            bytes,
        };
        if let Some(bytes) = cached() {
            return Ok(jpeg(bytes));
        }
        let _turn = lock(turn);
        if let Some(bytes) = cached() {
            return Ok(jpeg(bytes));
        }
        let page = self.read_page(index)?;
        // Formatos que no sabemos reducir: los mostrará la propia ventana.
        let Ok(bytes) = comic_imaging::reduce(&page.bytes, THUMBNAIL) else {
            return Ok(page);
        };
        lock(&self.thumbnails).insert(index, bytes.clone());
        Ok(jpeg(bytes))
    }
}

/// Datos que comparten los comandos mientras la aplicación está abierta.
pub struct AppState {
    book: Mutex<Option<Arc<OpenBook>>>,
    /// Si los datos no se pueden abrir se conserva el motivo: leer sigue siendo posible.
    library: Result<Mutex<Library>, String>,
    /// Archivo recibido al arrancar, por ejemplo con "Abrir con…".
    startup_file: Mutex<Option<PathBuf>>,
    pub covers_dir: PathBuf,
    /// Permite crear una sola portada a la vez, para limitar la memoria.
    pub cover_turn: Mutex<()>,
    pub import: ImportControl,
}

/// Evita dos importaciones a la vez y permite detener la que está en curso.
#[derive(Default)]
pub struct ImportControl {
    running: AtomicBool,
    cancelled: AtomicBool,
}

impl ImportControl {
    /// Devuelve `None` si ya hay una importación. Al soltar el permiso, termina.
    pub fn start(&self) -> Option<ImportPermit<'_>> {
        if self.running.swap(true, Ordering::AcqRel) {
            return None;
        }
        self.cancelled.store(false, Ordering::Release);
        Some(ImportPermit(self))
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
    }
}

pub struct ImportPermit<'a>(&'a ImportControl);

impl ImportPermit<'_> {
    pub fn is_cancelled(&self) -> bool {
        self.0.cancelled.load(Ordering::Acquire)
    }
}

impl Drop for ImportPermit<'_> {
    fn drop(&mut self) {
        self.0.running.store(false, Ordering::Release);
    }
}

impl AppState {
    pub fn new(data_dir: &Path, cache_dir: &Path, startup_file: Option<PathBuf>) -> Self {
        let library = fs::create_dir_all(data_dir)
            .map_err(|error| format!("No se pudo crear la carpeta de datos: {error}"))
            .and_then(|()| {
                Library::open(&data_dir.join("kioku.db")).map_err(|error| error.to_string())
            })
            .map(Mutex::new);
        Self {
            book: Mutex::new(None),
            library,
            startup_file: Mutex::new(startup_file),
            covers_dir: cache_dir.join("covers"),
            cover_turn: Mutex::new(()),
            import: ImportControl::default(),
        }
    }

    pub fn library(&self) -> Result<MutexGuard<'_, Library>, String> {
        self.library.as_ref().map(lock).map_err(Clone::clone)
    }

    pub fn comic(&self, id: i64) -> Result<Comic, String> {
        self.library()?
            .comic(id)
            .map_err(|error| error.to_string())?
            .ok_or_else(|| "Este cómic ya no está en la biblioteca.".into())
    }

    pub fn take_startup_file(&self) -> Option<PathBuf> {
        lock(&self.startup_file).take()
    }

    /// Guarda el cómic en la biblioteca, o actualiza su ficha si ya estaba.
    ///
    /// `info` son los datos que trae el propio cómic. Tienen preferencia sobre los
    /// que se deducen del nombre, pero no sobre los corregidos a mano.
    pub fn register(
        &self,
        path: &Path,
        page_count: usize,
        info: Option<ComicInfo>,
    ) -> Result<(Comic, AddOutcome), String> {
        let fingerprint = if path.is_dir() {
            let pages = comic_formats::folder_pages(path).map_err(|error| error.to_string())?;
            folder_fingerprint(&pages)
        } else {
            fingerprint(path)
        }
        .map_err(|error| format!("No se pudo leer el cómic: {error}"))?;
        let info = info.unwrap_or_default();
        let details = info.details.or(Details::from_path(path));

        let library = self.library()?;
        let save = || -> Result<_, LibraryError> {
            let (comic, outcome) = library.add(path, &fingerprint, page_count)?;
            library.set_detected_details(comic.id, &details)?;
            if outcome == AddOutcome::Added && info.right_to_left {
                let manga = ReadingMode {
                    right_to_left: true,
                    ..library.reading_mode(comic.id)?
                };
                library.set_reading_mode(comic.id, manga)?;
            }
            Ok((library.comic(comic.id)?.unwrap_or(comic), outcome))
        };
        save().map_err(|error| error.to_string())
    }

    /// Descarta las correcciones de un cómic y vuelve a detectar sus datos.
    pub fn detect_details(&self, id: i64) -> Result<(), String> {
        let path = self.comic(id)?.path;
        // Si el archivo no está disponible, queda al menos lo que dice su nombre.
        let info = comic_formats::open(&path)
            .ok()
            .and_then(|mut source| source.info())
            .unwrap_or_default();
        self.library()?
            .restore_details(id, &info.details.or(Details::from_path(&path)))
            .map_err(|error| error.to_string())
    }

    /// Abre un cómic y sustituye al anterior. Si falla, el anterior sigue abierto.
    pub fn open_book(&self, path: &Path) -> Result<Arc<OpenBook>, String> {
        let path = absolute(path)?;
        let mut source = comic_formats::open(&path).map_err(|error| error.to_string())?;
        let page_count = source.page_count();
        let (comic_id, start_page, title) = match self.register(&path, page_count, source.info()) {
            Ok((comic, _)) => (Ok(comic.id), comic.page, comic.details.label(&path)),
            Err(reason) => (Err(reason), 0, Details::from_path(&path).label(&path)),
        };
        let book = Arc::new(OpenBook {
            id: new_id(),
            title,
            page_count,
            start_page,
            comic_id,
            source: Mutex::new(source),
            thumbnails: Mutex::default(),
            sizes: OnceLock::new(),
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

    pub fn thumbnail(&self, book: &OpenBook, index: usize) -> Result<PageImage, ComicError> {
        book.thumbnail(index, &self.cover_turn)
    }

    pub fn save_progress(&self, id: u64, page: usize) -> Result<(), String> {
        self.update_book(id, |library, comic| library.save_progress(comic, page))
    }

    pub fn save_mode(&self, id: u64, mode: ReadingMode) -> Result<(), String> {
        self.update_book(id, |library, comic| library.set_reading_mode(comic, mode))
    }

    pub fn save_bookmark(&self, id: u64, page: usize, marked: bool) -> Result<(), String> {
        self.update_book(id, |library, comic| {
            library.set_bookmark(comic, page, marked)
        })
    }

    /// Guarda un dato del cómic abierto en la biblioteca.
    fn update_book(
        &self,
        id: u64,
        save: impl FnOnce(&Library, i64) -> Result<(), LibraryError>,
    ) -> Result<(), String> {
        // Un aviso tardío de un cómic ya cerrado no tiene nada que guardar.
        let Some(book) = self.book(id) else {
            return Ok(());
        };
        let comic_id = book.comic_id.clone()?;
        save(&*self.library()?, comic_id).map_err(|error| error.to_string())
    }

    /// Modo de lectura y marcadores. Si no hay datos, los valores iniciales.
    pub fn reading_data(&self, book: &OpenBook) -> (ReadingMode, Vec<usize>) {
        let (Ok(id), Ok(library)) = (&book.comic_id, self.library()) else {
            return Default::default();
        };
        (
            library.reading_mode(*id).unwrap_or_default(),
            library.bookmarks(*id).unwrap_or_default(),
        )
    }
}

pub fn absolute(path: &Path) -> Result<PathBuf, String> {
    std::path::absolute(path).map_err(|error| format!("La ruta no es válida: {error}"))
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
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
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

    #[test]
    fn only_one_import_runs_at_a_time() {
        let control = ImportControl::default();
        let permit = control.start().unwrap();
        assert!(control.start().is_none());
        control.cancel();
        assert!(permit.is_cancelled());
        drop(permit);
        assert!(!control.start().unwrap().is_cancelled());
    }
}
