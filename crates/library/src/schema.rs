use std::path::Path;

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
    // 4: datos descriptivos (vacío: desconocido) y fecha de la última lectura.
    // `Library::open` detecta los de los cómics que ya estaban.
    "ALTER TABLE comics ADD COLUMN series TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN volume TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN number TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN title TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN author TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN publisher TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN genre TEXT NOT NULL DEFAULT '';
     ALTER TABLE comics ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE comics ADD COLUMN read_at INTEGER;",
    // 5: favoritos y colecciones personales.
    "ALTER TABLE comics ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
     CREATE TABLE collections (
         id   INTEGER PRIMARY KEY AUTOINCREMENT,
         name TEXT NOT NULL UNIQUE COLLATE NOCASE
     );
     CREATE TABLE collection_comics (
         collection_id INTEGER NOT NULL REFERENCES collections (id) ON DELETE CASCADE,
         comic_id      INTEGER NOT NULL REFERENCES comics (id) ON DELETE CASCADE,
         PRIMARY KEY (collection_id, comic_id)
     ) WITHOUT ROWID;
     CREATE INDEX collection_comics_comic ON collection_comics (comic_id);",
    // 6: distribuciones Bento. Una tarjeta sin cómic, colección ni serie muestra
    // la lectura a medias.
    "CREATE TABLE bento_layouts (
         id        INTEGER PRIMARY KEY AUTOINCREMENT,
         name      TEXT NOT NULL UNIQUE COLLATE NOCASE,
         cell      INTEGER NOT NULL,
         gap       INTEGER NOT NULL,
         dense     INTEGER NOT NULL,
         show_rest INTEGER NOT NULL
     );
     CREATE TABLE bento_tiles (
         layout_id     INTEGER NOT NULL REFERENCES bento_layouts (id) ON DELETE CASCADE,
         position      INTEGER NOT NULL,
         size          TEXT NOT NULL,
         featured      INTEGER NOT NULL,
         comic_id      INTEGER REFERENCES comics (id) ON DELETE CASCADE,
         collection_id INTEGER REFERENCES collections (id) ON DELETE CASCADE,
         series        TEXT,
         PRIMARY KEY (layout_id, position)
     ) WITHOUT ROWID;
     CREATE INDEX bento_tiles_comic ON bento_tiles (comic_id);
     CREATE INDEX bento_tiles_collection ON bento_tiles (collection_id);",
    // 7: la vista pasa de "doble página, sí o no" a una, dos o libro.
    "ALTER TABLE comics ADD COLUMN page_view TEXT;
     UPDATE comics SET page_view = CASE double_page WHEN 1 THEN 'double' ELSE 'single' END
         WHERE right_to_left IS NOT NULL;
     ALTER TABLE comics DROP COLUMN double_page;",
    // 8: lo que el archivo dice del sentido de lectura se guarda aparte de lo elegido,
    // y haber terminado un cómic ya no depende de la página en la que se quedó.
    "ALTER TABLE comics ADD COLUMN detected_rtl INTEGER NOT NULL DEFAULT 0;
     ALTER TABLE comics ADD COLUMN finished INTEGER NOT NULL DEFAULT 0;
     UPDATE comics SET finished = 1
         WHERE read_order IS NOT NULL AND page = page_count - 1;",
    // 9: en una tira vertical, a qué altura de la página se quedó; y recorte de márgenes.
    "ALTER TABLE comics ADD COLUMN page_offset REAL NOT NULL DEFAULT 0;
     ALTER TABLE comics ADD COLUMN trim_margins INTEGER NOT NULL DEFAULT 0;",
    // 10: orden de los cómics en cada colección, y si se ven en él (NULL: nadie los ha
    // ordenado). Hasta ahora se guardaban por antigüedad.
    "ALTER TABLE collections ADD COLUMN by_hand INTEGER;
     ALTER TABLE collection_comics ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
     UPDATE collection_comics SET position =
         (SELECT COUNT(*) FROM collection_comics AS other
          WHERE other.collection_id = collection_comics.collection_id
            AND other.comic_id < collection_comics.comic_id);",
    // 11: carpetas que se revisan a petición; archivos que ya no están en su sitio, y los que
    // se quitaron de la biblioteca, para que una revisión no los traiga de vuelta.
    "CREATE TABLE folders (
         id         INTEGER PRIMARY KEY AUTOINCREMENT,
         path       TEXT NOT NULL UNIQUE,
         checked_at INTEGER
     );
     CREATE TABLE removed_files (path TEXT PRIMARY KEY) WITHOUT ROWID;
     ALTER TABLE comics ADD COLUMN lost INTEGER NOT NULL DEFAULT 0;",
];

/// Versión desde la que los cómics guardan sus datos descriptivos.
pub(crate) const WITH_DETAILS: usize = 4;

