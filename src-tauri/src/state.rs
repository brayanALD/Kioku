use std::{
    collections::HashMap,
    fs,
    ops::{Deref, DerefMut},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError, TryLockError,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use comic_core::{Details, io_reason, messages};
use comic_formats::{ComicError, ComicSource, PageImage, PageWord};
use comic_imaging::{NEARBY, THUMBNAIL};
use comic_library::{
    AddOutcome, Backup, Comic, Library, LibraryError, Places, Presence, Progress, ReadingMode,
    fingerprint, folder_fingerprint,
};
use serde::Serialize;

use crate::turns::Turns;

const COVERS_AT_ONCE: usize = 3;

/// Cómic abierto. El `id` cambia en cada apertura para no mezclar páginas.
pub struct OpenBook {
    pub id: u64,
    pub title: String,
    pub page_count: usize,
    pub start_page: usize,
    /// Parte de esa página ya leída, si es una tira vertical.
    pub start_offset: f64,
    /// Ficha en la biblioteca, o el motivo por el que no se pudo guardar.
    pub comic_id: Result<i64, String>,
    /// No estaba en la biblioteca: se ha añadido al abrirlo.
    pub added: bool,
    source: Mutex<Box<dyn ComicSource>>,
    /// Miniaturas ya creadas. Pesan unos KB cada una y se liberan al cerrar.
    thumbnails: Mutex<HashMap<usize, Vec<u8>>>,
    sizes: OnceLock<Vec<Option<PageSize>>>,
    /// Palabras de cada página, a medida que se piden.
    texts: Mutex<HashMap<usize, Arc<[PageWord]>>>,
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

    /// Parece un webtoon: casi todas sus primeras páginas son tiras muy altas. La primera
    /// no cuenta si hay más, porque suele ser una portada normal.
    pub fn looks_like_strip(&self) -> bool {
        let first = usize::from(self.page_count > 2);
        let sizes: Vec<_> = (first..self.page_count.min(first + NEARBY))
            .filter_map(|index| self.page_size(index))
            .collect();
        let strips = sizes
            .iter()
            .filter(|PageSize(width, height)| comic_imaging::is_strip((*width, *height)))
            .count();
        strips * 2 > sizes.len()
    }

    /// Palabras de una página. Vacío si el formato no guarda texto.
    pub fn words(&self, index: usize) -> Result<Arc<[PageWord]>, ComicError> {
        if let Some(words) = lock(&self.texts).get(&index) {
            return Ok(Arc::clone(words));
        }
        let words: Arc<[PageWord]> = lock(&self.source).read_text(index)?.into();
        lock(&self.texts).insert(index, Arc::clone(&words));
        Ok(words)
    }

    /// Tamaño de una página, o `None` si no se puede conocer sin mostrarla.
    fn page_size(&self, index: usize) -> Option<PageSize> {
        size_of_page(&mut **lock(&self.source), index)
            .map(|(width, height)| PageSize(width, height))
    }

    /// Miniatura de una página. `turns` limita cuántas se reducen a la vez.
    fn thumbnail(&self, index: usize, turns: &Turns) -> Result<PageImage, ComicError> {
        let cached = || lock(&self.thumbnails).get(&index).cloned();
        let jpeg = |bytes| PageImage {
            mime: "image/jpeg",
            bytes,
        };
        if let Some(bytes) = cached() {
            return Ok(jpeg(bytes));
        }
        let _turn = turns.take();
        if let Some(bytes) = cached() {
            return Ok(jpeg(bytes));
        }
        let page = self.read_page(index)?;
        // Formatos que no sabemos reducir: los mostrará la propia ventana.
        let Ok(bytes) = comic_imaging::cover(&page.bytes, THUMBNAIL, None) else {
            return Ok(page);
        };
        lock(&self.thumbnails).insert(index, bytes.clone());
        Ok(jpeg(bytes))
    }
}

/// Tamaño de una página, o `None` si no se puede conocer sin mostrarla.
pub fn size_of_page(source: &mut dyn ComicSource, index: usize) -> Option<(u32, u32)> {
    let start = source.read_page_start(index, SIZE_SAMPLE).ok()?;
    comic_imaging::dimensions(&start)
}

/// Datos que comparten los comandos mientras la aplicación está abierta.
pub struct AppState {
    book: Mutex<Option<Arc<OpenBook>>>,
    /// Si los datos no se pueden abrir se conserva el motivo: leer sigue siendo posible.
    /// Vacía cuando Kioku se está cerrando.
    library: Result<Mutex<Option<Library>>, LibraryError>,
    /// Archivo que Windows pide abrir, al arrancar o con Kioku ya abierto.
    startup_file: Mutex<Option<PathBuf>>,
    /// Lo último que se ha soltado en la ventana, a la espera de que la interfaz lo pida.
    dropped: Mutex<Vec<PathBuf>>,
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub covers_dir: PathBuf,
    /// Limita cuántas imágenes se reducen a la vez, y con ello la memoria.
    pub cover_turns: Turns,
    pub import: ImportControl,
    /// Archivo elegido para un cómic perdido, a la espera de confirmación.
    located: Mutex<Option<(i64, NewComic)>>,
    /// Copia de seguridad elegida, a la espera de confirmación.
    pub backup: Mutex<Option<Backup>>,
    /// Lo tiene quien escribe un archivo que no debe quedar a medias.
    pub writing: Mutex<()>,
}

/// La biblioteca, reservada para quien la pide.
pub struct OpenLibrary<'a>(MutexGuard<'a, Option<Library>>);

