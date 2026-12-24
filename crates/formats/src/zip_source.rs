use std::{
    fs::File,
    io::{self, BufReader, Read},
};

use comic_core::natural_cmp;
use zip::{ZipArchive, read::ZipFile, result::ZipError};

use crate::{
    ComicError, ComicSource, PageImage,
    image::{detect_mime, is_page_name},
};

const MAX_ENTRIES: usize = 50_000;
const MAX_PAGE_BYTES: u64 = 128 * 1024 * 1024;

/// Lector de CBZ/ZIP. Guarda el índice y descomprime cada página al pedirla.
pub(crate) struct ZipSource {
    archive: ZipArchive<BufReader<File>>,
    /// Posición de cada página dentro del ZIP, en orden de lectura.
    pages: Vec<usize>,
}

impl ZipSource {
    pub(crate) fn open(file: File) -> Result<Self, ComicError> {
        let archive = ZipArchive::new(BufReader::new(file)).map_err(from_zip_error)?;
        if archive.len() > MAX_ENTRIES {
            return Err(ComicError::TooManyEntries);
        }

        let mut pages: Vec<_> = (0..archive.len())
            .filter_map(|index| Some((index, archive.name_for_index(index)?.ok()?)))
            .filter(|(_, name)| is_page_name(name))
            .collect();
        if pages.is_empty() {
            return Err(ComicError::NoPages);
        }
        pages.sort_by(|(_, a), (_, b)| natural_cmp(a, b));

        let pages = pages.into_iter().map(|(index, _)| index).collect();
        Ok(Self { archive, pages })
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
}

/// Lee hasta `limit` bytes reales. No confía en el tamaño que declara el archivo.
fn read_limited(reader: impl Read, limit: u64) -> Result<Vec<u8>, ComicError> {
    let mut bytes = Vec::new();
    reader
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| match error.kind() {
            // Un CRC incorrecto o datos cortados: el problema es el archivo.
            io::ErrorKind::InvalidData
            | io::ErrorKind::InvalidInput
            | io::ErrorKind::UnexpectedEof
            | io::ErrorKind::Other => ComicError::Damaged,
            _ => ComicError::Io(error),
        })?;
    if bytes.len() as u64 > limit {
        return Err(ComicError::PageTooLarge);
    }
    Ok(bytes)
}

fn from_zip_error(error: ZipError) -> ComicError {
    match error {
        ZipError::Io(error) if error.kind() != io::ErrorKind::UnexpectedEof => error.into(),
        ZipError::UnsupportedArchive(ZipError::PASSWORD_REQUIRED) => ComicError::Encrypted,
        _ => ComicError::Damaged,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stops_reading_past_the_limit() {
        assert_eq!(read_limited(&b"1234"[..], 4).unwrap(), b"1234");
        assert!(matches!(
            read_limited(io::repeat(0), 1024),
            Err(ComicError::PageTooLarge)
        ));
    }
}
