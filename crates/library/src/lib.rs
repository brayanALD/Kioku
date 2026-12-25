//! Biblioteca personal: cómics conocidos y progreso de lectura, en SQLite.
#![forbid(unsafe_code)]

mod backup;
mod collections;
mod details;
mod fingerprint;
mod folders;
mod layouts;
mod presence;
mod reading;
mod scan;
mod schema;
#[cfg(test)]
mod testing;

use std::path::{Path, PathBuf};

use comic_core::{Details, io_reason, messages};
use rusqlite::{Connection, OptionalExtension, Row, ToSql, params, params_from_iter};

pub use backup::{Backup, BackupError, RestoreMode, Restored};
pub use collections::Collection;
pub use details::DetailsChange;
pub use fingerprint::{fingerprint, folder_fingerprint};
pub use folders::{Folder, path_key};
pub use layouts::{Layout, Tile, TileSize, TileTarget};
pub use presence::{Places, Presence, place_of};
pub use reading::{PageView, ReadingMode};
pub use scan::{ScanResult, scan_folder};

use details::{DETAILS, read_details};

#[derive(Debug, thiserror::Error)]
pub enum LibraryError {
    #[error("{}", messages::DATABASE.with(database_reason(.0)))]
    Database(#[from] rusqlite::Error),
    #[error("{}", messages::DATA_FOLDER.with(io_reason(.0)))]
    Folder(std::io::Error),
    #[error("{}", messages::NEWER_LIBRARY)]
    NewerSchema,
    #[error("{}", messages::INVALID_CHARACTERS)]
    InvalidPath,
    #[error("{}", messages::REPEATED_PATH.with(.0))]
    RepeatedPath(String),
    #[error("{}", messages::EMPTY_NAME)]
    EmptyName,
    #[error("{}", messages::REPEATED_NAME)]
    RepeatedName,
}

/// Explica por qué falló SQLite.
fn database_reason(error: &rusqlite::Error) -> String {
    use rusqlite::ErrorCode::{
        CannotOpen, DatabaseBusy, DatabaseCorrupt, DatabaseLocked, DiskFull, NotADatabase,
        PermissionDenied, ReadOnly, SystemIoFailure,
    };
    let reason = match error.sqlite_error_code() {
        Some(DatabaseBusy | DatabaseLocked) => messages::DATABASE_BUSY,
        Some(DatabaseCorrupt | NotADatabase) => messages::DATABASE_DAMAGED,
        Some(DiskFull) => messages::IO_DISK_FULL,
        Some(CannotOpen | PermissionDenied) => messages::DATABASE_DENIED,
        Some(ReadOnly) => messages::DATABASE_READ_ONLY,
        Some(SystemIoFailure) => messages::DATABASE_DISK,
        // Sin nombre propio, el texto original sirve para investigarlo.
        _ => return error.to_string(),
    };
    reason.into()
}

/// Cómic guardado en la biblioteca. `page` empieza en 0.
#[derive(Debug, Clone, PartialEq)]
pub struct Comic {
    /// Crece con cada cómic añadido, así que también indica el orden de llegada.
    pub id: i64,
    pub path: PathBuf,
    pub fingerprint: Option<String>,
    pub page: usize,
    /// En una tira vertical, parte de la página ya leída, de 0 a 1.
    pub page_offset: f64,
    pub page_count: usize,
    /// Orden de la última lectura; `None` si no se ha empezado y 0 si solo se marcó
    /// como leído.
    pub read_order: Option<i64>,
    /// Fecha de la última lectura, en segundos desde 1970.
    pub read_at: Option<i64>,
    /// Se llegó al final alguna vez, o se marcó como leído. Releerlo no lo cambia.
    pub finished: bool,
    /// Se lee de derecha a izquierda, porque se eligió o porque lo dice su archivo.
    pub manga: bool,
    /// El sentido se eligió o lo dice su archivo. Si no, `manga` es solo el valor inicial.
    pub direction_known: bool,
    pub details: Details,
    /// Sus datos se corrigieron a mano.
    pub edited: bool,
    pub favorite: bool,
    /// Se buscó su archivo y no estaba, con su unidad conectada.
    pub lost: bool,
}

/// Por dónde va una lectura.
#[derive(Debug, Clone, Copy, Default)]
pub struct Progress {
    pub page: usize,
    /// Parte de la página ya leída, de 0 a 1. Solo importa en una tira vertical.
    pub offset: f64,
    /// Se ha llegado al final. En una tira, ver la última página no basta.
    pub ended: bool,
}

/// Qué ocurrió al añadir un cómic.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AddOutcome {
    Added,
    AlreadyKnown,
    /// Ya estaba, pero el archivo cambió de sitio: conserva su progreso.
    Moved,
}