impl Deref for OpenLibrary<'_> {
    type Target = Library;

    fn deref(&self) -> &Library {
        self.0.as_ref().expect(OPEN)
    }
}

impl DerefMut for OpenLibrary<'_> {
    fn deref_mut(&mut self) -> &mut Library {
        self.0.as_mut().expect(OPEN)
    }
}

const OPEN: &str = "solo se crea si está abierta";

/// Resultado de buscar el archivo de un cómic perdido.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Located {
    Same,
    Different { pages: usize },
}

/// Evita dos importaciones a la vez y permite detener la que está en curso.
#[derive(Default)]
pub struct ImportControl {
    running: AtomicBool,
    /// Hay algo a medias. Falso mientras solo se está eligiendo qué importar.
    working: AtomicBool,
    cancelled: AtomicBool,
    /// Kioku se cierra: no empieza ninguna más.
    closed: AtomicBool,
}

impl ImportControl {
    /// Devuelve `None` si ya hay una importación. Al soltar el permiso, termina.
    pub fn start(&self) -> Option<ImportPermit<'_>> {
        let permit = self.start_choosing()?;
        permit.begin().then_some(permit)
    }

    /// Reserva el sitio mientras alguien elige en un diálogo. Después hay que llamar a
    /// [`ImportPermit::begin`].
    pub fn start_choosing(&self) -> Option<ImportPermit<'_>> {
        if self.running.swap(true, Ordering::AcqRel) {
            return None;
        }
        self.cancelled.store(false, Ordering::Release);
        Some(ImportPermit(self))
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
    }

    /// Detiene la que esté en marcha y espera a que termine con el cómic que tiene entre manos.
    fn close(&self, deadline: Instant) {
        self.closed.store(true, Ordering::SeqCst);
        self.cancel();
        while self.working.load(Ordering::SeqCst) && Instant::now() < deadline {
            thread::sleep(PAUSE);
        }
    }
}

pub struct ImportPermit<'a>(&'a ImportControl);

impl ImportPermit<'_> {
    /// Empieza el trabajo. Devuelve si se puede: Kioku quizá se esté cerrando.
    pub fn begin(&self) -> bool {
        self.0.working.store(true, Ordering::SeqCst);
        // Después de anotarlo: así quien cierra lo espera, o aquí se sabe que ya se cierra.
        !self.0.closed.load(Ordering::SeqCst)
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.cancelled.load(Ordering::Acquire)
    }
}

impl Drop for ImportPermit<'_> {
    fn drop(&mut self) {
        self.0.working.store(false, Ordering::SeqCst);
        self.0.running.store(false, Ordering::Release);
    }
}

impl AppState {
    pub fn new(data_dir: &Path, cache_dir: &Path, startup_file: Option<PathBuf>) -> Self {
        let library = fs::create_dir_all(data_dir)
            .map_err(LibraryError::Folder)
            .and_then(|()| Library::open(&data_dir.join("kioku.db")))
            .map(|library| Mutex::new(Some(library)));
        Self {
            book: Mutex::new(None),
            library,
            startup_file: Mutex::new(startup_file),
            dropped: Mutex::default(),
            data_dir: data_dir.to_path_buf(),
            cache_dir: cache_dir.to_path_buf(),
            covers_dir: cache_dir.join("covers"),
            cover_turns: Turns::new(COVERS_AT_ONCE),
            import: ImportControl::default(),
            located: Mutex::default(),
            backup: Mutex::default(),
            writing: Mutex::default(),
        }
    }

