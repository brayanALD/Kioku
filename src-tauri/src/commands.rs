//! Órdenes que la interfaz puede pedir al motor.
//!
//! La interfaz nunca envía rutas: abre cómics por su ficha, y los archivos
//! nuevos llegan siempre del diálogo del sistema o al arrancar.

use std::{
    cell::Cell,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use comic_library::{Comic, ReadingMode};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State, WebviewWindow, ipc::Channel};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::{
    import::{self, ImportProgress, ImportSummary},
    state::{AppState, PageSize, title},
};

const IMPORT_RUNNING: &str = "Ya hay una importación en curso.";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedComic {
    id: u64,
    title: String,
    page_count: usize,
    start_page: usize,
    mode: Mode,
    bookmarks: Vec<usize>,
}

/// Modo de lectura tal como lo ve la interfaz.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mode {
    right_to_left: bool,
    double_page: bool,
    first_alone: bool,
}

impl From<ReadingMode> for Mode {
    fn from(mode: ReadingMode) -> Self {
        Self {
            right_to_left: mode.right_to_left,
            double_page: mode.double_page,
            first_alone: mode.first_alone,
        }
    }
}

impl From<Mode> for ReadingMode {
    fn from(mode: Mode) -> Self {
        Self {
            right_to_left: mode.right_to_left,
            double_page: mode.double_page,
            first_alone: mode.first_alone,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComicSummary {
    id: i64,
    title: String,
    /// Solo para mostrarla; la interfaz no puede abrir rutas.
    path: String,
    page: usize,
    page_count: usize,
    read_order: Option<i64>,
}

impl From<Comic> for ComicSummary {
    fn from(comic: Comic) -> Self {
        Self {
            id: comic.id,
            title: title(&comic.path),
            path: comic.path.to_string_lossy().into_owned(),
            page: comic.page,
            page_count: comic.page_count,
            read_order: comic.read_order,
        }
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
    let comics = state
        .library()?
        .comics()
        .map_err(|error| error.to_string())?;
    Ok(comics.into_iter().map(ComicSummary::from).collect())
}

#[tauri::command(async)]
pub fn open_comic(state: State<'_, AppState>, id: i64) -> Result<OpenedComic, String> {
    let path = state.comic(id)?.path;
    open(&state, &path)
}

/// Quita la ficha y el progreso. El archivo del cómic no se toca.
#[tauri::command(async)]
pub fn remove_comic(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    state
        .library()?
        .remove(id)
        .map_err(|error| error.to_string())
}

/// Pide archivos y los importa. Devuelve `None` si se cancela el diálogo.
#[tauri::command(async)]
pub fn import_files(
    app: AppHandle,
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<Option<ImportSummary>, String> {
    let permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    let Some(files) = app
        .dialog()
        .file()
        .set_title("Importar cómics")
        .add_filter("Cómics", &["cbz", "zip", "pdf"])
        .blocking_pick_files()
    else {
        return Ok(None);
    };
    let files = files
        .into_iter()
        .map(into_path)
        .collect::<Result<Vec<_>, _>>()?;
    import::import_files(&state, &permit, &files, report_to(on_progress)).map(Some)
}

/// Pide una carpeta e importa sus cómics, incluidas las subcarpetas.
#[tauri::command(async)]
pub fn import_folder(
    app: AppHandle,
    state: State<'_, AppState>,
    on_progress: Channel<ImportProgress>,
) -> Result<Option<ImportSummary>, String> {
    let permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    let Some(folder) = app
        .dialog()
        .file()
        .set_title("Importar una carpeta")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let folder = into_path(folder)?;
    import::import_folder(&state, &permit, &folder, report_to(on_progress)).map(Some)
}

#[tauri::command]
pub fn cancel_import(state: State<'_, AppState>) {
    state.import.cancel();
}

#[tauri::command(async)]
pub fn save_progress(state: State<'_, AppState>, id: u64, page: usize) -> Result<(), String> {
    state.save_progress(id, page)
}

#[tauri::command(async)]
pub fn save_mode(state: State<'_, AppState>, id: u64, mode: Mode) -> Result<(), String> {
    state.save_mode(id, mode.into())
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
    // El archivo se libera entre página y página: así no retrasa a la que se lee.
    (0..book.page_count)
        .take_while(|_| state.book(id).is_some())
        .map(|index| book.page_size(index))
        .collect()
}

#[tauri::command(async)]
pub fn set_fullscreen(window: WebviewWindow, fullscreen: bool) -> Result<(), String> {
    window
        .set_fullscreen(fullscreen)
        .map_err(|error| format!("No se pudo cambiar a pantalla completa: {error}"))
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
        title: title(&book.path),
        page_count: book.page_count,
        start_page: book.start_page,
        mode: mode.into(),
        bookmarks,
    })
}

fn into_path(file: FilePath) -> Result<PathBuf, String> {
    file.into_path()
        .map_err(|error| format!("La ruta no es válida: {error}"))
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