pub struct Library {
    connection: Connection,
}

const COLUMNS: &str = "id, path, fingerprint, page, page_count, read_order, read_at, edited, favorite, finished, \
     COALESCE(right_to_left, detected_rtl), page_offset, lost, \
     right_to_left IS NOT NULL OR detected_rtl";

impl Library {
    /// Abre la base de datos, la crea si no existe y la actualiza si es antigua.
    pub fn open(path: &Path) -> Result<Self, LibraryError> {
        let mut connection = Connection::open(path)?;
        let previous = schema::migrate(&mut connection, path)?;
        // Escrituras rápidas sin riesgo de dañar los datos ante un corte.
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.pragma_update(None, "synchronous", "NORMAL")?;
        // Al quitar un cómic se van también sus marcadores.
        connection.pragma_update(None, "foreign_keys", true)?;
        let library = Self { connection };
        if previous < schema::WITH_DETAILS {
            library.detect_all_details()?;
        }
        Ok(library)
    }

    /// Cierra la base de datos. SQLite pasa entonces a `kioku.db` lo que aún estuviera en su
    /// diario, un archivo aparte donde anota los últimos cambios.
    pub fn close(self) -> Result<(), LibraryError> {
        self.connection.close().map_err(|(_, error)| error.into())
    }

    /// Añade un cómic o actualiza sus datos si ya se conocía.
    pub fn add(
        &self,
        path: &Path,
        fingerprint: &str,
        page_count: usize,
    ) -> Result<(Comic, AddOutcome), LibraryError> {
        let text = path_text(path)?;
        let (id, outcome) = if let Some(known) = self.find("path = ?1", text)? {
            (known.id, AddOutcome::AlreadyKnown)
        } else if let Some(moved) = self.moved_from(fingerprint)? {
            (moved.id, AddOutcome::Moved)
        } else {
            self.connection.execute(
                "INSERT INTO comics (path, page_count) VALUES (?1, ?2)",
                params![text, page_count as i64],
            )?;
            (self.connection.last_insert_rowid(), AddOutcome::Added)
        };
        self.connection.execute(
            "UPDATE comics SET path = ?2, fingerprint = ?3, page_count = ?4,
                 page = MIN(page, ?4 - 1), lost = 0
             WHERE id = ?1",
            params![id, text, fingerprint, page_count as i64],
        )?;
        // Añadirlo expresamente anula haberlo quitado antes.
        self.connection
            .execute("DELETE FROM removed_files WHERE path = ?1", [text])?;
        let comic = self
            .comic(id)?
            .ok_or(rusqlite::Error::QueryReturnedNoRows)?;
        Ok((comic, outcome))
    }

    /// Lleva un cómic a otra ruta y conserva su progreso, sus marcadores y sus datos.
    pub fn relocate(
        &self,
        id: i64,
        path: &Path,
        fingerprint: &str,
        page_count: usize,
    ) -> Result<(), LibraryError> {
        let text = path_text(path)?;
        if let Some(other) = self.find("path = ?1", text)?
            && other.id != id
        {
            return Err(LibraryError::RepeatedPath(other.details.label(&other.path)));
        }
        self.connection.execute(
            "UPDATE comics SET path = ?2, fingerprint = ?3, page_count = ?4,
                 page = MIN(page, ?4 - 1), lost = 0
             WHERE id = ?1",
            params![id, text, fingerprint, page_count as i64],
        )?;
        Ok(())
    }

