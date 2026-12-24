use rusqlite::Connection;

use crate::LibraryError;

/// Pasos para crear o actualizar la base de datos, en orden.
/// Los ya publicados no se modifican: los cambios se añaden al final.
const MIGRATIONS: &[&str] = &[
    // 1: solo progreso de lectura.
    "CREATE TABLE reading_progress (
         path       TEXT PRIMARY KEY,
         page       INTEGER NOT NULL,
         page_count INTEGER NOT NULL,
         read_order INTEGER NOT NULL
     );",
    // 2: biblioteca. Conserva las lecturas que ya existían.
    "CREATE TABLE comics (
         id          INTEGER PRIMARY KEY AUTOINCREMENT,
         path        TEXT NOT NULL UNIQUE,
         fingerprint TEXT,
         page        INTEGER NOT NULL DEFAULT 0,
         page_count  INTEGER NOT NULL,
         read_order  INTEGER
     );
     CREATE INDEX comics_fingerprint ON comics (fingerprint);
     INSERT INTO comics (path, page, page_count, read_order)
         SELECT path, page, page_count, read_order
         FROM reading_progress ORDER BY read_order;
     DROP TABLE reading_progress;",
    // 3: modo de lectura de cada cómic (NULL: aún no elegido) y marcadores.
    "ALTER TABLE comics ADD COLUMN right_to_left INTEGER;
     ALTER TABLE comics ADD COLUMN double_page INTEGER;
     ALTER TABLE comics ADD COLUMN first_alone INTEGER;
     CREATE TABLE bookmarks (
         comic_id INTEGER NOT NULL REFERENCES comics (id) ON DELETE CASCADE,
         page     INTEGER NOT NULL,
         PRIMARY KEY (comic_id, page)
     ) WITHOUT ROWID;",
];

pub(crate) fn migrate(connection: &mut Connection) -> Result<(), LibraryError> {
    let version: usize =
        connection.pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0))? as usize;
    if version > MIGRATIONS.len() {
        return Err(LibraryError::NewerSchema);
    }
    for (index, step) in MIGRATIONS.iter().enumerate().skip(version) {
        // Cada paso se aplica entero o no se aplica.
        let transaction = connection.transaction()?;
        transaction.execute_batch(step)?;
        transaction.pragma_update(None, "user_version", index as u32 + 1)?;
        transaction.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Library;
    use tempfile::TempDir;

    #[test]
    fn upgrades_version_1_without_losing_progress() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        let old = Connection::open(&file).unwrap();
        old.execute_batch(MIGRATIONS[0]).unwrap();
        old.execute_batch(
            "INSERT INTO reading_progress VALUES ('C:/b.cbz', 3, 10, 2), ('C:/a.cbz', 7, 20, 1);
             PRAGMA user_version = 1;",
        )
        .unwrap();
        drop(old);

        let comics = Library::open(&file).unwrap().comics().unwrap();
        let summary: Vec<_> = comics
            .iter()
            .map(|comic| (comic.path.to_str().unwrap(), comic.page, comic.read_order))
            .collect();
        assert_eq!(
            summary,
            [("C:/a.cbz", 7, Some(1)), ("C:/b.cbz", 3, Some(2))]
        );
        assert_eq!(Library::open(&file).unwrap().comics().unwrap(), comics);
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
