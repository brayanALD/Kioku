//! Importación de cómics a la biblioteca. Nunca copia ni modifica los archivos.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc::sync_channel,
    },
    thread,
};

use comic_core::io_reason;
use comic_formats::ComicError;
use comic_library::{AddOutcome, ScanResult, scan_folder};
use serde::Serialize;

use crate::state::{AppState, ImportPermit, NewComic, absolute, lock, open_source};

const MAX_READERS: usize = 4;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ImportProgress {
    pub done: usize,
    pub total: usize,
}

#[derive(Debug, Default, Serialize)]
pub struct ImportSummary {
    pub added: usize,
    pub known: usize,
    pub moved: usize,
    pub cancelled: bool,
    pub failed: Vec<ImportFailure>,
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
    let folder = absolute(folder)?;
    let ScanResult { comics, unreadable } = scan_folder(
        &folder,
        comic_formats::is_supported,
        comic_formats::is_comic_folder,
        || permit.is_cancelled(),
    );
    let mut summary = import(state, permit, &comics, true, progress)?;
    summary
        .failed
        .extend(unreadable.into_iter().map(|(path, error)| ImportFailure {
            name: display_name(&path),
            reason: format!("No se pudo leer la carpeta: {}.", io_reason(&error)),
        }));
    Ok(summary)
}

pub fn import_files(
    state: &AppState,
    permit: &ImportPermit,
    files: &[PathBuf],
    progress: impl Fn(ImportProgress),
) -> Result<ImportSummary, String> {
    import(state, permit, files, false, progress)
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
