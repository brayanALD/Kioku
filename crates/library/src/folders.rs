//! Carpetas que se revisan a petición, archivos que faltan y archivos que se quitaron.

use std::{
    collections::HashSet,
    path::{Path, PathBuf},
};

use rusqlite::params;

use crate::{Library, LibraryError, path_text};

/// Carpeta en la que buscar cómics nuevos.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Folder {
    pub id: i64,
    pub path: PathBuf,
    /// Última revisión completa, en segundos desde 1970.
    pub checked_at: Option<i64>,
}

impl Library {
    pub fn folders(&self) -> Result<Vec<Folder>, LibraryError> {
        let folders = self
            .connection
            .prepare_cached("SELECT id, path, checked_at FROM folders ORDER BY path")?
            .query_map([], |row| {
                Ok(Folder {
                    id: row.get(0)?,
                    path: PathBuf::from(row.get::<_, String>(1)?),
                    checked_at: row.get(2)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(folders)
    }

    /// Recuerda una carpeta recién revisada. Si ya está dentro de otra no hace falta, y si
    /// contiene a otras, las sustituye.
    pub fn remember_folder(&self, path: &Path) -> Result<(), LibraryError> {
        let text = path_text(path)?;
        let transaction = self.connection.unchecked_transaction()?;
        let known = self.folders()?;
        if known.iter().any(|folder| is_inside(path, &folder.path)) {
            self.connection.execute(
                "UPDATE folders SET checked_at = unixepoch() WHERE path = ?1",
                [text],
            )?;
        } else {
            for folder in known.iter().filter(|folder| is_inside(&folder.path, path)) {
                self.forget_folder(folder.id)?;
            }
            self.connection.execute(
                "INSERT INTO folders (path, checked_at) VALUES (?1, unixepoch())",
                [text],
            )?;
        }
        transaction.commit()?;
        Ok(())
    }

    /// Deja de revisar una carpeta. Sus cómics siguen en la biblioteca.
    pub fn forget_folder(&self, id: i64) -> Result<(), LibraryError> {
        self.connection
            .execute("DELETE FROM folders WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Una carpeta está ahora en otro sitio: lo que se quitó de ella sigue quitado allí.
    pub fn folder_moved(&self, id: i64, to: &Path) -> Result<(), LibraryError> {
        let Some(from) = self.folders()?.into_iter().find(|folder| folder.id == id) else {
            return Ok(());
        };
        let transaction = self.connection.unchecked_transaction()?;
        for file in self.removed_files()? {
            if let Ok(rest) = file.strip_prefix(&from.path) {
                self.connection.execute(
                    "UPDATE OR REPLACE removed_files SET path = ?2 WHERE path = ?1",
                    [path_text(&file)?, path_text(&to.join(rest))?],
                )?;
            }
        }
        self.forget_folder(id)?;
        transaction.commit()?;
        Ok(())
    }

    /// Archivos que alguien quitó de la biblioteca.
    pub fn removed_files(&self) -> Result<HashSet<PathBuf>, LibraryError> {
        let files = self
            .connection
            .prepare_cached("SELECT path FROM removed_files")?
            .query_map([], |row| row.get::<_, String>(0).map(PathBuf::from))?
            .collect::<Result<_, _>>()?;
        Ok(files)
    }

    /// Anota qué archivos faltan y cuáles han vuelto. No cambia nada más de sus fichas.
    pub fn set_lost(&self, changes: &[(i64, bool)]) -> Result<(), LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        let mut statement = self
            .connection
            .prepare_cached("UPDATE comics SET lost = ?2 WHERE id = ?1")?;
        for (id, lost) in changes {
            statement.execute(params![id, lost])?;
        }
        drop(statement);
        transaction.commit()?;
        Ok(())
    }
}

/// Una carpeta contiene a otra, o es la misma. En Windows no importan las mayúsculas.
pub(crate) fn is_inside(path: &Path, folder: &Path) -> bool {
    path_key(path).starts_with(path_key(folder))
}

/// Forma de una ruta que sirve para compararla con otra.
pub fn path_key(path: &Path) -> PathBuf {
    if cfg!(windows) {
        PathBuf::from(path.to_string_lossy().to_lowercase())
    } else {
        path.to_path_buf()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn library(dir: &TempDir) -> Library {
        Library::open(&dir.path().join("kioku.db")).unwrap()
    }

    #[test]
    fn nested_folders_are_not_checked_twice() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let paths = || -> Vec<_> {
            let folders = library.folders().unwrap();
            folders.into_iter().map(|folder| folder.path).collect()
        };
        library
            .remember_folder(Path::new("C:/Manga/Akira"))
            .unwrap();
        library.remember_folder(Path::new("C:/Mangas")).unwrap();
        library.remember_folder(Path::new("C:/Manga")).unwrap();
        library
            .remember_folder(Path::new("C:/Manga/Gantz"))
            .unwrap();
        library.remember_folder(Path::new("C:/Manga")).unwrap();
        assert_eq!(paths(), [Path::new("C:/Manga"), Path::new("C:/Mangas")]);

        let id = library.folders().unwrap()[0].id;
        library.forget_folder(id).unwrap();
        assert_eq!(paths(), [Path::new("C:/Mangas")]);
    }

    #[test]
    fn a_removed_comic_is_remembered_until_someone_adds_it_again() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let path = Path::new("C:/a.cbz");
        let id = library.add(path, "a", 5).unwrap().0.id;
        library.remove(&[id]).unwrap();
        assert!(library.removed_files().unwrap().contains(path));
        library.add(path, "a", 5).unwrap();
        assert!(library.removed_files().unwrap().is_empty());
    }

    #[test]
    fn what_was_removed_from_a_folder_stays_removed_when_it_moves() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        library.remember_folder(Path::new("C:/Cómics")).unwrap();
        for path in ["C:/Cómics/serie/a.cbz", "C:/otro.cbz"] {
            let id = library.add(Path::new(path), path, 5).unwrap().0.id;
            library.remove(&[id]).unwrap();
        }
        let id = library.folders().unwrap()[0].id;
        library.folder_moved(id, Path::new("D:/Nuevo")).unwrap();
        assert!(library.folders().unwrap().is_empty());
        let removed = library.removed_files().unwrap();
        assert!(removed.contains(Path::new("D:/Nuevo/serie/a.cbz")));
        assert!(removed.contains(Path::new("C:/otro.cbz")) && removed.len() == 2);
    }

    #[test]
    fn a_lost_comic_stops_being_lost_when_it_is_read_again() {
        let dir = TempDir::new().unwrap();
        let library = library(&dir);
        let path = Path::new("C:/a.cbz");
        let id = library.add(path, "a", 5).unwrap().0.id;
        let lost = || library.comic(id).unwrap().unwrap().lost;
        library.set_lost(&[(id, true)]).unwrap();
        assert!(lost());
        library.add(path, "a", 5).unwrap();
        assert!(!lost());
        library.set_lost(&[(id, true)]).unwrap();
        library.relocate(id, Path::new("C:/b.cbz"), "a", 5).unwrap();
        assert!(!lost());
    }
}
