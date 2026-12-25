//! Copia de seguridad: elegir el archivo, enseñar qué cambiaría y recuperarla.

use std::{
    collections::BTreeMap,
    ffi::OsString,
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
};

use comic_core::io_reason;
use comic_library::{Backup, LibraryError, RestoreMode, Restored};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::{
    commands::{IMPORT_RUNNING, into_path, with_library},
    state::{AppState, lock},
};

const EXTENSION: &str = "kioku";
/// Una biblioteca de 50.000 cómics ocupa la mitad.
const MAX_BYTES: u64 = 64 * 1024 * 1024;
/// La biblioteca tal como estaba antes de la última recuperación.
pub const BEFORE_RESTORE: &str = "kioku.antes-de-recuperar.db";

#[derive(Debug, Serialize)]
pub struct SavedBackup {
    name: String,
    comics: usize,
    bytes: usize,
}

/// Lo que cambiaría o ha cambiado al recuperar una copia.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Changes {
    total: usize,
    updated: usize,
    added: usize,
    absent: usize,
    collections: usize,
    dropped: usize,
    layouts: usize,
    networks: Vec<String>,
}

impl From<Restored> for Changes {
    fn from(restored: Restored) -> Self {
        Self {
            total: restored.total,
            updated: restored.updated,
            added: restored.added,
            absent: restored.absent,
            collections: restored.collections,
            dropped: restored.dropped,
            layouts: restored.layouts,
            networks: restored.networks,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct BackupPreview {
    name: String,
    /// Segundos desde 1970.
    created: i64,
    /// Lleva también los ajustes de Kioku.
    preferences: bool,
    merge: Changes,
    replace: Changes,
}

#[derive(Debug, Serialize)]
pub struct RestoredBackup {
    changes: Changes,
    preferences: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Merge,
    Replace,
}

/// Pide dónde guardar la copia y la escribe. Devuelve `None` si se cancela el diálogo.
/// `day` solo sirve para proponer un nombre.
#[tauri::command(async)]
pub fn export_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    preferences: BTreeMap<String, String>,
    day: String,
) -> Result<Option<SavedBackup>, String> {
    let day: String = day
        .chars()
        .filter(|letter| letter.is_ascii_digit() || *letter == '-')
        .collect();
    let Some(file) = app
        .dialog()
        .file()
        .set_title("Guardar una copia de seguridad")
        .add_filter("Copia de Kioku", &[EXTENSION])
        .set_file_name(format!("Kioku {day}.{EXTENSION}"))
        .blocking_save_file()
    else {
        return Ok(None);
    };
    save(&state, &into_path(file)?, preferences).map(Some)
}

/// Pide una copia y dice qué cambiaría al recuperarla, sin cambiar nada.
#[tauri::command(async)]
pub fn choose_backup(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<BackupPreview>, String> {
    let Some(file) = app
        .dialog()
        .file()
        .set_title("Elegir una copia de seguridad")
        .add_filter("Copia de Kioku", &[EXTENSION])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    read(&state, &into_path(file)?).map(Some)
}

/// Recupera la copia elegida. Antes guarda la biblioteca como estaba.
#[tauri::command(async)]
pub fn restore_backup(state: State<'_, AppState>, mode: Mode) -> Result<RestoredBackup, String> {
    restore(&state, mode)
}

/// Vuelve a como estaba la biblioteca antes de la última recuperación.
#[tauri::command(async)]
pub fn undo_restore(state: State<'_, AppState>) -> Result<(), String> {
    undo(&state)
}

fn save(
    state: &AppState,
    file: &Path,
    preferences: BTreeMap<String, String>,
) -> Result<SavedBackup, String> {
    let backup = with_library(state, |library| library.backup(preferences))?;
    let bytes = backup.to_bytes();
    let file = with_extension(file)?;
    write_whole(&file, &bytes)
        .map_err(|error| format!("No se pudo guardar la copia: {}.", io_reason(&error)))?;
    Ok(SavedBackup {
        name: name_of(&file),
        comics: backup.comic_count(),
        bytes: bytes.len(),
    })
}

fn read(state: &AppState, file: &Path) -> Result<BackupPreview, String> {
    let bytes = read_limited(file)?;
    let backup = Backup::parse(&bytes).map_err(|error| error.to_string())?;
    let rehearse = |mode| {
        with_library(state, |library| library.restore(&backup, mode, true)).map(Changes::from)
    };
    let preview = BackupPreview {
        name: name_of(file),
        created: backup.created,
        preferences: !backup.preferences.is_empty(),
        merge: rehearse(RestoreMode::Merge)?,
        replace: rehearse(RestoreMode::Replace)?,
    };
    *lock(&state.backup) = Some(backup);
    Ok(preview)
}

fn restore(state: &AppState, mode: Mode) -> Result<RestoredBackup, String> {
    let _permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    let Some(backup) = lock(&state.backup).take() else {
        return Err("Vuelve a elegir la copia.".into());
    };
    let mode = match mode {
        Mode::Merge => RestoreMode::Merge,
        Mode::Replace => RestoreMode::Replace,
    };
    let changes = with_library(state, |library| {
        // Sin poder volver atrás, no se toca nada.
        library.save_copy(&state.data_dir.join(BEFORE_RESTORE))?;
        library.restore(&backup, mode, false)
    })?;
    Ok(RestoredBackup {
        changes: changes.into(),
        preferences: backup.preferences,
    })
}

fn undo(state: &AppState) -> Result<(), String> {
    let _permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    let file = state.data_dir.join(BEFORE_RESTORE);
    if !file.is_file() {
        return Err("Ya no está la biblioteca anterior.".into());
    }
    state
        .library()?
        .return_to(&file)
        .map_err(|error: LibraryError| error.to_string())
}

/// El archivo termina siempre en `.kioku`: así no puede ocupar el sitio de un cómic.
fn with_extension(file: &Path) -> Result<PathBuf, String> {
    let right = file
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case(EXTENSION));
    if right {
        return Ok(file.to_path_buf());
    }
    let mut name = OsString::from(file);
    name.push(format!(".{EXTENSION}"));
    let file = PathBuf::from(name);
    // El diálogo preguntó por otro nombre: este no se ha dado permiso para sustituirlo.
    if file.exists() {
        return Err(format!("Ya hay un archivo llamado {}.", name_of(&file)));
    }
    Ok(file)
}

/// Escribe con otro nombre y renombra: una copia a medias no sirve y podría sustituir a una buena.
fn write_whole(file: &Path, bytes: &[u8]) -> io::Result<()> {
    let partial = file.with_extension("kioku.part");
    fs::write(&partial, bytes)
        .and_then(|()| fs::rename(&partial, file))
        .inspect_err(|_| {
            let _ = fs::remove_file(&partial);
        })
}

fn read_limited(file: &Path) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    fs::File::open(file)
        .and_then(|file| file.take(MAX_BYTES + 1).read_to_end(&mut bytes))
        .map_err(|error| format!("No se pudo leer la copia: {}.", io_reason(&error)))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("Ese archivo es demasiado grande para ser una copia de Kioku.".into());
    }
    Ok(bytes)
}

