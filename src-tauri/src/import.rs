//! Importación de cómics a la biblioteca. Nunca copia ni modifica los archivos.

use std::{
    collections::{BTreeMap, HashSet},
    fs, io,
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc::sync_channel,
    },
    thread,
};

use comic_core::{io_reason, messages};
use comic_formats::ComicError;
use comic_library::{
    AddOutcome, Library, LibraryError, Places, Presence, ScanResult, path_key, place_of,
    scan_folder,
};
use serde::Serialize;

use crate::state::{AppState, ImportPermit, NewComic, absolute, lock, open_source};

const MAX_READERS: usize = 4;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ImportProgress {
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub added: usize,
    pub known: usize,
    pub moved: usize,
    pub cancelled: bool,
    pub failed: Vec<ImportFailure>,
    /// Solo al revisar la biblioteca.
    pub review: Option<Review>,
}

/// Lo que se ha visto al revisar la biblioteca.
#[derive(Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    /// Cómics que no están en su sitio, con su unidad conectada.
    pub lost: usize,
    /// De ellos, los que en la revisión anterior sí estaban.
    pub newly_lost: usize,
    /// Unidades y carpetas de red que no responden, y cuántos cómics hay en ellas, sin contar
    /// los que ya faltaban.
    pub offline: Vec<OfflinePlace>,
    /// Carpetas que se revisaban y ya no existen.
    pub gone_folders: Vec<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct OfflinePlace {
    pub place: String,
    pub comics: usize,
}

#[derive(Debug, Serialize)]
pub struct ImportFailure {
    pub name: String,
    pub reason: String,
}

pub fn import_folder(
    state: &AppState,
    permit: &ImportPermit,
    folder: &Path,
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    import_except(state, permit, folder, &HashSet::new(), progress)
}

/// Importa una carpeta de la biblioteca que ahora está en otro sitio. Lo que se quitó de ella
/// no vuelve.
pub fn relocate_folder(
    state: &AppState,
    permit: &ImportPermit,
    old: i64,
    folder: &Path,
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    let folder = absolute(folder)?;
    let removed = {
        let library = state.library()?;
        library
            .folder_moved(old, &folder)
            .and_then(|()| library.removed_files())
            .map_err(|error| error.to_string())?
    };
    let removed = removed.iter().map(|path| path_key(path)).collect();
    import_except(state, permit, &folder, &removed, progress)
}

/// `skipped` son rutas en la forma de [`path_key`].
fn import_except(
    state: &AppState,
    permit: &ImportPermit,
    folder: &Path,
    skipped: &HashSet<PathBuf>,
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    let folder = absolute(folder)?;
    let ScanResult {
        mut comics,
        unreadable,
    } = scan_folder(
        &folder,
        comic_formats::is_supported,
        comic_formats::is_comic_folder,
        || permit.is_cancelled(),
    );
    comics.retain(|path| !skipped.contains(&path_key(path)));
    let mut summary = import(state, permit, &comics, true, progress)?;
    summary
        .failed
        .extend(unreadable.into_iter().map(unreadable_folder));
    // También si se detuvo: una revisión añadirá lo que falte.
    let library = state.library()?;
    library
        .remember_folder(&folder)
        .and_then(|()| forget_emptied_folders(&library))
        .map_err(|error| error.to_string())?;
    Ok(summary)
}

/// Una carpeta que ya no existe y de la que no queda ningún cómic se ha mudado entera: no hay
/// nada más que buscar en ella.
fn forget_emptied_folders(library: &Library) -> Result<(), LibraryError> {
    let comics = library.comics()?;
    let mut places = Places::default();
    for folder in library.folders()? {
        if places.presence(&folder.path) == Presence::Gone
            && !comics
                .iter()
                .any(|comic| comic.path.starts_with(&folder.path))
        {
            library.forget_folder(folder.id)?;
        }
    }
    Ok(())
}

