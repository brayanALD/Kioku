//! Preferencias de lectura de cada cómic y sus marcadores.

use rusqlite::{OptionalExtension, Row, params};

use crate::{Library, LibraryError};

/// Cómo se ven las páginas: de una en una, por parejas, como un libro abierto o seguidas en
/// una tira vertical.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PageView {
    Single,
    Double,
    Book,
    Strip,
}

impl PageView {
    fn name(self) -> &'static str {
        match self {
            Self::Single => "single",
            Self::Double => "double",
            Self::Book => "book",
            Self::Strip => "strip",
        }
    }

    /// Un nombre desconocido equivale a no haber elegido nada.
    fn from_name(name: &str) -> Option<Self> {
        [Self::Single, Self::Double, Self::Book, Self::Strip]
            .into_iter()
            .find(|view| view.name() == name)
    }
}

/// Cómo se muestran las páginas de un cómic.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadingMode {
    /// `Some(true)` es el modo manga: se avanza hacia la izquierda. `None` si nadie lo ha
    /// decidido ni el archivo lo dice: la interfaz usa el sentido preferido.
    pub right_to_left: Option<bool>,
    /// `None` si aún no se ha elegido: la interfaz usa la vista preferida.
    pub view: Option<PageView>,
    /// Por parejas, la primera va sola, como la portada de un tomo impreso.
    pub first_alone: bool,
    /// Los márgenes vacíos no se dibujan. El archivo no cambia.
    pub trim: bool,
}

impl Default for ReadingMode {
    fn default() -> Self {
        Self {
            right_to_left: None,
            view: None,
            first_alone: true,
            trim: false,
        }
    }
}

impl Library {
    /// Modo elegido para un cómic o, si aún no tiene, lo que dice su propio archivo.
    ///
    /// Nunca se mira a los demás: en una misma carpeta pueden convivir manga y cómic
    /// occidental.
    pub fn reading_mode(&self, id: i64) -> Result<ReadingMode, LibraryError> {
        let mode = self
            .connection
            .query_row(
                "SELECT right_to_left, page_view, first_alone, detected_rtl, trim_margins
                 FROM comics WHERE id = ?1",
                [id],
                read_mode,
            )
            .optional()?;
        Ok(mode.unwrap_or_default())
    }

    /// Guarda el modo elegido para uno o varios cómics, como los de una serie.
    pub fn set_reading_mode(&self, ids: &[i64], mode: ReadingMode) -> Result<(), LibraryError> {
        self.for_each(
            ids,
            "UPDATE comics SET right_to_left = ?2, page_view = ?3, first_alone = ?4,
                 trim_margins = ?5
             WHERE id = ?1",
            &[
                &mode.right_to_left,
                &mode.view.map(PageView::name),
                &mode.first_alone,
                &mode.trim,
            ],
        )
    }

    /// Cambia solo el sentido de varios cómics. Los que aún no tenían vista siguen sin ella.
    /// Con `None`, vuelve a no haberlo elegido nadie.
    pub fn set_direction(
        &self,
        ids: &[i64],
        right_to_left: Option<bool>,
    ) -> Result<(), LibraryError> {
        self.for_each(
            ids,
            "UPDATE comics SET right_to_left = ?2, first_alone = COALESCE(first_alone, 1)
             WHERE id = ?1",
            &[&right_to_left],
        )
    }

    /// Anota si el archivo dice que es un manga. No cambia lo que alguien haya elegido.
    pub fn set_detected_manga(&self, id: i64, manga: bool) -> Result<(), LibraryError> {
        self.connection.execute(
            "UPDATE comics SET detected_rtl = ?2 WHERE id = ?1",
            params![id, manga],
        )?;
        Ok(())
    }

    /// Páginas marcadas, en orden. Omite las que ya no existan en el archivo.
    pub fn bookmarks(&self, id: i64) -> Result<Vec<usize>, LibraryError> {
        let mut statement = self.connection.prepare_cached(
            "SELECT bookmarks.page FROM bookmarks JOIN comics ON comics.id = comic_id
             WHERE comic_id = ?1 AND bookmarks.page < page_count ORDER BY bookmarks.page",
        )?;
        let pages = statement
            .query_map([id], |row| Ok(row.get::<_, u32>(0)? as usize))?
            .collect::<Result<_, _>>()?;
        Ok(pages)
    }

    pub fn set_bookmark(&self, id: i64, page: usize, marked: bool) -> Result<(), LibraryError> {
        let statement = if marked {
            "INSERT OR IGNORE INTO bookmarks (comic_id, page) VALUES (?1, ?2)"
        } else {
            "DELETE FROM bookmarks WHERE comic_id = ?1 AND page = ?2"
        };
        self.connection
            .execute(statement, params![id, page as i64])?;
        Ok(())
    }
}

