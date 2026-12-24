use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// Cómics encontrados y carpetas que no se pudieron leer.
#[derive(Debug, Default)]
pub struct ScanResult {
    /// Archivos, y carpetas que son un cómic en sí mismas.
    pub comics: Vec<PathBuf>,
    pub unreadable: Vec<(PathBuf, io::Error)>,
}

/// Recorre una carpeta y sus subcarpetas buscando los archivos que `is_comic`
/// admita. Con los archivos de cada carpeta, `is_comic_folder` decide si toda ella
/// es un cómic.
///
/// No sigue enlaces, para no salir de la carpeta ni entrar en bucles.
/// `cancelled` permite detener un recorrido largo.
pub fn scan_folder(
    root: &Path,
    is_comic: impl Fn(&Path) -> bool,
    is_comic_folder: impl Fn(&[PathBuf]) -> bool,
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
        let mut files = Vec::new();
        for entry in entries {
            match entry.and_then(|entry| Ok((entry.path(), entry.file_type()?))) {
                Ok((path, kind)) if kind.is_dir() => pending.push(path),
                Ok((path, kind)) if kind.is_file() => files.push(path),
                Ok(_) => {}
                Err(error) => result.unreadable.push((folder.clone(), error)),
            }
        }
        if is_comic_folder(&files) {
            result.comics.push(folder);
        } else {
            result
                .comics
                .extend(files.into_iter().filter(|path| is_comic(path)));
        }
    }
    result.comics.sort();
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
        let images = dir.path().join("Capítulo 1");
        fs::create_dir_all(&nested).unwrap();
        fs::create_dir(&images).unwrap();
        fs::create_dir(dir.path().join("carpeta.cbz")).unwrap();
        for name in [
            "1.cbz",
            "nota.txt",
            "Manga/Serie Ñ/2.cbz",
            "Capítulo 1/1.jpg",
        ] {
            fs::write(dir.path().join(name), "").unwrap();
        }
        let only_images = |files: &[PathBuf]| files == [images.join("1.jpg")];
        let result = scan_folder(dir.path(), is_cbz, only_images, || false);
        assert_eq!(
            result.comics,
            [
                dir.path().join("1.cbz"),
                images.clone(),
                nested.join("2.cbz")
            ]
        );
        assert!(result.unreadable.is_empty());
        let cancelled = scan_folder(dir.path(), is_cbz, only_images, || true);
        assert!(cancelled.comics.is_empty());
    }

    #[test]
    fn reports_folders_it_cannot_read() {
        let dir = TempDir::new().unwrap();
        let result = scan_folder(&dir.path().join("no existe"), is_cbz, |_| false, || false);
        assert_eq!(result.unreadable.len(), 1);
    }
}
