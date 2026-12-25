//! Datos descriptivos de cada cómic: los detectados y los corregidos a mano.

use comic_core::Details;
use rusqlite::{Row, params};

use crate::{Library, LibraryError};

pub(crate) const DETAILS: &str = "series, volume, number, title, author, publisher, genre";

/// Datos que varios cómics pueden compartir. `None` deja el de cada uno como está.
#[derive(Debug, Clone, Default)]
pub struct DetailsChange {
    pub series: Option<String>,
    pub author: Option<String>,
    pub publisher: Option<String>,
    pub genre: Option<String>,
}

impl Library {
    /// Guarda datos detectados. No toca los cómics corregidos a mano.
    pub fn set_detected_details(&self, id: i64, details: &Details) -> Result<(), LibraryError> {
        self.write_details(id, details, "edited = 0", false)
    }

    /// Guarda la corrección de una persona, que ya no se sobrescribe al importar.
    pub fn edit_details(&self, id: i64, details: &Details) -> Result<(), LibraryError> {
        self.write_details(id, details, "1", true)
    }

    /// Corrige a la vez los datos que comparten varios cómics.
    pub fn edit_shared_details(
        &self,
        ids: &[i64],
        change: &DetailsChange,
    ) -> Result<(), LibraryError> {
        self.for_each(
            ids,
            "UPDATE comics SET series = COALESCE(?2, series), author = COALESCE(?3, author),
                 publisher = COALESCE(?4, publisher), genre = COALESCE(?5, genre), edited = 1
             WHERE id = ?1",
            &[
                &change.series,
                &change.author,
                &change.publisher,
                &change.genre,
            ],
        )
    }

    /// Descarta las correcciones y vuelve a los datos detectados.
    pub fn restore_details(&self, id: i64, detected: &Details) -> Result<(), LibraryError> {
        self.write_details(id, detected, "1", false)
    }

    /// `condition` es siempre un texto fijo de este módulo.
    fn write_details(
        &self,
        id: i64,
        details: &Details,
        condition: &str,
        edited: bool,
    ) -> Result<(), LibraryError> {
        let mut statement = self.connection.prepare_cached(&format!(
            "UPDATE comics SET ({DETAILS}) = (?2, ?3, ?4, ?5, ?6, ?7, ?8), edited = ?9
             WHERE id = ?1 AND {condition}"
        ))?;
        statement.execute(params![
            id,
            details.series,
            details.volume,
            details.number,
            details.title,
            details.author,
            details.publisher,
            details.genre,
            edited
        ])?;
        Ok(())
    }

    /// Rellena los datos de una biblioteca anterior a que existieran.
    pub(crate) fn detect_all_details(&self) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        for comic in self.comics()? {
            self.set_detected_details(comic.id, &Details::from_path(&comic.path))?;
        }
        transaction.commit()?;
        Ok(())
    }
}

/// Lee las columnas de [`DETAILS`] a partir de la posición `first`.
pub(crate) fn read_details(row: &Row, first: usize) -> rusqlite::Result<Details> {
    Ok(Details {
        series: row.get(first)?,
        volume: row.get(first + 1)?,
        number: row.get(first + 2)?,
        title: row.get(first + 3)?,
        author: row.get(first + 4)?,
        publisher: row.get(first + 5)?,
        genre: row.get(first + 6)?,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use tempfile::TempDir;

    #[test]
    fn shared_data_changes_without_touching_the_rest() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let ids = ["C:/Akira 05.cbz", "C:/Akira 06.cbz"].map(|path| {
            let id = library.add(Path::new(path), path, 10).unwrap().0.id;
            let detected = Details::from_path(Path::new(path));
            library.set_detected_details(id, &detected).unwrap();
            id
        });
        let change = DetailsChange {
            author: Some("Otomo".into()),
            genre: Some(String::new()),
            ..DetailsChange::default()
        };
        library.edit_shared_details(&ids, &change).unwrap();
        for (id, number) in ids.into_iter().zip(["5", "6"]) {
            let comic = library.comic(id).unwrap().unwrap();
            assert_eq!(comic.details.series, "Akira");
            assert_eq!(comic.details.number, number);
            assert_eq!(comic.details.author, "Otomo");
            assert!(comic.edited);
        }
    }

    #[test]
    fn corrections_survive_new_imports_until_discarded() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let path = Path::new("C:/Akira 05.cbz");
        let id = library.add(path, "a", 10).unwrap().0.id;
        let detected = Details::from_path(path);
        library.set_detected_details(id, &detected).unwrap();
        let read = || library.comic(id).unwrap().unwrap();
        assert_eq!((read().details, read().edited), (detected.clone(), false));

        let mine = Details {
            series: "AKIRA".into(),
            author: "Otomo".into(),
            ..detected.clone()
        };
        library.edit_details(id, &mine).unwrap();
        library.set_detected_details(id, &detected).unwrap();
        assert_eq!((read().details, read().edited), (mine, true));

        library.restore_details(id, &detected).unwrap();
        assert_eq!((read().details, read().edited), (detected, false));
    }
}