fn name_of(file: &Path) -> String {
    file.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{at, cbz, state};
    use tempfile::TempDir;

    #[test]
    fn a_copy_is_saved_previewed_restored_and_undone() {
        let dir = TempDir::new().unwrap();
        let state = state(&dir);
        let comic = dir.path().join("a.cbz");
        fs::write(&comic, cbz(&["1.png", "2.png", "3.png"])).unwrap();
        let book = state.open_book(&comic).unwrap();
        state.save_progress(book.id, at(2)).unwrap();
        let id = book.comic_id.clone().unwrap();

        let preferences = BTreeMap::from([("kioku.view".to_owned(), "shelf".to_owned())]);
        let saved = save(&state, &dir.path().join("mía"), preferences.clone()).unwrap();
        assert_eq!((saved.name.as_str(), saved.comics), ("mía.kioku", 1));
        let file = dir.path().join("mía.kioku");
        assert!(save(&state, &dir.path().join("mía"), preferences.clone()).is_err());
        assert!(save(&state, &file, preferences.clone()).is_ok());
        assert!(!dir.path().join("mía.kioku.part").exists());

        with_library(&state, |library| library.set_read(&[id], false)).unwrap();
        let preview = read(&state, &file).unwrap();
        assert!(preview.preferences);
        assert_eq!((preview.merge.updated, preview.merge.added), (1, 0));
        let page = || state.comic(id).unwrap().page;
        assert_eq!(page(), 0, "elegirla no cambia nada");

        let restored = restore(&state, Mode::Merge).unwrap();
        assert_eq!(restored.preferences, preferences);
        assert_eq!(page(), 2);
        assert!(
            restore(&state, Mode::Merge).is_err(),
            "hay que elegirla otra vez"
        );
        undo(&state).unwrap();
        assert_eq!(page(), 0);
    }

    #[test]
    fn a_comic_can_never_be_overwritten_and_other_files_are_rejected() {
        let dir = TempDir::new().unwrap();
        let state = state(&dir);
        let comic = dir.path().join("a.cbz");
        let content = cbz(&["1.png"]);
        fs::write(&comic, &content).unwrap();
        let saved = save(&state, &comic, BTreeMap::new()).unwrap();
        assert_eq!(saved.name, "a.cbz.kioku");
        assert_eq!(fs::read(&comic).unwrap(), content);
        assert_eq!(
            read(&state, &comic).unwrap_err(),
            "Ese archivo no es una copia de Kioku."
        );
        assert!(read(&state, &dir.path().join("no.kioku")).is_err());
        assert!(undo(&state).is_err());
    }
}
