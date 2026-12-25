//! Favoritos, colecciones personales y cómics marcados como leídos.

use rusqlite::{ErrorCode, params};

use crate::{Library, LibraryError};

/// Grupo de cómics creado por la persona. Un cómic puede estar en varios.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Collection {
    pub id: i64,
    pub name: String,
    /// En el orden que les dio la persona; los recién añadidos, al final.
    pub comics: Vec<i64>,
    /// Se muestran en ese orden. `None` si nadie los ha ordenado.
    pub by_hand: Option<bool>,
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
            .prepare_cached("SELECT id, name, by_hand FROM collections ORDER BY id")?
            .query_map([], |row| {
                Ok(Collection {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    comics: Vec::new(),
                    by_hand: row.get(2)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut statement = self.connection.prepare_cached(
            "SELECT comic_id FROM collection_comics WHERE collection_id = ?1
             ORDER BY position, comic_id",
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

    /// Ordena una colección a mano, o deja de mostrarla así si no se indica un orden.
    ///
    /// El orden se conserva aunque deje de usarse. Los cómics que no se mencionan,
    /// como uno añadido mientras tanto, quedan detrás.
    pub fn arrange_collection(&self, id: i64, order: Option<&[i64]>) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        self.connection.execute(
            "UPDATE collections SET by_hand = ?2 WHERE id = ?1",
            params![id, order.is_some()],
        )?;
        if let Some(order) = order {
            self.connection.execute(
                "UPDATE collection_comics SET position = position + ?2 WHERE collection_id = ?1",
                params![id, order.len() as i64],
            )?;
            let mut place = self.connection.prepare_cached(
                "UPDATE collection_comics SET position = ?3
                 WHERE collection_id = ?1 AND comic_id = ?2",
            )?;
            for (position, comic) in order.iter().enumerate() {
                place.execute(params![id, comic, position as i64])?;
            }
        }
        transaction.commit()?;
        Ok(())
    }

    pub(crate) fn insert_into_collection(
        &self,
        id: i64,
        comics: &[i64],
    ) -> Result<(), LibraryError> {
        let mut statement = self.connection.prepare_cached(
            "INSERT OR IGNORE INTO collection_comics (collection_id, comic_id, position)
             SELECT ?1, ?2, COALESCE(MAX(position) + 1, 0)
             FROM collection_comics WHERE collection_id = ?1",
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
                comics: vec![a, b],
                by_hand: None,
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
    fn a_collection_can_be_arranged_by_hand() {
        let dir = TempDir::new().unwrap();
        let (library, [a, b]) = library(&dir);
        let c = library.add(Path::new("C:/c.cbz"), "c", 10).unwrap().0.id;
        let summer = library.create_collection("Verano", &[a, b]).unwrap();
        let other = library.create_collection("Terror", &[a, b]).unwrap();
        let state = |id| {
            let collections = library.collections().unwrap();
            let found = collections.into_iter().find(|one| one.id == id).unwrap();
            (found.comics, found.by_hand)
        };

        library.arrange_collection(summer, Some(&[b, a])).unwrap();
        assert_eq!(state(summer), (vec![b, a], Some(true)));
        assert_eq!(state(other), (vec![a, b], None), "las demás no cambian");

        // Lo añadido va al final, aunque sea más antiguo que el resto.
        library.remove_from_collection(summer, &[a]).unwrap();
        library.add_to_collection(summer, &[c, a]).unwrap();
        assert_eq!(state(summer).0, [b, c, a]);

        // Un cómic que no se mencionó queda detrás, y uno ajeno no entra.
        library
            .arrange_collection(summer, Some(&[a, 999, b]))
            .unwrap();
        assert_eq!(state(summer).0, [a, b, c]);

        library.arrange_collection(summer, None).unwrap();
        assert_eq!(state(summer), (vec![a, b, c], Some(false)));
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
