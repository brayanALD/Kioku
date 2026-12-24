use std::{
    collections::{HashSet, VecDeque},
    fs::File,
    io::{self, Read},
};

use comic_core::natural_cmp;
use rars::{Archive, ArchiveReadOptions, ArchiveReader, Error, ErrorKind, MembersIter};

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES, is_info_name},
    guard,
    image::{detect_mime, is_page_name},
    read::{MAX_ENTRIES, MAX_PAGE_BYTES},
};

/// Memoria que un RAR puede exigir para descomprimirse.
const MAX_DICTIONARY_BYTES: u64 = 256 * 1024 * 1024;
const MAX_WORKSPACE_BYTES: u64 = 400 * 1024 * 1024;
/// Páginas recientes que se guardan al leer un RAR sólido.
const MAX_RECENT_BYTES: usize = 64 * 1024 * 1024;

/// Lector de CBR/RAR. Descomprime cada página al pedirla.
pub(crate) struct RarSource {
    archive: Archive,
    /// Posición de cada página dentro del RAR, en orden de lectura.
    pages: Vec<usize>,
    info: Option<usize>,
    /// Solo en los RAR sólidos, cuyas páginas dependen de las anteriores.
    solid: Option<SolidReader>,
}

/// Dos lecturas independientes: averiguar el tamaño de todas las páginas no debe
/// hacer retroceder a la que se está leyendo.
struct SolidReader {
    pages: Session,
    sizes: Session,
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

            let solid = archive.is_solid().then(|| SolidReader {
                pages: Session::new(MAX_RECENT_BYTES),
                sizes: Session::new(0),
            });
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
            Some(solid) => solid.pages.read(&self.archive, &self.pages, member),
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
                let mut bytes = solid.sizes.read(&self.archive, &self.pages, member)?;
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

/// Lectura en marcha de un RAR sólido.
///
/// Para ver una página hay que descomprimir todas las anteriores. Por eso se
/// continúa desde la última leída y solo se vuelve a empezar para retroceder
/// más allá de las páginas recientes.
struct Session {
    running: Option<MembersIter>,
    /// Primera posición del RAR que aún no se ha leído.
    next: usize,
    recent: VecDeque<(usize, Vec<u8>)>,
    max_recent_bytes: usize,
    /// Páginas que ya fallaron: repetir todo el recorrido no las arreglaría.
    damaged: HashSet<usize>,
}

impl Session {
    fn new(max_recent_bytes: usize) -> Self {
        Self {
            running: None,
            next: 0,
            recent: VecDeque::new(),
            max_recent_bytes,
            damaged: HashSet::new(),
        }
    }

    fn read(
        &mut self,
        archive: &Archive,
        pages: &[usize],
        wanted: usize,
    ) -> Result<Vec<u8>, ComicError> {
        if let Some((_, bytes)) = self.recent.iter().find(|(member, _)| *member == wanted) {
            return Ok(bytes.clone());
        }
        if self.damaged.contains(&wanted) {
            return Err(ComicError::Damaged);
        }
        if wanted < self.next {
            self.running = None;
        }
        let running = match &mut self.running {
            Some(running) => running,
            stopped => {
                self.next = 0;
                stopped.insert(
                    archive
                        .read_members_iter(pages, options())
                        .map_err(from_rar_error)?,
                )
            }
        };

        let mut failure = None;
        let found = loop {
            match running.next() {
                Some(Ok((member, bytes))) => {
                    self.next = member + 1;
                    let found = (member == wanted).then(|| bytes.clone());
                    remember(&mut self.recent, self.max_recent_bytes, member, bytes);
                    if member >= wanted {
                        break found;
                    }
                }
                Some(Err(error)) => failure = Some(from_rar_error(error)),
                None => {
                    self.running = None;
                    break None;
                }
            }
        };
        if pages.iter().all(|page| *page < self.next) {
            // No queda nada por leer: se libera la memoria de la descompresión.
            self.running = None;
        }
        found.ok_or_else(|| {
            let failure = failure.unwrap_or(ComicError::Damaged);
            // Un fallo de lectura, como desconectar una USB, puede ser pasajero.
            if !matches!(failure, ComicError::Io(_)) {
                self.damaged.insert(wanted);
            }
            failure
        })
    }
}

/// Guarda una página y olvida las más antiguas si se supera el límite.
fn remember(
    recent: &mut VecDeque<(usize, Vec<u8>)>,
    max_bytes: usize,
    member: usize,
    bytes: Vec<u8>,
) {
    recent.retain(|(kept, _)| *kept != member);
    recent.push_back((member, bytes));
    let mut total: usize = recent.iter().map(|(_, bytes)| bytes.len()).sum();
    while total > max_bytes {
        let Some((_, oldest)) = recent.pop_front() else {
            break;
        };
        total -= oldest.len();
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forgets_the_oldest_pages_when_the_limit_is_reached() {
        let mut recent = VecDeque::new();
        for member in [1, 2, 3, 2] {
            remember(&mut recent, 10, member, vec![0; 4]);
        }
        let kept: Vec<_> = recent.iter().map(|(member, _)| *member).collect();
        assert_eq!(kept, [3, 2]);
        remember(&mut recent, 10, 9, vec![0; 11]);
        assert!(recent.is_empty());
    }
}
