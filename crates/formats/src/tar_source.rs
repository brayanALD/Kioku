use std::{
    fs::File,
    io::{BufReader, Read, Seek, SeekFrom},
};

use comic_core::natural_cmp;
use tar::Archive;

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES, is_info_name},
    image::{detect_mime, is_page_name},
    read::{MAX_ENTRIES, MAX_PAGE_BYTES, from_read_error, read_limited},
};

/// Lector de CBT/TAR. No tiene compresión: basta saber dónde empieza cada página.
pub(crate) struct TarSource {
    file: File,
    pages: Vec<Location>,
    info: Option<Location>,
}

#[derive(Clone, Copy)]
struct Location {
    start: u64,
    size: u64,
}

impl TarSource {
    pub(crate) fn open(file: File) -> Result<Self, ComicError> {
        let mut archive = Archive::new(BufReader::new(file));
        let mut pages = Vec::new();
        let mut info = None;
        for (count, entry) in archive
            .entries_with_seek()
            .map_err(from_read_error)?
            .enumerate()
        {
            if count >= MAX_ENTRIES {
                return Err(ComicError::TooManyEntries);
            }
            let entry = entry.map_err(from_read_error)?;
            let name = String::from_utf8_lossy(&entry.path_bytes()).into_owned();
            if !entry.header().entry_type().is_file() {
                continue;
            }
            let location = Location {
                start: entry.raw_file_position(),
                size: entry.size(),
            };
            if is_page_name(&name) {
                pages.push((name, location));
            } else if is_info_name(&name) {
                info = info.or(Some(location));
            }
        }
        if pages.is_empty() {
            return Err(ComicError::NoPages);
        }
        pages.sort_by(|(a, _), (b, _)| natural_cmp(a, b));
        Ok(Self {
            pages: pages.into_iter().map(|(_, location)| location).collect(),
            info,
            file: archive.into_inner().into_inner(),
        })
    }

    fn page(&self, index: usize) -> Result<Location, ComicError> {
        self.pages
            .get(index)
            .copied()
            .ok_or(ComicError::PageOutOfRange)
    }

    /// Lee los primeros `limit` bytes de una entrada, o toda si es más corta.
    fn read(&mut self, location: Location, limit: u64) -> Result<Vec<u8>, ComicError> {
        let Location { start, size } = location;
        let expected = size.min(limit);
        self.file.seek(SeekFrom::Start(start))?;
        let bytes = read_limited((&self.file).take(expected), expected)?;
        if bytes.len() as u64 != expected {
            return Err(ComicError::Damaged);
        }
        Ok(bytes)
    }
}

impl ComicSource for TarSource {
    fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let page = self.page(index)?;
        if page.size > MAX_PAGE_BYTES {
            return Err(ComicError::PageTooLarge);
        }
        let bytes = self.read(page, MAX_PAGE_BYTES)?;
        let mime = detect_mime(&bytes).ok_or(ComicError::InvalidImage)?;
        Ok(PageImage { mime, bytes })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        self.read(self.page(index)?, limit)
    }

    fn info(&mut self) -> Option<ComicInfo> {
        let bytes = self.read(self.info?, MAX_INFO_BYTES).ok()?;
        comic_info::parse(&bytes)
    }
}
