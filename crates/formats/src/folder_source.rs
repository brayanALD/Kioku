use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
};

use comic_core::natural_cmp;

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES},
    image::{detect_mime, is_page_name},
    is_supported,
    read::{MAX_ENTRIES, MAX_PAGE_BYTES, read_limited},
};

/// Con menos imágenes, lo normal es que sean portadas sueltas u otra cosa.
const MIN_PAGES: usize = 3;

/// Lector de carpetas de imágenes. No entra en las subcarpetas.
pub(crate) struct FolderSource {
    pages: Vec<PathBuf>,
    folder: PathBuf,
}

impl FolderSource {
    pub(crate) fn open(folder: &Path) -> Result<Self, ComicError> {
        let pages = folder_pages(folder)?;
        if pages.is_empty() {
            return Err(ComicError::NoPages);
        }
        Ok(Self {
            pages,
            folder: folder.to_path_buf(),
        })
    }

    fn file(&self, index: usize) -> Result<File, ComicError> {
        let path = self.pages.get(index).ok_or(ComicError::PageOutOfRange)?;
        Ok(File::open(path)?)
    }
}

impl ComicSource for FolderSource {
    fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let bytes = read_limited(self.file(index)?, MAX_PAGE_BYTES)?;
        let mime = detect_mime(&bytes).ok_or(ComicError::InvalidImage)?;
        Ok(PageImage { mime, bytes })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        read_limited(self.file(index)?.take(limit), limit)
    }

    fn info(&mut self) -> Option<ComicInfo> {
        let file = File::open(self.folder.join("ComicInfo.xml")).ok()?;
        comic_info::parse(&read_limited(file, MAX_INFO_BYTES).ok()?)
    }
}

/// Imágenes de una carpeta, en orden de lectura. No sigue enlaces.
pub fn folder_pages(folder: &Path) -> Result<Vec<PathBuf>, ComicError> {
    let mut pages = Vec::new();
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if entry.file_type()?.is_file() && is_page_name(&name) {
            if pages.len() >= MAX_ENTRIES {
                return Err(ComicError::TooManyEntries);
            }
            pages.push((name, entry.path()));
        }
    }
    pages.sort_by(|(a, _), (b, _)| natural_cmp(a, b));
    Ok(pages.into_iter().map(|(_, path)| path).collect())
}

/// Decide, a partir de los archivos de una carpeta, si toda ella es un cómic.
///
/// Las imágenes deben ser mayoría, y no puede haber cómics al lado: en ese caso
/// serían sus portadas.
pub fn is_comic_folder(files: &[PathBuf]) -> bool {
    let pages = files
        .iter()
        .filter_map(|path| path.file_name())
        .filter(|name| is_page_name(&name.to_string_lossy()))
        .count();
    pages >= MIN_PAGES && pages * 2 > files.len() && !files.iter().any(|path| is_supported(path))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_folders_that_are_a_comic() {
        let is_comic =
            |names: &[&str]| is_comic_folder(&names.iter().map(PathBuf::from).collect::<Vec<_>>());
        assert!(is_comic(&["1.jpg", "2.png", "3.webp", "Thumbs.db"]));
        assert!(!is_comic(&["portada.jpg", "contra.jpg"]));
        assert!(!is_comic(&["1.jpg", "2.jpg", "3.jpg", "Tomo 1.cbz"]));
        assert!(!is_comic(&[
            "1.png", "2.png", "3.png", "a.rs", "b.rs", "c.rs"
        ]));
        assert!(!is_comic(&[]));
    }
}
