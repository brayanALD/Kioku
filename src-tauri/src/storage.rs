//! Espacio que ocupa Kioku, y cómo recuperar el que no hace falta.

use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
};

use comic_core::{
    io_reason,
    messages::{self, IMPORT_RUNNING},
};
use comic_library::{Comic, Library, Places, Presence};
use serde::Serialize;
use tauri::State;

use crate::{backup::BEFORE_RESTORE, commands::with_library, state::AppState};

/// Carpeta donde la ventana guarda sus cosas, incluidos los ajustes.
const BROWSER_DIR: &str = "EBWebView";

/// Tamaños en bytes.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Storage {
    /// Fichas, progreso y colecciones.
    library: u64,
    /// La biblioteca antes de cada actualización y de la última recuperación.
    copies: u64,
    covers: u64,
    /// Portadas de cómics que ya no están en la biblioteca.
    unused_covers: u64,
    browser: u64,
    /// Lo que pesan los cómics. Kioku no los guarda: están en sus carpetas.
    comics: u64,
    /// Cómics que no se han podido medir porque no están.
    unmeasured: usize,
}

#[tauri::command(async)]
pub fn storage(state: State<'_, AppState>) -> Result<Storage, String> {
    measure(&state)
}

/// Borra portadas: todas, o solo las que ya no son de nadie. Se vuelven a crear al verse.
#[tauri::command(async)]
pub fn clear_covers(state: State<'_, AppState>, unused_only: bool) -> Result<(), String> {
    remove_covers(&state, unused_only)
}

/// Borra las copias que Kioku hizo de la biblioteca. La actual no se toca.
#[tauri::command(async)]
pub fn clear_copies(state: State<'_, AppState>) -> Result<(), String> {
    let _permit = state.import.start().ok_or(IMPORT_RUNNING)?;
    for (file, _) in files_in(&state.data_dir).filter(|(file, _)| is_copy(file)) {
        remove(&file)?;
    }
    Ok(())
}

fn measure(state: &AppState) -> Result<Storage, String> {
    let comics = with_library(state, Library::comics)?;
    let mut storage = Storage::default();
    for (file, size) in files_in(&state.data_dir) {
        if is_copy(&file) {
            storage.copies += size;
        } else if name_of(&file).starts_with("kioku.db") {
            storage.library += size;
        }
    }
    let prints = prints_of(&comics);
    for (file, size) in files_in(&state.covers_dir) {
        storage.covers += size;
        if !cover_owner(&file).is_some_and(|print| prints.contains(print)) {
            storage.unused_covers += size;
        }
    }
    storage.browser = folder_size(&state.cache_dir.join(BROWSER_DIR));

    let mut places = Places::default();
    for comic in &comics {
        // Preguntar por el tamaño a una unidad apagada podría tardar mucho.
        if places.presence(&comic.path) != Presence::Here {
            storage.unmeasured += 1;
        } else if comic.path.is_dir() {
            storage.comics += files_in(&comic.path).map(|(_, size)| size).sum::<u64>();
        } else {
            storage.comics += fs::metadata(&comic.path).map_or(0, |data| data.len());
        }
    }
    Ok(storage)
}

fn remove_covers(state: &AppState, unused_only: bool) -> Result<(), String> {
    let comics = with_library(state, Library::comics)?;
    let prints = prints_of(&comics);
    for (file, _) in files_in(&state.covers_dir) {
        let owner = cover_owner(&file);
        let in_use = owner.is_some_and(|print| prints.contains(print));
        // Lo que no tiene nombre de portada no lo ha creado Kioku.
        let is_ours = owner.is_some() || file.extension().is_some_and(|name| name == "part");
        if is_ours && !(unused_only && in_use) {
            remove(&file)?;
        }
    }
    Ok(())
}

fn prints_of(comics: &[Comic]) -> HashSet<&str> {
    comics
        .iter()
        .filter_map(|comic| comic.fingerprint.as_deref())
        .collect()
}

/// Huella del cómic al que pertenece una portada, si el archivo lo es.
fn cover_owner(file: &Path) -> Option<&str> {
    let name = file.file_name()?.to_str()?.strip_suffix(".jpg")?;
    // Detrás de la huella va qué portada es: grande, o de una página ancha.
    let print = name.split_once('-').map_or(name, |(print, _)| print);
    let is_print = print.len() == 64 && print.bytes().all(|letter| letter.is_ascii_hexdigit());
    is_print.then_some(print)
}

