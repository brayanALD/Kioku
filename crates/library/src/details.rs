//! Datos descriptivos de cada cómic: los detectados y los corregidos a mano.

use comic_core::Details;
use rusqlite::{Row, params};

use crate::{Library, LibraryError};

pub(crate) const DETAILS: &str = "series, volume, number, title, author, publisher, genre";

impl Library {
    /// Guarda datos detectados. No toca los cómics corregidos a mano.
    pub fn set_detected_details(&self, id: i64, details: &Details) -> Result<(), LibraryError> {
        self.write_details(id, details, "edited = 0", false)
    }

    /// Guarda la corrección de una persona, que ya no se sobrescribe al importar.
    pub fn edit_details(&self, id: i64, details: &Details) -> Result<(), LibraryError> {
        self.write_details(id, details, "1", true)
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