/// Actualiza la base de datos y devuelve la versión que tenía. Si va a cambiarla, deja
/// al lado una copia de la anterior.
pub(crate) fn migrate(connection: &mut Connection, file: &Path) -> Result<usize, LibraryError> {
    let version: usize =
        connection.pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0))? as usize;
    if version > MIGRATIONS.len() {
        return Err(LibraryError::NewerSchema);
    }
    if version > 0 && version < MIGRATIONS.len() {
        let copy = file.with_extension(format!("v{version}.db"));
        // Cada paso ya es todo o nada: la copia solo sirve para volver a la versión anterior.
        if !copy.exists()
            && let Err(error) = connection.execute("VACUUM INTO ?1", [copy.to_string_lossy()])
        {
            eprintln!("No se pudo copiar la biblioteca antes de actualizarla: {error}");
        }
    }
    for (index, step) in MIGRATIONS.iter().enumerate().skip(version) {
        // Cada paso se aplica entero o no se aplica.
        let transaction = connection.transaction()?;
        transaction.execute_batch(step)?;
        transaction.pragma_update(None, "user_version", index as u32 + 1)?;
        transaction.commit()?;
    }
    Ok(version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Library, PageView};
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
        assert_eq!(comics[0].details.series, "a", "se detectan sus datos");
        assert_eq!(Library::open(&file).unwrap().comics().unwrap(), comics);

        let copy = Connection::open(dir.path().join("kioku.v1.db")).unwrap();
        let kept: i64 = copy
            .query_row("SELECT COUNT(*) FROM reading_progress", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(kept, 2, "queda una copia de la versión anterior");
        assert_eq!(
            std::fs::read_dir(dir.path()).unwrap().count(),
            2,
            "una biblioteca al día no se copia"
        );
    }

    #[test]
    fn keeps_the_double_page_chosen_before_the_book_existed() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        let old = Connection::open(&file).unwrap();
        for step in &MIGRATIONS[..6] {
            old.execute_batch(step).unwrap();
        }
        old.execute_batch(
            "INSERT INTO comics (id, path, page, page_count, right_to_left, double_page, first_alone)
             VALUES (1, 'C:/a.cbz', 0, 9, 1, 1, 0), (2, 'C:/b.cbz', 0, 9, 0, 0, 1);
             INSERT INTO comics (id, path, page, page_count) VALUES (3, 'D:/c.cbz', 0, 9);
             PRAGMA user_version = 6;",
        )
        .unwrap();
        drop(old);

        let library = Library::open(&file).unwrap();
        let mode = |id| library.reading_mode(id).unwrap();
        assert_eq!(mode(1).view, Some(PageView::Double));
        assert!(mode(1).right_to_left == Some(true) && !mode(1).first_alone);
        assert_eq!(mode(2).view, Some(PageView::Single));
        assert_eq!(mode(3).view, None);
    }

    #[test]
    fn keeps_what_was_read_and_chosen_before_they_had_their_own_columns() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        let old = Connection::open(&file).unwrap();
        for step in &MIGRATIONS[..7] {
            old.execute_batch(step).unwrap();
        }
        old.execute_batch(
            "INSERT INTO comics (id, path, page, page_count, read_order, right_to_left, first_alone)
             VALUES (1, 'C:/a/1.cbz', 8, 9, 3, 1, 1), (2, 'C:/a/2.cbz', 4, 9, 2, NULL, NULL),
                    (3, 'C:/a/3.cbz', 0, 1, NULL, NULL, NULL);
             PRAGMA user_version = 7;",
        )
        .unwrap();
        drop(old);

        let library = Library::open(&file).unwrap();
        let finished: Vec<_> = library
            .comics()
            .unwrap()
            .iter()
            .map(|comic| comic.finished)
            .collect();
        assert_eq!(finished, [true, false, false]);
        let manga = |id| library.reading_mode(id).unwrap().right_to_left;
        assert_eq!(manga(1), Some(true), "lo ya guardado se conserva");
        assert_eq!((manga(2), manga(3)), (None, None));
    }

    #[test]
    fn collections_from_before_the_manual_order_keep_their_comics() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        let old = Connection::open(&file).unwrap();
        for step in &MIGRATIONS[..9] {
            old.execute_batch(step).unwrap();
        }
        old.execute_batch(
            "INSERT INTO comics (id, path, page_count)
             VALUES (1, 'C:/a.cbz', 9), (2, 'C:/b.cbz', 9), (3, 'C:/c.cbz', 9);
             INSERT INTO collections (id, name) VALUES (1, 'Verano'), (2, 'Terror');
             INSERT INTO collection_comics VALUES (1, 3), (1, 1), (2, 2), (1, 2);
             PRAGMA user_version = 9;",
        )
        .unwrap();
        drop(old);

        let library = Library::open(&file).unwrap();
        let summary: Vec<_> = library
            .collections()
            .unwrap()
            .into_iter()
            .map(|collection| (collection.comics, collection.by_hand))
            .collect();
        assert_eq!(summary, [(vec![1, 2, 3], None), (vec![2], None)]);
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