/// Busca cómics nuevos en las carpetas de la biblioteca y mira si falta alguno de los que ya
/// hay. No quita nada: solo lo anota.
pub fn review(
    state: &AppState,
    permit: &ImportPermit,
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    let (folders, comics, removed) = {
        let library = state.library()?;
        let read = || {
            Ok((
                library.folders()?,
                library.comics()?,
                library.removed_files()?,
            ))
        };
        read().map_err(|error: LibraryError| error.to_string())?
    };
    let known: HashSet<PathBuf> = comics
        .iter()
        .map(|comic| comic.path.as_path())
        .chain(removed.iter().map(PathBuf::as_path))
        .map(path_key)
        .collect();

    let mut places = Places::default();
    let mut review = Review::default();
    let mut unreadable = Vec::new();
    let mut checked = Vec::new();
    let mut new = Vec::new();
    for folder in &folders {
        match places.presence(&folder.path) {
            Presence::Here => {
                let mut found = scan_folder(
                    &folder.path,
                    comic_formats::is_supported,
                    comic_formats::is_comic_folder,
                    || permit.is_cancelled(),
                );
                found.comics.retain(|path| !known.contains(&path_key(path)));
                new.append(&mut found.comics);
                unreadable.append(&mut found.unreadable);
                checked.push(folder);
            }
            Presence::Gone => review
                .gone_folders
                .push(folder.path.to_string_lossy().into_owned()),
            // Se cuenta con sus cómics, más abajo.
            Presence::Offline => {}
        }
    }
    let mut summary = import(state, permit, &new, true, progress)?;
    summary
        .failed
        .extend(unreadable.into_iter().map(unreadable_folder));
    if !summary.cancelled {
        let library = state.library()?;
        for folder in checked {
            library
                .remember_folder(&folder.path)
                .map_err(|error| error.to_string())?;
        }
    }
    look_for_lost(state, &mut places, &mut review)?;
    summary.review = Some(review);
    Ok(summary)
}

/// Mira si cada cómic sigue en su sitio. Los de una unidad que no responde se quedan como
/// estaban: no se sabe nada de ellos.
fn look_for_lost(state: &AppState, places: &mut Places, review: &mut Review) -> Result<(), String> {
    let comics = state
        .library()?
        .comics()
        .map_err(|error| error.to_string())?;
    let mut offline: BTreeMap<PathBuf, usize> = BTreeMap::new();
    let mut changes = Vec::new();
    for comic in &comics {
        let lost = match places.presence(&comic.path) {
            Presence::Here => false,
            Presence::Gone => true,
            Presence::Offline => {
                if !comic.lost {
                    *offline.entry(place_of(&comic.path)).or_default() += 1;
                }
                comic.lost
            }
        };
        if lost != comic.lost {
            changes.push((comic.id, lost));
            review.newly_lost += usize::from(lost);
        }
        review.lost += usize::from(lost);
    }
    review.offline = offline
        .into_iter()
        .map(|(place, comics)| OfflinePlace {
            place: place.to_string_lossy().trim_end_matches('\\').to_owned(),
            comics,
        })
        .collect();
    state
        .library()?
        .set_lost(&changes)
        .map_err(|error| error.to_string())
}

fn unreadable_folder((path, error): (PathBuf, io::Error)) -> ImportFailure {
    ImportFailure {
        name: display_name(&path),
        reason: messages::FOLDER_UNREADABLE.with(io_reason(&error)),
    }
}

pub fn import_files(
    state: &AppState,
    permit: &ImportPermit,
    files: &[PathBuf],
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    import(state, permit, files, false, progress)
}

/// Importa lo que se ha soltado en la ventana: cómics sueltos, carpetas en las que buscarlos o
/// las dos cosas a la vez.
pub fn import_dropped(
    state: &AppState,
    permit: &ImportPermit,
    dropped: &[PathBuf],
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    let (folders, comics): (Vec<PathBuf>, Vec<PathBuf>) = dropped
        .iter()
        .cloned()
        .partition(|path| path.is_dir() && !is_one_comic(path));
    let mut summary = import_files(state, permit, &comics, &progress)?;
    for folder in &folders {
        if permit.is_cancelled() {
            break;
        }
        let ImportSummary {
            added,
            known,
            moved,
            failed,
            ..
        } = import_folder(state, permit, folder, &progress)?;
        summary.added += added;
        summary.known += known;
        summary.moved += moved;
        summary.failed.extend(failed);
    }
    summary.cancelled = permit.is_cancelled();
    Ok(summary)
}

/// La carpeta es un cómic en sí misma, y no un sitio donde buscarlos: recordarla para revisarla
/// no tendría sentido.
fn is_one_comic(folder: &Path) -> bool {
    let Ok(entries) = fs::read_dir(folder) else {
        return false;
    };
    let mut files = Vec::new();
    for entry in entries.flatten() {
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            return false;
        }
        files.push(entry.path());
    }
    comic_formats::is_comic_folder(&files)
}

