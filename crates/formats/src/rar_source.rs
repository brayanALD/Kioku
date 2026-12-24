use std::{
    fs::File,
    io::{self, Read},
};

use comic_core::natural_cmp;
use rars::{Archive, ArchiveReadOptions, ArchiveReader, Error, ErrorKind};

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES, is_info_name},
    guard,
    image::{detect_mime, is_page_name},
    read::{MAX_ENTRIES, MAX_PAGE_BYTES},
    solid::{SolidReader, Stream, Target},
};

/// Memoria que un RAR puede exigir para descomprimirse.
const MAX_DICTIONARY_BYTES: u64 = 256 * 1024 * 1024;
const MAX_WORKSPACE_BYTES: u64 = 400 * 1024 * 1024;

/// Lector de CBR/RAR. Descomprime cada página al pedirla.
pub(crate) struct RarSource {
    archive: Archive,
    /// Posición de cada página dentro del RAR, en orden de lectura.
    pages: Vec<usize>,
    info: Option<usize>,
    /// Solo en los RAR sólidos, cuyas páginas dependen de las anteriores.
    solid: Option<SolidReader>,
}

impl RarSource {
    pub(crate) fn open(file: File) -> Result<Self, ComicError> {
        guard(|| {
            let archive =
                ArchiveReader::read_reader_with_options(file, options()).map_err(from_rar_error)?;
            if archive.is_volume() {
                return Err(ComicError::MultiVolume);
            }
            // Mejor avisar que mostrar como completo un cómic al que le faltan páginas.
            if archive.truncation().is_some() {
                return Err(ComicError::Damaged);
            }

            let mut encrypted = false;
            let mut pages = Vec::new();
            let mut info = None;
            for (index, member) in archive.members().enumerate() {
                let raw_name = member.decoded_name(None).unwrap_or_default();
                let name = String::from_utf8_lossy(&raw_name).into_owned();
                if info.is_none() && !member.meta.is_encrypted && is_info_name(&name) {
                    info = Some(index);
                }
                if member.meta.has_payload() && is_page_name(&name) {
                    encrypted |= member.meta.is_encrypted;
                    pages.push((index, name));
                }
            }
            if pages.is_empty() {
                return Err(ComicError::NoPages);
            }
            if encrypted {
                return Err(ComicError::Encrypted);
            }
            pages.sort_by(|(_, a), (_, b)| natural_cmp(a, b));

            let solid = archive.is_solid().then(SolidReader::new);
            Ok(Self {
                pages: pages.into_iter().map(|(index, _)| index).collect(),
                archive,
                info,
                solid,
            })
        })
    }

    fn member(&self, index: usize) -> Result<usize, ComicError> {
        self.pages
            .get(index)
            .copied()
            .ok_or(ComicError::PageOutOfRange)
    }
}

impl ComicSource for RarSource {
    fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let member = self.member(index)?;
        let bytes = guard(|| match &mut self.solid {
            Some(solid) => solid.pages.read(target(&self.pages, member), || {
                stream(&self.archive, &self.pages)
            }),
            None => self
                .archive
                .read_member_at_with_options(member, options())
                .map_err(from_rar_error)?
                .ok_or(ComicError::Damaged),
        })?;
        let mime = detect_mime(&bytes).ok_or(ComicError::InvalidImage)?;
        Ok(PageImage { mime, bytes })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        let member = self.member(index)?;
        guard(|| match &mut self.solid {
            Some(solid) => {
                let mut bytes = solid.sizes.read(target(&self.pages, member), || {
                    stream(&self.archive, &self.pages)
                })?;
                bytes.truncate(usize::try_from(limit).unwrap_or(usize::MAX));
                Ok(bytes)
            }
            None => {
                // Sin búfer se descomprime por tramos y no hace falta leerla entera.
                let by_chunks = options().with_max_rar50_buffered_member_bytes(0);
                let page = self
                    .archive
                    .open_member(member, by_chunks)
                    .map_err(from_rar_error)?;
                let mut start = Vec::new();
                page.take(limit)
                    .read_to_end(&mut start)
                    .map_err(|_| ComicError::Damaged)?;
                Ok(start)
            }
        })
    }

    fn info(&mut self) -> Option<ComicInfo> {
        let member = self.info?;
        // En un RAR sólido suele ir al final: habría que descomprimirlo entero.
        if self.solid.is_some() && self.pages.iter().any(|page| *page < member) {
            return None;
        }
        let limited = options().with_max_member_output_bytes(MAX_INFO_BYTES);
        let read = || {
            self.archive
                .read_member_at_with_options(member, limited)
                .map_err(from_rar_error)
        };
        comic_info::parse(&guard(read).ok()??)
    }
}

/// En un RAR sólido hay que empezar siempre por el principio.
fn target(pages: &[usize], wanted: usize) -> Target {
    Target {
        wanted,
        start: 0,
        last: pages.iter().copied().max().unwrap_or(wanted),
    }
}

fn stream(archive: &Archive, pages: &[usize]) -> Result<Stream, ComicError> {
    let members = archive
        .read_members_iter(pages, options())
        .map_err(from_rar_error)?;
    Ok(Box::new(members.map(|item| item.map_err(from_rar_error))))
}

fn options() -> ArchiveReadOptions<'static> {
    ArchiveReadOptions::new()
        .with_max_header_count(MAX_ENTRIES as u64)
        .with_max_member_output_bytes(MAX_PAGE_BYTES)
        .with_max_rar50_dictionary_bytes(MAX_DICTIONARY_BYTES)
        .with_max_reader_workspace_bytes(MAX_WORKSPACE_BYTES)
}

fn from_rar_error(error: Error) -> ComicError {
    match error.kind() {
        ErrorKind::PasswordRequired | ErrorKind::BadPassword => ComicError::Encrypted,
        // Kioku usa rars sin descifrado: es lo único que puede faltarle al leer.
        _ if matches!(error.root_cause(), Error::FeatureDisabled { .. }) => ComicError::Encrypted,
        ErrorKind::ResourceLimit => ComicError::PageTooLarge,
        ErrorKind::Io => ComicError::Io(io::Error::other(error.to_string())),
        _ => ComicError::Damaged,
    }
}