    pub fn library(&self) -> Result<OpenLibrary<'_>, String> {
        let library = lock(self.library.as_ref().map_err(LibraryError::to_string)?);
        if library.is_none() {
            return Err(messages::CLOSING.into());
        }
        Ok(OpenLibrary(library))
    }

    /// Deja todo guardado antes de cerrar Kioku: detiene la importación entre dos cómics, cierra
    /// el que se lee y suelta la base de datos. Repetirlo no hace nada.
    ///
    /// Pasado `limit` no espera más. No se pierde nada: cada cambio en la base de datos se
    /// guarda entero o no se guarda.
    pub fn shut_down(&self, limit: Duration) {
        let deadline = Instant::now() + limit;
        self.import.close(deadline);
        // Con él termina el proceso que lee los PDF.
        *lock(&self.book) = None;
        drop(lock_before(&self.writing, deadline));
        let library = self.library.as_ref().ok();
        if let Some(mut library) = library.and_then(|library| lock_before(library, deadline))
            && let Some(library) = library.take()
            && let Err(error) = library.close()
        {
            eprintln!("No se pudo cerrar la biblioteca: {error}");
        }
    }

    pub fn comic(&self, id: i64) -> Result<Comic, String> {
        self.library()?
            .comic(id)
            .map_err(|error| error.to_string())?
            .ok_or_else(|| messages::COMIC_GONE.into())
    }

    pub fn open_later(&self, file: PathBuf) {
        *lock(&self.startup_file) = Some(file);
    }

    pub fn take_startup_file(&self) -> Option<PathBuf> {
        lock(&self.startup_file).take()
    }

    pub fn keep_dropped(&self, paths: Vec<PathBuf>) {
        *lock(&self.dropped) = paths;
    }

    pub fn take_dropped(&self) -> Vec<PathBuf> {
        std::mem::take(&mut *lock(&self.dropped))
    }

    /// Guarda el cómic en la biblioteca, o actualiza su ficha si ya estaba.
    pub fn register(&self, comic: &NewComic) -> Result<(Comic, AddOutcome), String> {
        let library = self.library()?;
        let save = || -> Result<_, LibraryError> {
            let (saved, outcome) =
                library.add(&comic.path, &comic.fingerprint, comic.page_count)?;
            library.set_detected_details(saved.id, &comic.details)?;
            library.set_detected_manga(saved.id, comic.right_to_left)?;
            Ok((library.comic(saved.id)?.unwrap_or(saved), outcome))
        };
        save().map_err(|error| error.to_string())
    }

    /// Si el archivo de un cómic está. Si falta, lo anota; de una unidad que no responde no se
    /// sabe nada.
    pub fn presence(&self, id: i64) -> Result<Presence, String> {
        let presence = Places::default().presence(&self.comic(id)?.path);
        if presence != Presence::Offline {
            self.library()?
                .set_lost(&[(id, presence == Presence::Gone)])
                .map_err(|error| error.to_string())?;
        }
        Ok(presence)
    }

    /// Asocia un cómic perdido con el archivo elegido. Si su contenido no es el mismo,
    /// lo guarda en espera hasta que se confirme con [`Self::use_located`].
    pub fn locate(&self, id: i64, path: &Path) -> Result<Located, String> {
        let known = self.comic(id)?.fingerprint;
        let path = absolute(path)?;
        let mut source = open_source(&path).map_err(|error| error.to_string())?;
        let comic = NewComic::read(&path, &mut *source)?;
        if known.is_some_and(|known| known != comic.fingerprint) {
            let pages = comic.page_count;
            *lock(&self.located) = Some((id, comic));
            return Ok(Located::Different { pages });
        }
        self.relocate(id, &comic)?;
        Ok(Located::Same)
    }

    pub fn use_located(&self, id: i64) -> Result<(), String> {
        let Some((_, comic)) = lock(&self.located).take_if(|(waiting, _)| *waiting == id) else {
            return Err(messages::CHOOSE_FILE_AGAIN.into());
        };
        self.relocate(id, &comic)
    }

    fn relocate(&self, id: i64, comic: &NewComic) -> Result<(), String> {
        self.library()?
            .relocate(id, &comic.path, &comic.fingerprint, comic.page_count)
            .map_err(|error| error.to_string())
    }

    /// Descarta las correcciones de un cómic y vuelve a detectar sus datos.
    pub fn detect_details(&self, id: i64) -> Result<(), String> {
        let path = self.comic(id)?.path;
        // Si el archivo no está disponible, queda al menos lo que dice su nombre.
        let info = open_source(&path)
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
        let mut source = open_source(&path).map_err(|error| error.to_string())?;
        let page_count = source.page_count();
        let registered =
            NewComic::read(&path, &mut *source).and_then(|comic| self.register(&comic));
        let added = matches!(registered, Ok((_, AddOutcome::Added)));
        let (comic_id, (start_page, start_offset), title) = match registered {
            Ok((comic, _)) => (Ok(comic.id), start_of(&comic), comic.details.label(&path)),
            Err(reason) => (
                Err(reason),
                (0, 0.0),
                Details::from_path(&path).label(&path),
            ),
        };
        let book = Arc::new(OpenBook {
            id: new_id(),
            title,
            page_count,
            start_page,
            start_offset,
            comic_id,
            added,
            source: Mutex::new(source),
            thumbnails: Mutex::default(),
            sizes: OnceLock::new(),
            texts: Mutex::default(),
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
        book.thumbnail(index, &self.cover_turns)
    }

    pub fn save_progress(&self, id: u64, progress: Progress) -> Result<(), String> {
        self.update_book(id, |library, comic| library.save_progress(comic, progress))
    }

    pub fn save_mode(&self, id: u64, mode: ReadingMode) -> Result<(), String> {
        self.update_book(id, |library, comic| {
            library.set_reading_mode(&[comic], mode)
        })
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

/// Por dónde se abre un cómic: página y altura. Uno ya terminado empieza de nuevo.
fn start_of(comic: &Comic) -> (usize, f64) {
    if comic.finished && comic.page + 1 >= comic.page_count {
        (0, 0.0)
    } else {
        (comic.page, comic.page_offset)
    }
}

/// Lo que se guarda de un cómic al añadirlo a la biblioteca.
pub struct NewComic {
    path: PathBuf,
    page_count: usize,
    fingerprint: String,
    details: Details,
    right_to_left: bool,
}

impl NewComic {
    /// Reúne los datos de un cómic ya abierto. Es la parte lenta: lee del disco.
    ///
    /// Los datos que trae el propio cómic tienen preferencia sobre los que se
    /// deducen de su nombre.
    pub fn read(path: &Path, source: &mut dyn ComicSource) -> Result<Self, String> {
        let info = source.info().unwrap_or_default();
        let fingerprint = if path.is_dir() {
            let pages = comic_formats::folder_pages(path).map_err(|error| error.to_string())?;
            folder_fingerprint(&pages)
        } else {
            fingerprint(path)
        }
        .map_err(|error| messages::COMIC_UNREADABLE.with(io_reason(&error)))?;
        Ok(Self {
            page_count: source.page_count(),
            fingerprint,
            details: info.details.or(Details::from_path(path)),
            right_to_left: info.right_to_left,
            path: path.to_path_buf(),
        })
    }
}

/// Abre un cómic. Los PDF se leen en otro proceso, que es este mismo programa.
pub fn open_source(path: &Path) -> Result<Box<dyn ComicSource>, ComicError> {
    // En las pruebas, el programa en marcha no es Kioku y no sabría leerlos.
    let program = std::env::current_exe().ok().filter(|_| !cfg!(test));
    comic_formats::open_isolating_pdf(path, program.as_deref())
}

pub fn absolute(path: &Path) -> Result<PathBuf, String> {
    std::path::absolute(path).map_err(|error| messages::INVALID_PATH.with(io_reason(&error)))
}

/// Identificador distinto en cada apertura, también entre sesiones.
/// En milisegundos cabe sin pérdida en un número de JavaScript.
pub fn new_id() -> u64 {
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

/// Cada cuánto se mira si algo ya ha terminado.
const PAUSE: Duration = Duration::from_millis(10);

/// Toma el candado si queda libre a tiempo.
fn lock_before<T>(mutex: &Mutex<T>, deadline: Instant) -> Option<MutexGuard<'_, T>> {
    loop {
        match mutex.try_lock() {
            Ok(guard) => return Some(guard),
            Err(TryLockError::Poisoned(error)) => return Some(error.into_inner()),
            Err(TryLockError::WouldBlock) if Instant::now() >= deadline => return None,
            Err(TryLockError::WouldBlock) => thread::sleep(PAUSE),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_waits_for_the_work_and_leaves_the_library_whole() {
        use crate::test_support::{at, cbz, state};
        let dir = tempfile::TempDir::new().unwrap();
        let state = state(&dir);
        let comic = dir.path().join("a.cbz");
        fs::write(&comic, cbz(&["1.png", "2.png"])).unwrap();
        let book = state.open_book(&comic).unwrap();
        state.save_progress(book.id, at(1)).unwrap();
        let journal = state.data_dir.join("kioku.db-wal");
        assert!(journal.exists(), "los cambios esperan en el diario");

        let choosing = state.import.start_choosing().unwrap();
        state.shut_down(Duration::from_secs(5));
        assert!(!choosing.begin(), "ya no se empieza nada");
        drop(choosing);
        assert!(!journal.exists(), "todo está en la biblioteca");
        assert!(state.book(book.id).is_none());
        assert!(state.library().is_err());
        assert!(state.import.start().is_none());
        // Otra vez no molesta.
        state.shut_down(Duration::ZERO);
        let library = Library::open(&state.data_dir.join("kioku.db")).unwrap();
        assert_eq!(library.comics().unwrap()[0].page, 1);
    }

    #[test]
    fn closing_stops_an_import_but_never_waits_forever() {
        let control = ImportControl::default();
        let permit = control.start().unwrap();
        let begun = Instant::now();
        control.close(begun + Duration::from_millis(50));
        assert!(permit.is_cancelled());
        assert!(begun.elapsed() >= Duration::from_millis(50));
        thread::scope(|scope| {
            scope.spawn(|| {
                thread::sleep(Duration::from_millis(30));
                drop(permit);
            });
            let begun = Instant::now();
            control.close(begun + Duration::from_secs(20));
            assert!(begun.elapsed() < Duration::from_secs(10));
        });
    }

    #[test]
    fn ids_never_repeat() {
        let ids: Vec<u64> = (0..100).map(|_| new_id()).collect();
        assert!(ids.windows(2).all(|pair| pair[0] < pair[1]));
    }

    #[test]
    fn a_lost_comic_is_found_and_another_one_needs_confirmation() {
        use crate::test_support::{at, cbz, state};
        let dir = tempfile::TempDir::new().unwrap();
        let state = state(&dir);
        let [old, new, other] = ["a.cbz", "b.cbz", "c.cbz"].map(|name| dir.path().join(name));
        fs::write(&old, cbz(&["1.png", "2.png"])).unwrap();
        let book = state.open_book(&old).unwrap();
        assert!(book.added);
        let id = book.comic_id.clone().unwrap();
        state.save_progress(book.id, at(1)).unwrap();
        assert!(!state.open_book(&old).unwrap().added);
        assert_eq!(state.presence(id).unwrap(), Presence::Here);

        fs::rename(&old, &new).unwrap();
        fs::write(&other, cbz(&["1.png", "2.png", "3.png"])).unwrap();
        assert_eq!(state.presence(id).unwrap(), Presence::Gone);
        assert!(state.comic(id).unwrap().lost);
        assert_eq!(state.locate(id, &new).unwrap(), Located::Same);
        let found = state.comic(id).unwrap();
        assert_eq!((found.path, found.lost), (new.clone(), false));

        let different = state.locate(id, &other).unwrap();
        assert_eq!(different, Located::Different { pages: 3 });
        assert_eq!(state.comic(id).unwrap().path, new, "aún no cambia");
        assert!(state.use_located(id + 1).is_err());
        state.use_located(id).unwrap();
        let comic = state.comic(id).unwrap();
        assert_eq!((comic.path, comic.page, comic.page_count), (other, 1, 3));
        assert!(state.use_located(id).is_err());
    }

    #[test]
    fn recognizes_a_webtoon_by_its_pages() {
        use crate::test_support::{cbz_of, sized_page, state};
        let dir = tempfile::TempDir::new().unwrap();
        let state = state(&dir);
        let strip = |name: &str, pages: &[(u32, u32)]| {
            let path = dir.path().join(name);
            let pages: Vec<_> = pages.iter().map(|size| sized_page(*size)).collect();
            fs::write(&path, cbz_of(&pages)).unwrap();
            state.open_book(&path).unwrap().looks_like_strip()
        };
        let (page, tall) = ((800, 1200), (800, 9000));
        assert!(strip("a.cbz", &[tall, tall]));
        assert!(strip("b.cbz", &[page, tall, tall, tall]), "con portada");
        assert!(!strip("c.cbz", &[page, page, tall, page]));
        assert!(!strip("d.cbz", &[page]));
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