/// `kioku.v7.db`, de una versión anterior, o la de antes de recuperar una copia.
fn is_copy(file: &Path) -> bool {
    let name = name_of(file);
    let version = name
        .strip_prefix("kioku.v")
        .and_then(|rest| rest.strip_suffix(".db"));
    name == BEFORE_RESTORE
        || version.is_some_and(|number| {
            !number.is_empty() && number.bytes().all(|digit| digit.is_ascii_digit())
        })
}

fn name_of(file: &Path) -> &str {
    file.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default()
}

/// Archivos de una carpeta y su tamaño. Una que no se puede leer está vacía a estos efectos.
fn files_in(folder: &Path) -> impl Iterator<Item = (PathBuf, u64)> {
    fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let data = entry.metadata().ok()?;
            data.is_file().then(|| (entry.path(), data.len()))
        })
}

fn folder_size(folder: &Path) -> u64 {
    let mut total = 0;
    let mut pending = vec![folder.to_path_buf()];
    while let Some(folder) = pending.pop() {
        for entry in fs::read_dir(folder).into_iter().flatten().flatten() {
            // No sigue enlaces: `metadata` de una entrada describe el propio enlace.
            match entry.metadata() {
                Ok(data) if data.is_dir() => pending.push(entry.path()),
                Ok(data) => total += data.len(),
                Err(_) => {}
            }
        }
    }
    total
}

fn remove(file: &Path) -> Result<(), String> {
    match fs::remove_file(file) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => {
            Err(messages::NOT_DELETED.with(io_reason(&error)))
        }
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        covers::cover,
        test_support::{cbz, state},
    };
    use tempfile::TempDir;

    #[test]
    fn measures_and_clears_only_what_kioku_can_create_again() {
        let dir = TempDir::new().unwrap();
        let state = state(&dir);
        let mut ids = Vec::new();
        for (name, pages) in [("a.cbz", 1), ("b.cbz", 2)] {
            let path = dir.path().join(name);
            fs::write(&path, cbz(&["1.png", "2.png"][..pages])).unwrap();
            ids.push(state.open_book(&path).unwrap().comic_id.clone().unwrap());
        }
        for id in &ids {
            cover(&state, *id, false).unwrap();
        }
        let foreign = state.covers_dir.join("foto.jpg");
        fs::write(&foreign, "mía").unwrap();
        fs::write(state.data_dir.join("kioku.v3.db"), "vieja").unwrap();
        fs::write(state.data_dir.join("kioku.vieja.db"), "ajena").unwrap();
        fs::write(state.data_dir.join(BEFORE_RESTORE), "antes").unwrap();

        let all = measure(&state).unwrap();
        assert!(all.library > 0 && all.comics > 0);
        assert_eq!((all.copies, all.unmeasured), (10, 0));

        with_library(&state, |library| library.remove(&[ids[0]])).unwrap();
        fs::remove_file(dir.path().join("b.cbz")).unwrap();
        let later = measure(&state).unwrap();
        assert_eq!((later.comics, later.unmeasured), (0, 1));
        assert!(later.unused_covers > 0 && later.unused_covers < later.covers);

        remove_covers(&state, true).unwrap();
        // Queda la de `b`, que aún se ve aunque su archivo falte.
        assert!(cover(&state, ids[1], false).is_ok());
        remove_covers(&state, false).unwrap();
        assert!(cover(&state, ids[1], false).is_err());
        assert!(foreign.exists());
    }

    #[test]
    fn recognizes_its_own_files() {
        let print = "a".repeat(64);
        let owner = |name: String| cover_owner(Path::new(&name)).map(str::to_owned);
        assert_eq!(owner(format!("{print}.jpg")), Some(print.clone()));
        assert_eq!(owner(format!("{print}-grande.jpg")), Some(print.clone()));
        assert_eq!(owner(format!("{print}-grande-derecha.jpg")), Some(print));
        assert_eq!(owner("portada.jpg".into()), None);
        assert!(is_copy(Path::new("C:/x/kioku.v10.db")));
        assert!(!is_copy(Path::new("C:/x/kioku.db")));
        assert!(!is_copy(Path::new("C:/x/kioku.v.db")));
    }
}
