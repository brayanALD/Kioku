//! Progreso de lectura guardado en una base de datos local.
#![forbid(unsafe_code)]

use std::path::{Path, PathBuf};

use rusqlite::{Connection, OptionalExtension, Row, params};

const SCHEMA_VERSION: i64 = 1;

#[derive(Debug, thiserror::Error)]
pub enum LibraryError {
    #[error("No se pudo acceder a los datos de lectura: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Los datos de lectura son de una versión más reciente de Kioku.")]
    NewerSchema,
    #[error("La ruta del archivo contiene caracteres no válidos.")]
    InvalidPath,
}

/// Punto en el que quedó una lectura. `page` empieza en 0.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Progress {
    pub path: PathBuf,
    pub page: usize,
    pub page_count: usize,
}

pub struct Library {
    connection: Connection,
}

impl Library {
    /// Abre la base de datos y la crea si no existe.
    pub fn open(path: &Path) -> Result<Self, LibraryError> {
        let connection = Connection::open(path)?;
        let version: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version > SCHEMA_VERSION {
            return Err(LibraryError::NewerSchema);
        }
        if version < 1 {
            connection.execute_batch(
                "BEGIN;
                 CREATE TABLE reading_progress (
                     path       TEXT PRIMARY KEY,
                     page       INTEGER NOT NULL,
                     page_count INTEGER NOT NULL,
                     read_order INTEGER NOT NULL
                 );
                 PRAGMA user_version = 1;
                 COMMIT;",
            )?;
        }
        Ok(Self { connection })
    }

    /// Guarda la página actual y marca el cómic como el último leído.
    pub fn save_progress(&self, progress: &Progress) -> Result<(), LibraryError> {
        self.connection.execute(
            "INSERT INTO reading_progress (path, page, page_count, read_order)
             VALUES (?1, ?2, ?3,
                     (SELECT COALESCE(MAX(read_order), 0) + 1 FROM reading_progress))
             ON CONFLICT (path) DO UPDATE SET
                 page = excluded.page,
                 page_count = excluded.page_count,
                 read_order = excluded.read_order",
            params![
                path_text(&progress.path)?,
                progress.page as i64,
                progress.page_count as i64
            ],
        )?;
        Ok(())
    }

    pub fn progress(&self, path: &Path) -> Result<Option<Progress>, LibraryError> {
        let found = self
            .connection
            .query_row(
                "SELECT path, page, page_count FROM reading_progress WHERE path = ?1",
                [path_text(path)?],
                read_progress,
            )
            .optional()?;
        Ok(found)
    }

    /// Último cómic leído, si hay alguno.
    pub fn last_read(&self) -> Result<Option<Progress>, LibraryError> {
        let found = self
            .connection
            .query_row(
                "SELECT path, page, page_count FROM reading_progress
                 ORDER BY read_order DESC LIMIT 1",
                [],
                read_progress,
            )
            .optional()?;
        Ok(found)
    }
}

fn path_text(path: &Path) -> Result<&str, LibraryError> {
    path.to_str().ok_or(LibraryError::InvalidPath)
}

fn read_progress(row: &Row) -> rusqlite::Result<Progress> {
    Ok(Progress {
        path: PathBuf::from(row.get::<_, String>(0)?),
        page: row.get::<_, u32>(1)? as usize,
        page_count: row.get::<_, u32>(2)? as usize,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn progress(path: &str, page: usize) -> Progress {
        Progress {
            path: path.into(),
            page,
            page_count: 20,
        }
    }

    #[test]
    fn remembers_progress_after_reopening() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        {
            let library = Library::open(&file).unwrap();
            assert_eq!(library.last_read().unwrap(), None);
            library.save_progress(&progress("C:/Ñ/a.cbz", 3)).unwrap();
            library.save_progress(&progress("C:/b.cbz", 1)).unwrap();
            library.save_progress(&progress("C:/Ñ/a.cbz", 7)).unwrap();
        }

        let library = Library::open(&file).unwrap();
        assert_eq!(
            library.last_read().unwrap(),
            Some(progress("C:/Ñ/a.cbz", 7))
        );
        assert_eq!(
            library.progress(Path::new("C:/b.cbz")).unwrap(),
            Some(progress("C:/b.cbz", 1))
        );
        assert_eq!(library.progress(Path::new("C:/otro.cbz")).unwrap(), None);
    }

    #[test]
    fn refuses_unusable_databases_without_overwriting_them() {
        let dir = TempDir::new().unwrap();
        let newer = dir.path().join("nueva.db");
        Connection::open(&newer)
            .unwrap()
            .pragma_update(None, "user_version", 99)
            .unwrap();
        assert!(matches!(
            Library::open(&newer),
            Err(LibraryError::NewerSchema)
        ));

        let damaged = dir.path().join("rota.db");
        let content = "esto no es una base de datos ".repeat(100);
        std::fs::write(&damaged, &content).unwrap();
        assert!(Library::open(&damaged).is_err());
        assert_eq!(std::fs::read_to_string(&damaged).unwrap(), content);
    }
}