    /// Busca el mismo contenido registrado en una ruta que ya no existe.
    /// Si el archivo anterior sigue ahí, es una copia y no un traslado.
    fn moved_from(&self, fingerprint: &str) -> Result<Option<Comic>, LibraryError> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT {COLUMNS}, {DETAILS} FROM comics WHERE fingerprint = ?1"
        ))?;
        let candidates = statement
            .query_map([fingerprint], read_comic)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(candidates
            .into_iter()
            .find(|comic| matches!(comic.path.try_exists(), Ok(false))))
    }

    /// Guarda por dónde se va y marca el cómic como el último leído.
    pub fn save_progress(&self, id: i64, progress: Progress) -> Result<(), LibraryError> {
        self.connection.execute(
            "UPDATE comics SET page = MIN(?2, page_count - 1), page_offset = ?3,
                 finished = finished OR ?4,
                 read_order = (SELECT COALESCE(MAX(read_order), 0) + 1 FROM comics),
                 read_at = unixepoch()
             WHERE id = ?1",
            params![
                id,
                progress.page as i64,
                progress.offset.clamp(0.0, 1.0),
                progress.ended
            ],
        )?;
        Ok(())
    }

    pub fn comics(&self) -> Result<Vec<Comic>, LibraryError> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT {COLUMNS}, {DETAILS} FROM comics ORDER BY id"
        ))?;
        let comics = statement
            .query_map([], read_comic)?
            .collect::<Result<_, _>>()?;
        Ok(comics)
    }

    pub fn comic(&self, id: i64) -> Result<Option<Comic>, LibraryError> {
        self.find("id = ?1", id)
    }

    /// Olvida unos cómics y su progreso. Los archivos no se tocan, y una revisión de sus
    /// carpetas no los volverá a añadir.
    pub fn remove(&self, ids: &[i64]) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        for id in ids {
            self.connection.execute(
                "INSERT OR IGNORE INTO removed_files SELECT path FROM comics WHERE id = ?1",
                [id],
            )?;
            self.connection
                .execute("DELETE FROM comics WHERE id = ?1", [id])?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// Hace lo mismo con varios cómics: con todos o, si algo falla, con ninguno.
    /// `?1` es el cómic y `extra`, lo que sigue.
    fn for_each(
        &self,
        ids: &[i64],
        statement: &str,
        extra: &[&dyn ToSql],
    ) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        let mut statement = self.connection.prepare_cached(statement)?;
        for id in ids {
            let values = std::iter::once(id as &dyn ToSql).chain(extra.iter().copied());
            statement.execute(params_from_iter(values))?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// `condition` es siempre un texto fijo de este módulo, nunca datos externos.
    fn find(&self, condition: &str, value: impl ToSql) -> Result<Option<Comic>, LibraryError> {
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT {COLUMNS}, {DETAILS} FROM comics WHERE {condition}"
        ))?;
        Ok(statement.query_row([value], read_comic).optional()?)
    }
}

fn path_text(path: &Path) -> Result<&str, LibraryError> {
    path.to_str().ok_or(LibraryError::InvalidPath)
}