/// `from_scan` indica que nadie eligió los archivos uno a uno: un ZIP sin
/// imágenes es entonces un archivo ajeno, no un error que haya que mostrar.
fn import(
    state: &AppState,
    permit: &ImportPermit,
    files: &[PathBuf],
    from_scan: bool,
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    // Sin biblioteca fallarían todos: mejor un único aviso.
    drop(state.library()?);

    let mut summary = ImportSummary::default();
    let total = files.len();
    let mut done = 0;
    read_in_parallel(permit, files, |path, comic| {
        progress(ImportProgress { done, total });
        done += 1;
        let result = match comic {
            Ok(comic) => state.register(&comic),
            Err(Unreadable::NoPages) if from_scan => return,
            Err(error) => Err(error.to_string()),
        };
        match result {
            Ok((_, AddOutcome::Added)) => summary.added += 1,
            Ok((_, AddOutcome::AlreadyKnown)) => summary.known += 1,
            Ok((_, AddOutcome::Moved)) => summary.moved += 1,
            Err(reason) => summary.failed.push(ImportFailure {
                name: display_name(path),
                reason,
            }),
        }
    });
    summary.cancelled = permit.is_cancelled();
    Ok(summary)
}

#[derive(Debug, thiserror::Error)]
enum Unreadable {
    #[error("{}", ComicError::NoPages)]
    NoPages,
    #[error("{0}")]
    Other(String),
}

/// Lee varios cómics a la vez y los entrega en el orden de `files`.
///
/// Casi todo el tiempo se va en esperar al disco y al antivirus, así que leer
/// varios a la vez acorta mucho la espera.
fn read_in_parallel(
    permit: &ImportPermit,
    files: &[PathBuf],
    mut deliver: impl FnMut(&Path, Result<NewComic, Unreadable>),
) {
    let threads = thread::available_parallelism().map_or(1, |count| count.get().min(MAX_READERS));
    let next = AtomicUsize::new(0);
    // Un PDF abierto está entero en memoria: de uno en uno.
    let pdf_turn = Mutex::new(());
    let (sender, receiver) = sync_channel(threads);

    thread::scope(|scope| {
        for _ in 0..threads {
            let sender = sender.clone();
            scope.spawn(|| {
                let sender = sender;
                while !permit.is_cancelled() {
                    let index = next.fetch_add(1, Ordering::Relaxed);
                    let Some(path) = files.get(index) else { break };
                    if sender.send((index, read_comic(path, &pdf_turn))).is_err() {
                        break;
                    }
                }
            });
        }
        // Solo quedan los envíos de los hilos: al acabar ellos, acaba el bucle.
        drop(sender);

        let mut early = BTreeMap::new();
        let mut expected = 0;
        for (index, comic) in receiver {
            early.insert(index, comic);
            while let Some(comic) = early.remove(&expected) {
                if permit.is_cancelled() {
                    break;
                }
                if let Some(path) = files.get(expected) {
                    deliver(path, comic);
                }
                expected += 1;
            }
        }
    });
}

fn read_comic(path: &Path, pdf_turn: &Mutex<()>) -> Result<NewComic, Unreadable> {
    let is_pdf = path
        .extension()
        .is_some_and(|name| name.eq_ignore_ascii_case("pdf"));
    let _turn = is_pdf.then(|| lock(pdf_turn));
    let mut source = open_source(path).map_err(|error| match error {
        ComicError::NoPages => Unreadable::NoPages,
        error => Unreadable::Other(error.to_string()),
    })?;
    absolute(path)
        .and_then(|path| NewComic::read(&path, &mut *source))
        .map_err(Unreadable::Other)
}

