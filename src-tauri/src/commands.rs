//! Órdenes que la interfaz puede pedir al motor.
//!
//! La interfaz nunca envía rutas: abre cómics por su ficha, y los archivos
//! nuevos llegan siempre del diálogo del sistema o al arrancar.

use std::{
    cell::Cell,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use comic_core::{
    ComicFormat, Details,
    messages::{self, IMPORT_RUNNING, Language},
};
use comic_library::{
    Collection, Comic, DetailsChange, Library, LibraryError, PageView, Places, Presence, Progress,
    ReadingMode,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::{
    import::{self, ImportProgress, ImportSummary},
    state::{AppState, Located, PageSize},
};

const COMIC_EXTENSIONS: &[&str] = &["cbz", "zip", "cbr", "rar", "cbt", "cb7", "7z", "pdf"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedComic {
    id: u64,
    /// Ficha en la biblioteca, o `null` si no se pudo guardar.
    comic_id: Option<i64>,
    /// Se ha añadido a la biblioteca al abrirlo.
    added: bool,
    title: String,
    page_count: usize,
    start_page: usize,
    start_offset: f64,
    /// Parece un webtoon: sin otra elección, se abre en vertical.
    strip: bool,
    /// Su formato puede guardar el texto de las páginas.
    searchable: bool,
    mode: Mode,
    bookmarks: Vec<usize>,
}

/// Modo de lectura tal como lo ve la interfaz.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mode {
    /// `null` si nadie lo ha decidido.
    right_to_left: Option<bool>,
    /// `null` si aún no se ha elegido.
    view: Option<View>,
    first_alone: bool,
    /// Los márgenes vacíos no se dibujan.
    trim: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum View {
    Single,
    Double,
    Book,
    Strip,
}

impl From<ReadingMode> for Mode {
    fn from(mode: ReadingMode) -> Self {
        Self {
            right_to_left: mode.right_to_left,
            view: mode.view.map(|view| match view {
                PageView::Single => View::Single,
                PageView::Double => View::Double,
                PageView::Book => View::Book,
                PageView::Strip => View::Strip,
            }),
            first_alone: mode.first_alone,
            trim: mode.trim,
        }
    }
}

impl From<Mode> for ReadingMode {
    fn from(mode: Mode) -> Self {
        Self {
            right_to_left: mode.right_to_left,
            view: mode.view.map(|view| match view {
                View::Single => PageView::Single,
                View::Double => PageView::Double,
                View::Book => PageView::Book,
                View::Strip => PageView::Strip,
            }),
            first_alone: mode.first_alone,
            trim: mode.trim,
        }
    }
}

/// Datos descriptivos tal como los ve la interfaz.
#[derive(Serialize, Deserialize)]
pub struct ComicDetails {
    series: String,
    volume: String,
    number: String,
    title: String,
    author: String,
    publisher: String,
    genre: String,
}

impl From<Details> for ComicDetails {
    fn from(details: Details) -> Self {
        Self {
            series: details.series,
            volume: details.volume,
            number: details.number,
            title: details.title,
            author: details.author,
            publisher: details.publisher,
            genre: details.genre,
        }
    }
}

impl From<ComicDetails> for Details {
    fn from(details: ComicDetails) -> Self {
        let clean = |text: String| text.trim().to_owned();
        Self {
            series: clean(details.series),
            volume: clean(details.volume),
            number: clean(details.number),
            title: clean(details.title),
            author: clean(details.author),
            publisher: clean(details.publisher),
            genre: clean(details.genre),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComicSummary {
    id: i64,
    /// Nombre completo, ya compuesto a partir de `details`.
    title: String,
    details: ComicDetails,
    /// Sus datos se corrigieron a mano.
    edited: bool,
    /// Solo para mostrarla; la interfaz no puede abrir rutas.
    path: String,
    page: usize,
    page_count: usize,
    read_order: Option<i64>,
    /// Segundos desde 1970.
    read_at: Option<i64>,
    /// Se terminó alguna vez, aunque ahora se esté releyendo.
    finished: bool,
    /// Se lee de derecha a izquierda.
    manga: bool,
    /// Alguien eligió su sentido, o lo dice su archivo.
    direction_known: bool,
    favorite: bool,
    /// Se buscó su archivo y no estaba, con su unidad conectada.
    lost: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectionSummary {
    id: i64,
    name: String,
    comics: Vec<i64>,
    by_hand: Option<bool>,
}

impl From<Collection> for CollectionSummary {
    fn from(collection: Collection) -> Self {
        Self {
            id: collection.id,
            name: collection.name,
            comics: collection.comics,
            by_hand: collection.by_hand,
        }
    }
}

impl From<Comic> for ComicSummary {
    fn from(comic: Comic) -> Self {
        Self {
            id: comic.id,
            title: comic.details.label(&comic.path),
            details: comic.details.into(),
            edited: comic.edited,
            path: comic.path.to_string_lossy().into_owned(),
            page: comic.page,
            page_count: comic.page_count,
            read_order: comic.read_order,
            read_at: comic.read_at,
            finished: comic.finished,
            manga: comic.manga,
            direction_known: comic.direction_known,
            favorite: comic.favorite,
            lost: comic.lost,
        }
    }
}

/// Idioma de los errores y de los diálogos. No es asíncrona a propósito: vale ya para lo que se
/// pida después.
#[tauri::command]
pub fn set_language(language: &str) {
    if let Some(language) = Language::from_code(language) {
        messages::set_language(language);
    }
}

#[tauri::command(async)]
pub fn startup_comic(state: State<'_, AppState>) -> Result<Option<OpenedComic>, String> {
    state
        .take_startup_file()
        .map(|path| open(&state, &path))
        .transpose()
}

#[tauri::command(async)]
pub fn library_comics(state: State<'_, AppState>) -> Result<Vec<ComicSummary>, String> {
    let comics = with_library(&state, Library::comics)?;
    Ok(comics.into_iter().map(ComicSummary::from).collect())
}

#[tauri::command(async)]
pub fn open_comic(state: State<'_, AppState>, id: i64) -> Result<OpenedComic, String> {
    let path = state.comic(id)?.path;
    open(&state, &path)
}

/// Si el archivo de un cómic está, falta, o vive en una unidad que no responde.
#[tauri::command(async)]
pub fn comic_presence(state: State<'_, AppState>, id: i64) -> Result<PresenceName, String> {
    state.presence(id).map(PresenceName::from)
}

/// Pide el archivo, o la carpeta de imágenes, de un cómic perdido. Devuelve `None` si se
/// cancela el diálogo.
#[tauri::command(async)]
pub fn locate_comic(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<Option<Located>, String> {
    let lost = state.comic(id)?.path;
    let dialog = app.dialog().file().set_title(messages::LOCATE_COMIC);
    let chosen = if ComicFormat::from_path(&lost).is_some() {
        dialog
            .add_filter(messages::COMICS_FILTER, COMIC_EXTENSIONS)
            .blocking_pick_file()
    } else {
        dialog.blocking_pick_folder()
    };
    let Some(chosen) = chosen else {
        return Ok(None);
    };
    state.locate(id, &into_path(chosen)?).map(Some)
}

/// Acepta el archivo elegido aunque su contenido no sea el que se conocía.
#[tauri::command(async)]
pub fn use_located_comic(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.use_located(id)
}

/// Quita las fichas y su progreso. Los archivos no se tocan.
#[tauri::command(async)]
pub fn remove_comics(state: State<'_, AppState>, comics: Vec<i64>) -> Result<(), String> {
    with_library(&state, |library| library.remove(&comics))
}

#[tauri::command(async)]
pub fn edit_details(
    state: State<'_, AppState>,
    id: i64,
    details: ComicDetails,
) -> Result<(), String> {
    with_library(&state, |library| library.edit_details(id, &details.into()))
}

/// Descarta las correcciones y vuelve a detectar los datos.
#[tauri::command(async)]
pub fn detect_details(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state.detect_details(id)
}

#[tauri::command(async)]
pub fn set_favorite(
    state: State<'_, AppState>,
    comics: Vec<i64>,
    favorite: bool,
) -> Result<(), String> {
    with_library(&state, |library| library.set_favorite(&comics, favorite))
}

#[tauri::command(async)]
pub fn set_read(state: State<'_, AppState>, comics: Vec<i64>, read: bool) -> Result<(), String> {
    with_library(&state, |library| library.set_read(&comics, read))
}

#[tauri::command(async)]
pub fn set_direction(
    state: State<'_, AppState>,
    comics: Vec<i64>,
    right_to_left: Option<bool>,
) -> Result<(), String> {
    with_library(&state, |library| {
        library.set_direction(&comics, right_to_left)
    })
}

/// Datos que varios cómics pueden compartir; los ausentes no cambian.
#[derive(Deserialize)]
pub struct SharedDetails {
    series: Option<String>,
    author: Option<String>,
    publisher: Option<String>,
    genre: Option<String>,
}

#[tauri::command(async)]
pub fn edit_shared_details(
    state: State<'_, AppState>,
    comics: Vec<i64>,
    change: SharedDetails,
) -> Result<(), String> {
    let clean = |text: Option<String>| text.map(|text| text.trim().to_owned());
    let change = DetailsChange {
        series: clean(change.series),
        author: clean(change.author),
        publisher: clean(change.publisher),
        genre: clean(change.genre),
    };
    with_library(&state, |library| {
        library.edit_shared_details(&comics, &change)
    })
}

#[tauri::command(async)]
pub fn collections(state: State<'_, AppState>) -> Result<Vec<CollectionSummary>, String> {
    let collections = with_library(&state, Library::collections)?;
    Ok(collections
        .into_iter()
        .map(CollectionSummary::from)
        .collect())
}

/// Crea una colección, que puede empezar ya con cómics.
#[tauri::command(async)]
pub fn create_collection(
    state: State<'_, AppState>,
    name: String,
    comics: Vec<i64>,
) -> Result<i64, String> {
    with_library(&state, |library| library.create_collection(&name, &comics))
}

#[tauri::command(async)]
pub fn rename_collection(state: State<'_, AppState>, id: i64, name: String) -> Result<(), String> {
    with_library(&state, |library| library.rename_collection(id, &name))
}

#[tauri::command(async)]
pub fn delete_collection(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    with_library(&state, |library| library.delete_collection(id))
}

#[tauri::command(async)]
pub fn add_to_collection(
    state: State<'_, AppState>,
    id: i64,
    comics: Vec<i64>,
) -> Result<(), String> {
    with_library(&state, |library| library.add_to_collection(id, &comics))
}

#[tauri::command(async)]
pub fn remove_from_collection(
    state: State<'_, AppState>,
    id: i64,
    comics: Vec<i64>,
) -> Result<(), String> {
    with_library(&state, |library| {
        library.remove_from_collection(id, &comics)
    })
}

/// Ordena una colección a mano, o deja de mostrarla así si no llega ningún orden.
#[tauri::command(async)]
pub fn arrange_collection(
    state: State<'_, AppState>,
    id: i64,
    order: Option<Vec<i64>>,
) -> Result<(), String> {
    with_library(&state, |library| {
        library.arrange_collection(id, order.as_deref())
    })
}

/// Hace algo con la biblioteca y convierte sus errores en mensajes.
pub fn with_library<T>(
    state: &AppState,
    work: impl FnOnce(&Library) -> Result<T, LibraryError>,
) -> Result<T, String> {
    let library = state.library()?;
    work(&library).map_err(|error| error.to_string())
}

/// Pide archivos y los importa. Devuelve `None` si se cancela el diálogo.
#[tauri::command(async)]
pub fn import_files(
    app: AppHandle,
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<Option<ImportSummary>, String> {
    let permit = state.import.start_choosing().ok_or(IMPORT_RUNNING)?;
    let Some(files) = app
        .dialog()
        .file()
        .set_title(messages::IMPORT_COMICS)
        .add_filter(messages::COMICS_FILTER, COMIC_EXTENSIONS)
        .blocking_pick_files()
    else {
        return Ok(None);
    };
    let files = files
        .into_iter()
        .map(into_path)
        .collect::<Result<Vec<_>, _>>()?;
    if !permit.begin() {
        return Ok(None);
    }
    import::import_files(&state, &permit, &files, report_to(on_progress)).map(Some)
}

/// Pide una carpeta e importa sus cómics, incluidas las subcarpetas. `replaces` es la carpeta
/// de la biblioteca que ahora está en ese otro sitio.
#[tauri::command(async)]
pub fn import_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
    replaces: Option<i64>,
) -> Result<Option<ImportSummary>, String> {
    let permit = state.import.start_choosing().ok_or(IMPORT_RUNNING)?;
    let Some(folder) = app
        .dialog()
        .file()
        .set_title(messages::IMPORT_FOLDER)
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let folder = into_path(folder)?;
    if !permit.begin() {
        return Ok(None);
    }
    let progress = report_to(on_progress);
    match replaces {
        Some(old) => import::relocate_folder(&state, &permit, old, &folder, progress),
        None => import::import_folder(&state, &permit, &folder, progress),
    }
    .map(Some)
}

/// Importa los archivos y carpetas que se han soltado en la ventana.
#[tauri::command(async)]
pub fn import_dropped(
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<ImportSummary, String> {
    let permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    let dropped = state.take_dropped();
    import::import_dropped(&state, &permit, &dropped, report_to(on_progress))
}

/// Abre el archivo que se ha soltado en la ventana.
#[tauri::command(async)]
pub fn open_dropped(state: State<'_, AppState>) -> Result<Option<OpenedComic>, String> {
    let dropped = state.take_dropped();
    dropped.first().map(|path| open(&state, path)).transpose()
}

/// Busca novedades en las carpetas de la biblioteca y anota los archivos que faltan.
#[tauri::command(async)]
pub fn review_library(
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<ImportSummary, String> {
    let permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    import::review(&state, &permit, report_to(on_progress))
}

/// Carpeta de la biblioteca, tal como la ve la interfaz.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSummary {
    id: i64,
    path: String,
    /// Segundos desde 1970, o `null` si no se ha revisado en este equipo.
    checked_at: Option<i64>,
    presence: PresenceName,
}

/// [`Presence`] tal como la ve la interfaz.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PresenceName {
    Here,
    Gone,
    Offline,
}

impl From<Presence> for PresenceName {
    fn from(presence: Presence) -> Self {
        match presence {
            Presence::Here => Self::Here,
            Presence::Gone => Self::Gone,
            Presence::Offline => Self::Offline,
        }
    }
}

#[tauri::command(async)]
pub fn library_folders(state: State<'_, AppState>) -> Result<Vec<FolderSummary>, String> {
    let folders = with_library(&state, Library::folders)?;
    let mut places = Places::default();
    Ok(folders
        .into_iter()
        .map(|folder| FolderSummary {
            id: folder.id,
            presence: places.presence(&folder.path).into(),
            path: folder.path.to_string_lossy().into_owned(),
            checked_at: folder.checked_at,
        })
        .collect())
}

/// Deja de revisar una carpeta. Sus cómics siguen en la biblioteca.
#[tauri::command(async)]
pub fn forget_folder(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    with_library(&state, |library| library.forget_folder(id))
}

#[tauri::command]
pub fn cancel_import(state: State<'_, AppState>) {
    state.import.cancel();
}

#[tauri::command(async)]
pub fn save_progress(
    state: State<'_, AppState>,
    id: u64,
    page: usize,
    offset: f64,
    ended: bool,
) -> Result<(), String> {
    state.save_progress(
        id,
        Progress {
            page,
            offset,
            ended,
        },
    )
}

/// Palabra de una página y su sitio en ella, en partes de 0 a 1.
#[derive(Serialize)]
pub struct Word(String, f32, f32, f32, f32);

/// Texto de una página del cómic abierto. Vacío si solo tiene imágenes.
#[tauri::command(async)]
pub fn page_words(state: State<'_, AppState>, id: u64, page: usize) -> Result<Vec<Word>, String> {
    let Some(book) = state.book(id) else {
        return Ok(Vec::new());
    };
    let words = book.words(page).map_err(|error| error.to_string())?;
    Ok(words
        .iter()
        .map(|word| {
            Word(
                word.text.clone(),
                word.left,
                word.top,
                word.right,
                word.bottom,
            )
        })
        .collect())
}

#[tauri::command(async)]
pub fn save_mode(state: State<'_, AppState>, id: u64, mode: Mode) -> Result<(), String> {
    state.save_mode(id, mode.into())
}

/// Aplica el mismo modo a varios cómics de la biblioteca, como los de una serie.
#[tauri::command(async)]
pub fn save_mode_for(
    state: State<'_, AppState>,
    comics: Vec<i64>,
    mode: Mode,
) -> Result<(), String> {
    let mode = mode.into();
    with_library(&state, |library| library.set_reading_mode(&comics, mode))
}

#[tauri::command(async)]
pub fn save_bookmark(
    state: State<'_, AppState>,
    id: u64,
    page: usize,
    marked: bool,
) -> Result<(), String> {
    state.save_bookmark(id, page, marked)
}

/// Tamaño de todas las páginas, para emparejarlas bien en doble página.
#[tauri::command(async)]
pub fn page_sizes(state: State<'_, AppState>, id: u64) -> Vec<Option<PageSize>> {
    let Some(book) = state.book(id) else {
        return Vec::new();
    };
    book.page_sizes(|| state.book(id).is_some()).to_vec()
}

#[tauri::command(async)]
pub fn close_comic(state: State<'_, AppState>, id: u64) {
    state.close_book(id);
}

fn open(state: &AppState, path: &Path) -> Result<OpenedComic, String> {
    let book = state.open_book(path)?;
    let (mode, bookmarks) = state.reading_data(&book);
    Ok(OpenedComic {
        id: book.id,
        comic_id: book.comic_id.as_ref().ok().copied(),
        added: book.added,
        title: book.title.clone(),
        page_count: book.page_count,
        start_page: book.start_page,
        start_offset: book.start_offset,
        // Solo hace falta saberlo si nadie ha elegido cómo verlo.
        strip: mode.view.is_none() && book.looks_like_strip(),
        searchable: ComicFormat::from_path(path) == Some(ComicFormat::Pdf),
        mode: mode.into(),
        bookmarks,
    })
}

pub fn into_path(file: FilePath) -> Result<PathBuf, String> {
    file.into_path()
        .map_err(|error| messages::INVALID_PATH.with(error))
}

/// Avisa del avance como mucho 10 veces por segundo: cada aviso cuesta mucho
/// más que importar un cómic.
fn report_to(channel: Channel<ImportProgress>) -> impl Fn(ImportProgress) {
    let last_sent = Cell::new(None::<Instant>);
    move |progress| {
        let recent = last_sent
            .get()
            .is_some_and(|sent| sent.elapsed() < Duration::from_millis(100));
        if recent {
            return;
        }
        last_sent.set(Some(Instant::now()));
        // Si la ventana ya no escucha, la importación puede continuar.
        let _ = channel.send(progress);
    }
}