fn read_comic(row: &Row) -> rusqlite::Result<Comic> {
    Ok(Comic {
        id: row.get(0)?,
        path: PathBuf::from(row.get::<_, String>(1)?),
        fingerprint: row.get(2)?,
        page: row.get::<_, u32>(3)? as usize,
        page_count: row.get::<_, u32>(4)? as usize,
        read_order: row.get(5)?,
        read_at: row.get(6)?,
        edited: row.get(7)?,
        favorite: row.get(8)?,
        finished: row.get(9)?,
        manga: row.get(10)?,
        page_offset: row.get(11)?,
        lost: row.get(12)?,
        direction_known: row.get(13)?,
        details: read_details(row, 14)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::at;
    use tempfile::TempDir;

    fn library(dir: &TempDir) -> Library {
        Library::open(&dir.path().join("kioku.db")).unwrap()
    }

    #[test]
    fn remembers_progress_after_reopening() {
        let dir = TempDir::new().unwrap();
        let (a, b) = {
            let library = library(&dir);
            let (a, outcome) = library.add(Path::new("C:/Ñ/a.cbz"), "aa", 20).unwrap();
            assert_eq!(outcome, AddOutcome::Added);
            let (b, _) = library.add(Path::new("C:/b.cbz"), "bb", 5).unwrap();
            library.save_progress(b.id, at(99)).unwrap();
            library.save_progress(a.id, at(7)).unwrap();
            (a.id, b.id)
        };

        let library = library(&dir);
        let (a, b) = (
            library.comic(a).unwrap().unwrap(),
            library.comic(b).unwrap().unwrap(),
        );
        assert_eq!((a.page, b.page), (7, 4), "la página no supera el final");
        assert!(a.read_order > b.read_order);
        assert!(a.read_at.is_some());
        assert_eq!(library.comics().unwrap(), [a, b]);
    }

    #[test]
    fn a_finished_comic_stays_finished_while_it_is_read_again() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let id = library.add(Path::new("C:/a.cbz"), "a", 10).unwrap().0.id;
        let finished = || library.comic(id).unwrap().unwrap().finished;
        // En una tira, ver la última página no es haberla terminado.
        library.save_progress(id, at(9)).unwrap();
        assert!(!finished());
        let end = Progress {
            page: 9,
            offset: 7.0,
            ended: true,
        };
        library.save_progress(id, end).unwrap();
        assert_eq!(library.comic(id).unwrap().unwrap().page_offset, 1.0);
        library.save_progress(id, at(3)).unwrap();
        assert!(finished());
        library.set_read(&[id], false).unwrap();
        assert!(!finished());
        library.set_read(&[id], true).unwrap();
        assert!(finished());
    }

    #[test]
    fn follows_moved_files_but_keeps_copies_apart() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let (old, new, copy) = (
            dir.path().join("viejo.cbz"),
            dir.path().join("nuevo.cbz"),
            dir.path().join("copia.cbz"),
        );
        std::fs::write(&old, "x").unwrap();
        let (comic, _) = library.add(&old, "huella", 10).unwrap();
        library.save_progress(comic.id, at(6)).unwrap();

        std::fs::rename(&old, &new).unwrap();
        let (moved, outcome) = library.add(&new, "huella", 10).unwrap();
        assert_eq!(outcome, AddOutcome::Moved);
        assert_eq!((moved.id, moved.page, &moved.path), (comic.id, 6, &new));

        std::fs::copy(&new, &copy).unwrap();
        let (copied, outcome) = library.add(&copy, "huella", 10).unwrap();
        assert_eq!(outcome, AddOutcome::Added);
        assert_eq!(copied.page, 0);
    }

    #[test]
    fn a_located_file_keeps_its_progress_and_never_replaces_another_comic() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let id = library.add(Path::new("C:/a.cbz"), "a", 20).unwrap().0.id;
        library.save_progress(id, at(15)).unwrap();
        library.set_bookmark(id, 3, true).unwrap();
        library
            .relocate(id, Path::new("D:/a.cbz"), "otra", 12)
            .unwrap();
        let comic = library.comic(id).unwrap().unwrap();
        assert_eq!((comic.page, comic.path), (11, PathBuf::from("D:/a.cbz")));
        assert_eq!(library.bookmarks(id).unwrap(), [3]);

        let other = library.add(Path::new("C:/b.cbz"), "b", 5).unwrap().0.id;
        assert!(matches!(
            library.relocate(other, Path::new("D:/a.cbz"), "a", 5),
            Err(LibraryError::RepeatedPath(_))
        ));
    }

    #[test]
    fn updates_a_file_that_changed_in_place_and_forgets_removed_ones() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let path = Path::new("C:/a.cbz");
        let (comic, _) = library.add(path, "antes", 20).unwrap();
        library.save_progress(comic.id, at(15)).unwrap();
        let (changed, outcome) = library.add(path, "ahora", 8).unwrap();
        assert_eq!(outcome, AddOutcome::AlreadyKnown);
        assert_eq!((changed.page, changed.page_count), (7, 8));

        library.remove(&[comic.id]).unwrap();
        assert!(library.comics().unwrap().is_empty());
    }
}
