use std::{
    fs::File,
    io::{self, BufReader, Read},
};

use comic_core::natural_cmp;
use zip::{ZipArchive, read::ZipFile, result::ZipError};

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES, is_info_name},
    image::{detect_mime, is_page_name},
    read::{MAX_ENTRIES, MAX_PAGE_BYTES, read_limited},
};

/// Lector de CBZ/ZIP. Guarda el índice y descomprime cada página al pedirla.
pub(crate) struct ZipSource {
    archive: ZipArchive<BufReader<File>>,
    /// Posición de cada página dentro del ZIP, en orden de lectura.
    pages: Vec<usize>,
    info: Option<usize>,
}

impl ZipSource {
    pub(crate) fn open(file: File) -> Result<Self, ComicError> {
        let archive = ZipArchive::new(BufReader::new(file)).map_err(from_zip_error)?;
        if archive.len() > MAX_ENTRIES {
            return Err(ComicError::TooManyEntries);
        }

        let info = (0..archive.len()).find(|&index| {
            let name = archive.name_for_index(index);
            name.is_some_and(|name| name.is_ok_and(|name| is_info_name(&name)))
        });
        let mut pages: Vec<_> = (0..archive.len())
            .filter_map(|index| Some((index, archive.name_for_index(index)?.ok()?)))
            .filter(|(_, name)| is_page_name(name))
            .collect();
        if pages.is_empty() {
            return Err(ComicError::NoPages);
        }
        pages.sort_by(|(_, a), (_, b)| natural_cmp(a, b));

        let pages = pages.into_iter().map(|(index, _)| index).collect();
        Ok(Self {
            archive,
            pages,
            info,
        })
    }

    fn entry(&mut self, index: usize) -> Result<ZipFile<'_, BufReader<File>>, ComicError> {
        let entry = *self.pages.get(index).ok_or(ComicError::PageOutOfRange)?;
        self.archive.by_index(entry).map_err(from_zip_error)
    }
}

impl ComicSource for ZipSource {
    fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let bytes = read_limited(self.entry(index)?, MAX_PAGE_BYTES)?;
        let mime = detect_mime(&bytes).ok_or(ComicError::InvalidImage)?;
        Ok(PageImage { mime, bytes })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        read_limited(self.entry(index)?.take(limit), limit)
    }

    fn info(&mut self) -> Option<ComicInfo> {
        let entry = self.archive.by_index(self.info?).ok()?;
        comic_info::parse(&read_limited(entry, MAX_INFO_BYTES).ok()?)
    }
}

fn from_zip_error(error: ZipError) -> ComicError {
    match error {
        ZipError::Io(error) if error.kind() != io::ErrorKind::UnexpectedEof => error.into(),
        ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => ComicError::Encrypted,
        _ => ComicError::Damaged,
    }
}
