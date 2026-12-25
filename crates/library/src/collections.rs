//! Favoritos, colecciones personales y cómics marcados como leídos.

use rusqlite::{ErrorCode, params};

use crate::{Library, LibraryError};

/// Grupo de cómics creado por la persona. Un cómic puede estar en varios.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Collection {
    pub id: i64,
    pub name: String,
    pub comics: Vec<i64>,
}

impl Library {
    pub fn set_favorite(&self, ids: &[i64], favorite: bool) -> Result<(), LibraryError> {
        self.for_each(
            ids,
            "UPDATE comics SET favorite = ?2 WHERE id = ?1",
            &[&favorite],
        )
    }

    /// Marca cómics como leídos, o como no empezados.
    ///
    /// Marcarlos a mano no es una lectura: con orden 0 no aparecen entre las
    /// recientes si nunca se abrieron.
    pub fn set_read(&self, ids: &[i64], read: bool) -> Result<(), LibraryError> {
        let change = if read {
            "page = page_count - 1, page_offset = 1, read_order = COALESCE(read_order, 0), finished = 1"
        } else {
            "page = 0, page_offset = 0, read_order = NULL, read_at = NULL, finished = 0"
        };
        self.for_each(
            ids,
            &format!("UPDATE comics SET {change} WHERE id = ?1"),
            &[],
        )
    }

    pub fn collections(&self) -> Result<Vec<Collection>, LibraryError> {
        let mut collections = self
            .connection
            .prepare_cached("SELECT id, name FROM collections ORDER BY id")?
            .query_map([], |row| {
                Ok(Collection {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    comics: Vec::new(),
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut statement = self.connection.prepare_cached(
            "SELECT comic_id FROM collection_comics WHERE collection_id = ?1 ORDER BY comic_id",
        )?;
        for collection in &mut collections {
            collection.comics = statement
                .query_map([collection.id], |row| row.get(0))?
                .collect::<Result<_, _>>()?;
        }
        Ok(collections)
    }

    pub fn create_collection(&self, name: &str, comics: &[i64]) -> Result<i64, LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        self.connection
            .execute(
                "INSERT INTO collections (name) VALUES (?1)",
                [valid_name(name)?],
            )
            .map_err(name_error)?;
        let id = self.connection.last_insert_rowid();
        self.insert_into_collection(id, comics)?;
        transaction.commit()?;
        Ok(id)
    }

    pub fn rename_collection(&self, id: i64, name: &str) -> Result<(), LibraryError> {
        self.connection
            .execute(
                "UPDATE collections SET name = ?2 WHERE id = ?1",
                params![id, valid_name(name)?],
            )
            .map_err(name_error)?;
        Ok(())
    }

    /// Borra la colección. Sus cómics siguen en la biblioteca.
    pub fn delete_collection(&self, id: i64) -> Result<(), LibraryError> {
        self.connection
            .execute("DELETE FROM collections WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn add_to_collection(&self, id: i64, comics: &[i64]) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        self.insert_into_collection(id, comics)?;
        transaction.commit()?;
        Ok(())
    }

    pub fn remove_from_collection(&self, id: i64, comics: &[i64]) -> Result<(), LibraryError> {
        self.for_each(
            comics,
            "DELETE FROM collection_comics WHERE comic_id = ?1 AND collection_id = ?2",
            &[&id],
        )
    }

    fn insert_into_collection(&self, id: i64, comics: &[i64]) -> Result<(), LibraryError> {
        let mut statement = self.connection.prepare_cached(
            "INSERT OR IGNORE INTO collection_comics (collection_id, comic_id) VALUES (?1, ?2)",
        )?;
        for comic in comics {
            statement.execute([id, *comic])?;
        }
        Ok(())
    }
}

pub(crate) fn valid_name(name: &str) -> Result<&str, LibraryError> {
    let name = name.trim();
    if name.is_empty() {
        return Err(LibraryError::EmptyName);
    }
    Ok(name)
}

pub(crate) fn name_error(error: rusqlite::Error) -> LibraryError {
    if error.sqlite_error_code() == Some(ErrorCode::ConstraintViolation) {
        LibraryError::RepeatedName
    } else {
        error.into()
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::testing::at;
    use tempfile::TempDir;

    fn library(dir: &TempDir) -> (Library, [i64; 2]) {
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let add = |path: &str| library.add(Path::new(path), path, 10).unwrap().0.id;
        let ids = [add("C:/a.cbz"), add("C:/b.cbz")];
        (library, ids)
    }

    #[test]
    fn collections_hold_comics_without_owning_them() {
        let dir = TempDir::new().unwrap();
        let (library, [a, b]) = library(&dir);
        let id = library.create_collection(" Verano ", &[a]).unwrap();
        library.add_to_collection(id, &[a, b]).unwrap();
        assert_eq!(
            library.collections().unwrap(),
            [Collection {
                id,
                name: "Verano".into(),
                comics: vec![a, b]
            }]
        );

        library.remove_from_collection(id, &[a]).unwrap();
        library.remove(&[b]).unwrap();
        assert!(library.collections().unwrap()[0].comics.is_empty());

        library.delete_collection(id).unwrap();
        assert!(library.collections().unwrap().is_empty());
        assert_eq!(library.comics().unwrap().len(), 1);
    }

    #[test]
    fn collection_names_are_unique_and_never_empty() {
        let dir = TempDir::new().unwrap();
        let (library, [a, _]) = library(&dir);
        let id = library.create_collection("Terror", &[]).unwrap();
        library.create_collection("Humor", &[]).unwrap();
        assert!(matches!(
            library.create_collection("terror", &[a]),
            Err(LibraryError::RepeatedName)
        ));
        assert!(matches!(
            library.rename_collection(id, "HUMOR"),
            Err(LibraryError::RepeatedName)
        ));
        assert!(matches!(
            library.create_collection("  ", &[]),
            Err(LibraryError::EmptyName)
        ));
        library.rename_collection(id, "TERROR").unwrap();
        assert_eq!(library.collections().unwrap()[0].name, "TERROR");
    }

    #[test]
    fn marks_comics_as_favorite_and_as_read() {
        let dir = TempDir::new().unwrap();
        let (library, [a, b]) = library(&dir);
        let read = |id| library.comic(id).unwrap().unwrap();
        library.set_favorite(&[a], true).unwrap();
        assert!(read(a).favorite && !read(b).favorite);

        library.save_progress(a, at(3)).unwrap();
        library.set_read(&[a, b], true).unwrap();
        assert_eq!((read(a).page, read(a).read_order), (9, Some(1)));
        assert_eq!((read(b).page, read(b).read_order), (9, Some(0)));

        library.set_read(&[a], false).unwrap();
        assert_eq!((read(a).page, read(a).read_order), (0, None));
        assert_eq!(read(a).read_at, None);
    }
}
