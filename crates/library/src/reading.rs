//! Preferencias de lectura de cada cómic y sus marcadores.

use std::path::PathBuf;

use rusqlite::{OptionalExtension, Row, params};

use crate::{Library, LibraryError};

/// Cómo se ven las páginas: de una en una, por parejas o como un libro abierto.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PageView {
    Single,
    Double,
    Book,
}

impl PageView {
    fn name(self) -> &'static str {
        match self {
            Self::Single => "single",
            Self::Double => "double",
            Self::Book => "book",
        }
    }

    /// Un nombre desconocido equivale a no haber elegido nada.
    fn from_name(name: &str) -> Option<Self> {
        [Self::Single, Self::Double, Self::Book]
            .into_iter()
            .find(|view| view.name() == name)
    }
}

/// Cómo se muestran las páginas de un cómic.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReadingMode {
    /// Modo manga: se avanza hacia la izquierda.
    pub right_to_left: bool,
    /// `None` si aún no se ha elegido: la interfaz usa la vista preferida.
    pub view: Option<PageView>,
    /// Por parejas, la primera va sola, como la portada de un tomo impreso.
    pub first_alone: bool,
}

impl Default for ReadingMode {
    fn default() -> Self {
        Self {
            right_to_left: false,
            view: None,
            first_alone: true,
        }
    }
}

const MODE: &str = "right_to_left, page_view, first_alone";

impl Library {
    /// Modo elegido para un cómic. Si aún no tiene, usa el del último que se leyó
    /// en su misma carpeta: los tomos de una serie suelen compartirla.
    pub fn reading_mode(&self, id: i64) -> Result<ReadingMode, LibraryError> {
        let own = self
            .connection
            .query_row(
                &format!("SELECT {MODE} FROM comics WHERE id = ?1 AND right_to_left IS NOT NULL"),
                [id],
                |row| read_mode(row, 0),
            )
            .optional()?;
        if let Some(mode) = own {
            return Ok(mode);
        }
        let Some(comic) = self.comic(id)? else {
            return Ok(ReadingMode::default());
        };
        let mut statement = self.connection.prepare_cached(&format!(
            "SELECT path, {MODE} FROM comics
             WHERE right_to_left IS NOT NULL ORDER BY read_order DESC"
        ))?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            let path = PathBuf::from(row.get::<_, String>(0)?);
            if path.parent() == comic.path.parent() {
                return Ok(read_mode(row, 1)?);
            }
        }
        Ok(ReadingMode::default())
    }

    pub fn set_reading_mode(&self, id: i64, mode: ReadingMode) -> Result<(), LibraryError> {
        self.connection.execute(
            "UPDATE comics SET right_to_left = ?2, page_view = ?3, first_alone = ?4
             WHERE id = ?1",
            params![
                id,
                mode.right_to_left,
                mode.view.map(PageView::name),
                mode.first_alone
            ],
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

fn read_mode(row: &Row, first: usize) -> rusqlite::Result<ReadingMode> {
    let view: Option<String> = row.get(first + 1)?;
    Ok(ReadingMode {
        right_to_left: row.get(first)?,
        view: view.as_deref().and_then(PageView::from_name),
        first_alone: row.get(first + 2)?,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use tempfile::TempDir;

    #[test]
    fn new_volumes_inherit_the_mode_of_their_folder() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let add = |path: &str| library.add(Path::new(path), path, 10).unwrap().0.id;
        let (first, second, other) = (
            add("C:/manga/1.cbz"),
            add("C:/manga/2.cbz"),
            add("C:/otros/1.cbz"),
        );
        let manga = ReadingMode {
            right_to_left: true,
            view: Some(PageView::Book),
            first_alone: false,
        };
        library.set_reading_mode(first, manga).unwrap();
        library.save_progress(first, 1).unwrap();

        assert_eq!(library.reading_mode(second).unwrap(), manga);
        assert_eq!(library.reading_mode(other).unwrap(), ReadingMode::default());
        library
            .set_reading_mode(second, ReadingMode::default())
            .unwrap();
        assert_eq!(
            library.reading_mode(second).unwrap(),
            ReadingMode::default()
        );
        assert_eq!(library.reading_mode(first).unwrap(), manga);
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

        library.remove(id).unwrap();
        let left: i64 = library
            .connection
            .query_row("SELECT COUNT(*) FROM bookmarks", [], |row| row.get(0))
            .unwrap();
        assert_eq!(left, 0);
    }
}
