//! Órdenes que la interfaz puede pedir al motor.
//!
//! La interfaz nunca envía rutas: solo puede abrir lo que se eligió en el
//! diálogo, lo recibido al arrancar o el último cómic leído.

use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::state::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedComic {
    id: u64,
    title: String,
    page_count: usize,
    start_page: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LastRead {
    title: String,
    page: usize,
    page_count: usize,
}

#[tauri::command(async)]
pub fn startup_comic(state: State<'_, AppState>) -> Result<Option<OpenedComic>, String> {
    state
        .take_startup_file()
        .map(|path| open(&state, &path))
        .transpose()
}

/// Muestra el diálogo del sistema. Devuelve `None` si se cancela.
#[tauri::command(async)]
pub fn pick_comic(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<OpenedComic>, String> {
    let Some(file) = app
        .dialog()
        .file()
        .set_title("Abrir cómic")
        .add_filter("Cómics CBZ", &["cbz", "zip"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file
        .into_path()
        .map_err(|error| format!("La ruta no es válida: {error}"))?;
    open(&state, &path).map(Some)
}

#[tauri::command(async)]
pub fn last_read(state: State<'_, AppState>) -> Result<Option<LastRead>, String> {
    let last = state
        .library()?
        .last_read()
        .map_err(|error| error.to_string())?;
    Ok(last.map(|progress| LastRead {
        title: title(&progress.path),
        page: progress.page,
        page_count: progress.page_count,
    }))
}

#[tauri::command(async)]
pub fn continue_reading(state: State<'_, AppState>) -> Result<OpenedComic, String> {
    let last = state
        .library()?
        .last_read()
        .map_err(|error| error.to_string())?
        .ok_or("Todavía no hay ninguna lectura guardada.")?;
    open(&state, &last.path)
}

#[tauri::command(async)]
pub fn save_progress(state: State<'_, AppState>, id: u64, page: usize) -> Result<(), String> {
    state.save_progress(id, page)
}

#[tauri::command(async)]
pub fn close_comic(state: State<'_, AppState>, id: u64) {
    state.close_book(id);
}

fn open(state: &AppState, path: &Path) -> Result<OpenedComic, String> {
    let book = state.open_book(path)?;
    // Sin datos guardados se empieza por el principio. Si la base de datos falla,
    // la interfaz lo sabrá al guardar la primera página.
    let start_page = state
        .library()
        .ok()
        .and_then(|library| library.progress(&book.path).ok().flatten())
        .map_or(0, |progress| progress.page.min(book.page_count - 1));
    Ok(OpenedComic {
        id: book.id,
        title: title(&book.path),
        page_count: book.page_count,
        start_page,
    })
}

fn title(path: &Path) -> String {
    path.file_stem()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}
