use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// Archivos encontrados y carpetas que no se pudieron leer.
#[derive(Debug, Default)]
pub struct ScanResult {
    pub files: Vec<PathBuf>,
    pub unreadable: Vec<(PathBuf, io::Error)>,
}

/// Recorre una carpeta y sus subcarpetas buscando los archivos que `accept` admita.
///
/// No sigue enlaces, para no salir de la carpeta ni entrar en bucles.
/// `cancelled` permite detener un recorrido largo.
pub fn scan_folder(
    root: &Path,
    accept: impl Fn(&Path) -> bool,
    cancelled: impl Fn() -> bool,
) -> ScanResult {
    let mut result = ScanResult::default();
    let mut pending = vec![root.to_path_buf()];
    while let Some(folder) = pending.pop() {
        if cancelled() {
            break;
        }
        let entries = match fs::read_dir(&folder) {
            Ok(entries) => entries,
            Err(error) => {
                result.unreadable.push((folder, error));
                continue;
            }
        };
        for entry in entries {
            match entry.and_then(|entry| Ok((entry.path(), entry.file_type()?))) {
                Ok((path, kind)) if kind.is_dir() => pending.push(path),
                Ok((path, kind)) if kind.is_file() && accept(&path) => result.files.push(path),
                Ok(_) => {}
                Err(error) => result.unreadable.push((folder.clone(), error)),
            }
        }
    }
    result.files.sort();
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn is_cbz(path: &Path) -> bool {
        path.extension().is_some_and(|extension| extension == "cbz")
    }

    #[test]
    fn finds_comics_in_nested_folders() {
        let dir = TempDir::new().unwrap();
        let nested = dir.path().join("Manga/Serie Ñ");
        fs::create_dir_all(&nested).unwrap();
        fs::create_dir(dir.path().join("carpeta.cbz")).unwrap();
        for name in ["1.cbz", "nota.txt", "Manga/Serie Ñ/2.cbz"] {
            fs::write(dir.path().join(name), "").unwrap();
        }
        let result = scan_folder(dir.path(), is_cbz, || false);
        assert_eq!(
            result.files,
            [dir.path().join("1.cbz"), nested.join("2.cbz")]
        );
        assert!(result.unreadable.is_empty());
        assert!(scan_folder(dir.path(), is_cbz, || true).files.is_empty());
    }

    #[test]
    fn reports_folders_it_cannot_read() {
        let dir = TempDir::new().unwrap();
        let result = scan_folder(&dir.path().join("no existe"), is_cbz, || false);
        assert_eq!(result.unreadable.len(), 1);
    }
}