fn read_mode(row: &Row) -> rusqlite::Result<ReadingMode> {
    // Sin sentido guardado, nadie ha elegido nada para este cómic.
    let Some(right_to_left) = row.get(0)? else {
        let detected: bool = row.get(3)?;
        return Ok(ReadingMode {
            right_to_left: detected.then_some(true),
            ..ReadingMode::default()
        });
    };
    let view: Option<String> = row.get(1)?;
    Ok(ReadingMode {
        right_to_left: Some(right_to_left),
        view: view.as_deref().and_then(PageView::from_name),
        first_alone: row.get(2)?,
        trim: row.get(4)?,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::testing::at;
    use tempfile::TempDir;

    #[test]
    fn a_manga_does_not_change_the_other_comics_of_its_folder() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let add = |path: &str| library.add(Path::new(path), path, 10).unwrap().0.id;
        let (manga, pdf, cbt) = (
            add("C:/Descargas/manga.cbz"),
            add("C:/Descargas/occidental.pdf"),
            add("C:/Descargas/otro.cbt"),
        );
        let mode = |id| library.reading_mode(id).unwrap();
        library.set_detected_manga(manga, true).unwrap();
        library.save_progress(manga, at(1)).unwrap();
        assert_eq!(mode(manga).right_to_left, Some(true));
        assert_eq!(mode(pdf), ReadingMode::default());
        assert_eq!(mode(cbt), ReadingMode::default());

        // Elegir algo en uno, aunque sea lo último leído, tampoco toca a los demás.
        let chosen = ReadingMode {
            right_to_left: Some(true),
            view: Some(PageView::Book),
            first_alone: false,
            trim: true,
        };
        library.set_reading_mode(&[pdf], chosen).unwrap();
        library.save_progress(pdf, at(1)).unwrap();
        assert_eq!(mode(pdf), chosen);
        assert_eq!(mode(cbt), ReadingMode::default());
    }

    #[test]
    fn the_direction_of_several_comics_changes_without_touching_their_view() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let add = |path: &str| library.add(Path::new(path), path, 10).unwrap().0.id;
        let (fresh, book) = (add("C:/1.cbz"), add("C:/2.cbz"));
        let mode = ReadingMode {
            right_to_left: Some(false),
            view: Some(PageView::Book),
            first_alone: false,
            trim: true,
        };
        library.set_reading_mode(&[book], mode).unwrap();
        let known = || -> Vec<bool> {
            let comics = library.comics().unwrap();
            comics.iter().map(|comic| comic.direction_known).collect()
        };
        assert_eq!(known(), [false, true]);
        library.set_direction(&[fresh, book], Some(true)).unwrap();
        assert_eq!(known(), [true, true]);
        let right_to_left = |mode| ReadingMode {
            right_to_left: Some(true),
            ..mode
        };
        assert_eq!(
            library.reading_mode(fresh).unwrap(),
            right_to_left(ReadingMode::default())
        );
        assert_eq!(library.reading_mode(book).unwrap(), right_to_left(mode));
        assert!(library.comics().unwrap().iter().all(|comic| comic.manga));

        library.set_direction(&[fresh], None).unwrap();
        assert_eq!(known(), [false, true]);
        assert_eq!(
            library.reading_mode(fresh).unwrap(),
            ReadingMode::default(),
            "deshacer lo deja como si nadie hubiera elegido"
        );
    }

    #[test]
    fn what_a_person_chooses_wins_over_what_the_file_says() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let add = |path: &str| library.add(Path::new(path), path, 10).unwrap().0.id;
        let (first, second) = (add("C:/1.cbz"), add("C:/2.cbz"));
        let western = ReadingMode {
            right_to_left: Some(false),
            view: Some(PageView::Single),
            ..ReadingMode::default()
        };
        for id in [first, second] {
            library.set_detected_manga(id, true).unwrap();
        }
        library.set_reading_mode(&[first, second], western).unwrap();
        // Volver a importar los detecta otra vez.
        library.set_detected_manga(first, true).unwrap();
        assert_eq!(library.reading_mode(first).unwrap(), western);
        assert_eq!(library.reading_mode(second).unwrap(), western);
    }

    #[test]
    fn bookmarks_are_ordered_and_leave_with_the_comic() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let path = Path::new("C:/a.cbz");
        let id = library.add(path, "a", 10).unwrap().0.id;
        for page in [7, 2, 7, 9] {
            library.set_bookmark(id, page, true).unwrap();
        }
        library.set_bookmark(id, 2, false).unwrap();
        assert_eq!(library.bookmarks(id).unwrap(), [7, 9]);
        library.add(path, "b", 8).unwrap();
        assert_eq!(library.bookmarks(id).unwrap(), [7]);

        library.remove(&[id]).unwrap();
        let left: i64 = library
            .connection
            .query_row("SELECT COUNT(*) FROM bookmarks", [], |row| row.get(0))
            .unwrap();
        assert_eq!(left, 0);
    }
}