fn display_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use std::{cell::Cell, fs};

    use super::*;
    use crate::test_support::{PIXEL, at, cbz, state};
    use comic_core::Details;
    use tempfile::TempDir;

    #[test]
    fn imports_a_folder_once_and_reports_problems() {
        let dir = TempDir::new().unwrap();
        let comics = dir.path().join("cómics");
        fs::create_dir_all(comics.join("serie")).unwrap();
        fs::write(comics.join("uno.cbz"), cbz(&["1.png", "2.png"])).unwrap();
        fs::write(comics.join("serie/dos.cbz"), cbz(&["1.png"])).unwrap();
        fs::write(comics.join("programa.zip"), cbz(&["leeme.txt"])).unwrap();
        fs::write(comics.join("roto.cbz"), b"PK\x03\x04").unwrap();
        fs::write(comics.join("nota.txt"), b"hola").unwrap();
        let state = state(&dir);

        let calls = Cell::new(0);
        let permit = state.import.start().unwrap();
        let first =
            import_folder(&state, &permit, &comics, |_| calls.set(calls.get() + 1)).unwrap();
        assert_eq!((first.added, first.known), (2, 0));
        assert_eq!(first.failed.len(), 1);
        assert_eq!(first.failed[0].name, "roto.cbz");
        assert_eq!(calls.get(), 4);

        let again = import_folder(&state, &permit, &comics, |_| {}).unwrap();
        assert_eq!((again.added, again.known), (0, 2));
        assert_eq!(state.library().unwrap().comics().unwrap().len(), 2);
    }

    #[test]
    fn imports_what_is_dropped_whatever_it_is() {
        let dir = TempDir::new().unwrap();
        let folder = dir.path().join("cómics");
        let chapter = dir.path().join("Capítulo 1");
        for created in [&folder, &chapter] {
            fs::create_dir_all(created).unwrap();
        }
        fs::write(folder.join("uno.cbz"), cbz(&["1.png"])).unwrap();
        fs::write(folder.join("nota.txt"), b"hola").unwrap();
        for page in ["1.png", "2.png", "3.png"] {
            fs::write(chapter.join(page), PIXEL).unwrap();
        }
        let loose = dir.path().join("suelto.cbz");
        fs::write(&loose, cbz(&["1.png", "2.png"])).unwrap();
        let other = dir.path().join("lista.txt");
        fs::write(&other, b"hola").unwrap();

        let state = state(&dir);
        let permit = state.import.start().unwrap();
        state.keep_dropped(vec![loose, folder.clone(), chapter, other]);
        let dropped = state.take_dropped();
        let summary = import_dropped(&state, &permit, &dropped, |_| {}).unwrap();
        assert_eq!((summary.added, summary.known), (3, 0));
        // Lo que se suelta a propósito y no es un cómic se dice; lo que hay en una carpeta, no.
        let failed: Vec<_> = summary.failed.iter().map(|item| &item.name).collect();
        assert_eq!(failed, ["lista.txt"]);
        // La carpeta se revisará; la que es un cómic en sí misma, no.
        let folders = state.library().unwrap().folders().unwrap();
        assert_eq!(folders.len(), 1);
        assert_eq!(folders[0].path, folder);
        assert!(state.take_dropped().is_empty());
    }

    #[test]
    fn a_review_adds_what_is_new_and_marks_what_is_missing() {
        let dir = TempDir::new().unwrap();
        let comics = dir.path().join("cómics");
        fs::create_dir_all(comics.join("serie")).unwrap();
        let file = |name: &str, pages: usize| {
            let pages: Vec<_> = (0..pages).map(|page| format!("{page}.png")).collect();
            let pages: Vec<_> = pages.iter().map(String::as_str).collect();
            fs::write(comics.join(name), cbz(&pages)).unwrap();
        };
        file("uno.cbz", 1);
        file("dos.cbz", 2);
        file("tres.cbz", 3);
        let state = state(&dir);
        let permit = state.import.start().unwrap();
        let titles = || -> Vec<(String, bool)> {
            let comics = state.library().unwrap().comics().unwrap();
            comics
                .iter()
                .map(|comic| (display_name(&comic.path), comic.lost))
                .collect()
        };
        import_folder(&state, &permit, &comics, |_| {}).unwrap();
        let quiet = review(&state, &permit, |_| {}).unwrap();
        assert_eq!((quiet.added, quiet.known, quiet.moved), (0, 0, 0));
        assert_eq!(quiet.review, Some(Review::default()));

        // Uno se quita de la biblioteca, otro cambia de carpeta, otro desaparece y llega uno.
        let id = |name: &str| {
            let comics = state.library().unwrap().comics().unwrap();
            let found = comics
                .iter()
                .find(|comic| display_name(&comic.path) == name);
            found.unwrap().id
        };
        let (one, two) = (id("uno.cbz"), id("dos.cbz"));
        state.library().unwrap().remove(&[one]).unwrap();
        fs::rename(comics.join("dos.cbz"), comics.join("serie/dos.cbz")).unwrap();
        fs::rename(comics.join("tres.cbz"), dir.path().join("fuera.cbz")).unwrap();
        file("cuatro.cbz", 4);
        let changes = review(&state, &permit, |_| {}).unwrap();
        assert_eq!((changes.added, changes.moved), (1, 1));
        let seen = changes.review.unwrap();
        assert_eq!((seen.lost, seen.newly_lost), (1, 1));
        assert_eq!(id("dos.cbz"), two);
        assert_eq!(
            titles(),
            [
                ("dos.cbz".into(), false),
                ("tres.cbz".into(), true),
                ("cuatro.cbz".into(), false)
            ]
        );

        // Al volver, deja de faltar. Y sin la carpeta, avisa sin quitar nada.
        fs::rename(dir.path().join("fuera.cbz"), comics.join("tres.cbz")).unwrap();
        let back = review(&state, &permit, |_| {}).unwrap().review.unwrap();
        assert_eq!((back.lost, back.newly_lost), (0, 0));
        fs::rename(&comics, dir.path().join("otra")).unwrap();
        let gone = review(&state, &permit, |_| {}).unwrap().review.unwrap();
        assert_eq!((gone.lost, gone.gone_folders.len()), (3, 1));
        assert_eq!(titles().len(), 3);

        // Decir dónde está ahora recupera los tres de golpe, y el quitado sigue quitado.
        let folder = || state.library().unwrap().folders().unwrap().remove(0);
        let new = dir.path().join("otra");
        let moved = relocate_folder(&state, &permit, folder().id, &new, |_| {}).unwrap();
        assert_eq!((moved.moved, moved.added), (3, 0));
        assert_eq!(folder().path, new);
        let again = import_folder(&state, &permit, &new, |_| {}).unwrap();
        assert_eq!(again.added, 1, "importarla a propósito sí lo añade");

        // Mudada entera otra vez, pero importándola sin más: la antigua sale de la lista.
        let newest = dir.path().join("la última");
        fs::rename(&new, &newest).unwrap();
        let moved = import_folder(&state, &permit, &newest, |_| {}).unwrap();
        assert_eq!((moved.moved, moved.added), (4, 0));
        assert_eq!(state.library().unwrap().folders().unwrap().len(), 1);
        assert_eq!(folder().path, newest);
        assert!(titles().iter().all(|(_, lost)| !lost));
    }

    #[cfg(windows)]
    #[test]
    fn a_disconnected_drive_does_not_lose_its_comics() {
        let Some(drive) = ('G'..='Z')
            .rev()
            .map(|letter| PathBuf::from(format!(r"{letter}:\")))
            .find(|drive| !drive.exists())
        else {
            return;
        };
        let dir = TempDir::new().unwrap();
        let state = state(&dir);
        let folder = drive.join("Cómics");
        {
            let library = state.library().unwrap();
            for name in ["a.cbz", "b.cbz"] {
                library.add(&folder.join(name), name, 5).unwrap();
            }
            library.remember_folder(&folder).unwrap();
        }
        let permit = state.import.start().unwrap();
        let seen = review(&state, &permit, |_| {}).unwrap().review.unwrap();
        assert_eq!((seen.lost, seen.gone_folders.len()), (0, 0));
        let place = drive.to_string_lossy().trim_end_matches('\\').to_owned();
        assert_eq!(seen.offline, [OfflinePlace { place, comics: 2 }]);
    }

    #[test]
    fn imports_image_folders_and_follows_them_when_moved() {
        let dir = TempDir::new().unwrap();
        let comics = dir.path().join("cómics");
        let volume = comics.join("Serie/Vol. 2");
        fs::create_dir_all(&volume).unwrap();
        for name in ["1.png", "2.png", "3.png"] {
            fs::write(volume.join(name), PIXEL).unwrap();
        }
        // Una portada suelta no convierte la carpeta de la serie en un cómic.
        fs::write(comics.join("Serie/portada.png"), PIXEL).unwrap();
        let state = state(&dir);
        let permit = state.import.start().unwrap();

        let first = import_folder(&state, &permit, &comics, |_| {}).unwrap();
        assert_eq!((first.added, first.failed.len()), (1, 0));
        let book = state.open_book(&volume).unwrap();
        assert_eq!((book.page_count, book.title.as_str()), (3, "Serie Vol. 2"));
        state.save_progress(book.id, at(1)).unwrap();
        state.close_book(book.id);

        let moved = comics.join("Vol. 2 (leído)");
        fs::rename(&volume, &moved).unwrap();
        let again = import_folder(&state, &permit, &comics, |_| {}).unwrap();
        assert_eq!((again.added, again.moved), (0, 1));
        assert_eq!(state.open_book(&moved).unwrap().start_page, 1);
    }

    #[test]
    fn uses_the_data_inside_the_comic_until_someone_corrects_it() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("Nombre 05.cbz");
        fs::write(&path, cbz(&["1.png", "ComicInfo.xml"])).unwrap();
        let state = state(&dir);
        let permit = state.import.start().unwrap();
        let import = || import_files(&state, &permit, std::slice::from_ref(&path), |_| {}).unwrap();
        import();

        let read = || state.library().unwrap().comics().unwrap().remove(0);
        let comic = read();
        // El número sale del nombre; el resto, de ComicInfo.xml.
        assert_eq!(comic.details.label(&path), "Akira #5");
        assert_eq!(comic.details.author, "Otomo");
        let mode = state.library().unwrap().reading_mode(comic.id).unwrap();
        assert_eq!(mode.right_to_left, Some(true));

        let corrected = Details {
            series: "AKIRA".into(),
            ..comic.details
        };
        state
            .library()
            .unwrap()
            .edit_details(comic.id, &corrected)
            .unwrap();
        import();
        assert_eq!(read().details, corrected);
        state.detect_details(comic.id).unwrap();
        assert_eq!(read().details.series, "Akira");
    }

    #[test]
    fn a_detected_manga_is_the_only_one_read_backwards_in_a_mixed_folder() {
        let dir = TempDir::new().unwrap();
        let downloads = dir.path().join("Descargas");
        fs::create_dir(&downloads).unwrap();
        let manga = downloads.join("a manga.cbz");
        let western = [downloads.join("b.cbz"), downloads.join("c.cbz")];
        fs::write(&manga, cbz(&["1.png", "2.png", "ComicInfo.xml"])).unwrap();
        fs::write(&western[0], cbz(&["1.png", "2.png"])).unwrap();
        fs::write(&western[1], cbz(&["1.png", "2.png", "3.png"])).unwrap();
        let state = state(&dir);
        let permit = state.import.start().unwrap();
        import_folder(&state, &permit, &downloads, |_| {}).unwrap();
        let backwards = |path: &Path| {
            let book = state.open_book(path).unwrap();
            state.save_progress(book.id, at(1)).unwrap();
            state.reading_data(&book).0.right_to_left == Some(true)
        };
        assert!(backwards(&manga));
        assert!(!backwards(&western[0]));

        // Cambiar uno no cambia a su vecino, y volver a importar no deshace la elección.
        let book = state.open_book(&western[0]).unwrap();
        let mode = comic_library::ReadingMode {
            right_to_left: Some(true),
            ..Default::default()
        };
        state.save_mode(book.id, mode).unwrap();
        assert!(!backwards(&western[1]));
        let book = state.open_book(&manga).unwrap();
        let western = comic_library::ReadingMode {
            right_to_left: Some(false),
            ..Default::default()
        };
        state.save_mode(book.id, western).unwrap();
        import_folder(&state, &permit, &downloads, |_| {}).unwrap();
        assert!(!backwards(&manga));
    }

    #[test]
    fn a_finished_comic_opens_again_from_the_beginning() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("a.cbz");
        fs::write(&path, cbz(&["1.png", "2.png", "3.png"])).unwrap();
        let state = state(&dir);
        let open_after = |page| {
            let book = state.open_book(&path).unwrap();
            let progress = comic_library::Progress {
                ended: page == 2,
                ..at(page)
            };
            state.save_progress(book.id, progress).unwrap();
            state.open_book(&path).unwrap().start_page
        };
        assert_eq!(open_after(1), 1);
        assert_eq!(open_after(2), 0);
        assert_eq!(open_after(1), 1, "releerlo a medias también se recuerda");
    }

    #[test]
    fn stops_when_cancelled_and_explains_unusable_files() {
        let dir = TempDir::new().unwrap();
        let empty = dir.path().join("vacio.zip");
        fs::write(&empty, cbz(&["leeme.txt"])).unwrap();
        let state = state(&dir);
        let permit = state.import.start().unwrap();

        let files = [empty.clone(), empty];
        let summary = import_files(&state, &permit, &files, |_| state.import.cancel()).unwrap();
        assert!(summary.cancelled);
        assert_eq!(summary.failed.len(), 1);
    }
}
