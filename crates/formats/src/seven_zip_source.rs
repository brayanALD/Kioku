use std::{
    collections::HashSet,
    fs::File,
    io::{BufReader, Read},
    path::{Path, PathBuf},
    sync::{
        Arc,
        mpsc::{SyncSender, sync_channel},
    },
    thread,
};

use comic_core::{messages, natural_cmp};
use sevenz_rust2::{Archive, BlockDecoder, EncoderMethod, Error, Password};

use crate::{
    ComicError, ComicInfo, ComicSource, PageImage,
    comic_info::{self, MAX_INFO_BYTES, is_info_name},
    guard,
    image::{detect_mime, is_page_name},
    read::{MAX_ENTRIES, MAX_PAGE_BYTES, from_read_error},
    solid::{SolidReader, Stream, Target},
};

/// Memoria que un 7Z puede exigir para descomprimirse.
const MAX_MEMORY_KB: usize = 256 * 1024;

/// Lector de CB7/7Z. El archivo se divide en bloques independientes y, dentro de
/// cada uno, las páginas dependen de las anteriores.
pub(crate) struct SevenZipSource {
    contents: Contents,
    /// Posición de cada página dentro del 7Z, en orden de lectura.
    pages: Vec<usize>,
    info: Option<usize>,
    reader: SolidReader,
}

/// Lo que necesita cada lectura, que ocurre en su propio hilo.
#[derive(Clone)]
struct Contents {
    path: PathBuf,
    archive: Arc<Archive>,
}

impl SevenZipSource {
    pub(crate) fn open(path: &Path) -> Result<Self, ComicError> {
        let mut file = BufReader::new(File::open(path)?);
        guard(|| {
            let archive =
                Archive::read_with_memory_limit(&mut file, &Password::empty(), MAX_MEMORY_KB)
                    .map_err(from_7z_error)?;
            if archive.files.len() > MAX_ENTRIES {
                return Err(ComicError::TooManyEntries);
            }

            let mut pages = Vec::new();
            let mut info = None;
            for (index, entry) in archive.files.iter().enumerate() {
                if entry.is_directory || !entry.has_stream {
                    continue;
                }
                if is_page_name(&entry.name) {
                    pages.push(index);
                } else if is_info_name(&entry.name) {
                    info = info.or(Some(index));
                }
            }
            if pages.is_empty() {
                return Err(ComicError::NoPages);
            }
            if pages.iter().any(|page| archive.is_file_encrypted(*page)) {
                return Err(ComicError::Encrypted);
            }
            if !uses_known_methods(&archive, &pages) {
                return Err(ComicError::NotSupportedYet(messages::CB7_COMPRESSION));
            }
            pages.sort_by(|a, b| natural_cmp(&archive.files[*a].name, &archive.files[*b].name));
            Ok(Self {
                contents: Contents {
                    path: path.to_path_buf(),
                    archive: Arc::new(archive),
                },
                pages,
                info,
                reader: SolidReader::new(),
            })
        })
    }

    fn target(&self, index: usize) -> Result<Target, ComicError> {
        let wanted = *self.pages.get(index).ok_or(ComicError::PageOutOfRange)?;
        Ok(Target {
            wanted,
            start: self.contents.block_start(wanted),
            last: self.pages.iter().copied().max().unwrap_or(wanted),
        })
    }
}

impl ComicSource for SevenZipSource {
    fn page_count(&self) -> usize {
        self.pages.len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let target = self.target(index)?;
        let (contents, pages, wanted) = (&self.contents, &self.pages, target.wanted);
        let bytes = self.reader.pages.read(target, || {
            Ok(contents.stream(wanted, pages, MAX_PAGE_BYTES))
        })?;
        let mime = detect_mime(&bytes).ok_or(ComicError::InvalidImage)?;
        Ok(PageImage { mime, bytes })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        let target = self.target(index)?;
        let (contents, pages, wanted) = (&self.contents, &self.pages, target.wanted);
        self.reader
            .sizes
            .read(target, || Ok(contents.stream(wanted, pages, limit)))
    }

    fn info(&mut self) -> Option<ComicInfo> {
        let info = self.info?;
        let start = self.contents.block_start(info);
        // Si va detrás de las páginas, habría que descomprimirlas antes.
        if self.pages.iter().any(|page| (start..info).contains(page)) {
            return None;
        }
        let (_, bytes) = self
            .contents
            .stream(info, &[info], MAX_INFO_BYTES)
            .next()?
            .ok()?;
        comic_info::parse(&bytes)
    }
}

impl Contents {
    /// Primer elemento del bloque al que pertenece otro.
    fn block_start(&self, entry: usize) -> usize {
        self.block_of(entry)
            .map_or(0, |block| self.first_entry(block))
    }

    fn block_of(&self, entry: usize) -> Option<usize> {
        let blocks = &self.archive.stream_map.file_block_index;
        blocks.get(entry).copied().flatten()
    }

    fn first_entry(&self, block: usize) -> usize {
        let firsts = &self.archive.stream_map.block_first_file_index;
        firsts
            .get(block)
            .copied()
            .unwrap_or(self.archive.files.len())
    }

    /// Descomprime `entries` en otro hilo, desde el bloque de `from`. Solo se
    /// adelanta una página a quien las lee y se detiene cuando deja de leer.
    fn stream(&self, from: usize, entries: &[usize], limit: u64) -> Stream {
        let (sender, receiver) = sync_channel(1);
        let contents = self.clone();
        let entries: HashSet<usize> = entries.iter().copied().collect();
        let first_block = self.block_of(from).unwrap_or(0);
        thread::spawn(move || contents.decode(first_block, &entries, limit, &sender));
        Box::new(receiver.into_iter())
    }

    fn decode(
        &self,
        first_block: usize,
        entries: &HashSet<usize>,
        limit: u64,
        output: &SyncSender<Result<(usize, Vec<u8>), ComicError>>,
    ) {
        let mut file = match File::open(&self.path) {
            Ok(file) => BufReader::new(file),
            Err(error) => {
                // Si ya nadie escucha, no hay a quién avisar.
                let _ = output.send(Err(error.into()));
                return;
            }
        };
        let password = Password::empty();
        for block in first_block..self.archive.blocks.len() {
            let mut position = self.first_entry(block);
            if !(position..self.first_entry(block + 1)).any(|entry| entries.contains(&entry)) {
                continue;
            }
            let mut listening = true;
            let decoder = BlockDecoder::new_with_memory_limit(
                1,
                MAX_MEMORY_KB,
                block,
                &self.archive,
                &password,
                &mut file,
            );
            let result = decoder.for_each_entries(&mut |entry, reader| {
                let index = position;
                position += 1;
                if entries.contains(&index) {
                    let item = if entry.size > MAX_PAGE_BYTES {
                        Err(ComicError::PageTooLarge)
                    } else {
                        let mut bytes = Vec::new();
                        reader.take(limit).read_to_end(&mut bytes)?;
                        Ok((index, bytes))
                    };
                    listening = output.send(item).is_ok();
                }
                Ok(listening)
            });
            if let Err(error) = result {
                listening = output.send(Err(from_7z_error(error))).is_ok();
            }
            if !listening {
                return;
            }
        }
    }
}

/// Comprueba la compresión de los bloques que contienen páginas.
fn uses_known_methods(archive: &Archive, pages: &[usize]) -> bool {
    const KNOWN: &[&[u8]] = &[
        EncoderMethod::ID_COPY,
        EncoderMethod::ID_LZMA,
        EncoderMethod::ID_LZMA2,
        EncoderMethod::ID_DELTA,
    ];
    let used: HashSet<usize> = pages
        .iter()
        .filter_map(|page| archive.stream_map.file_block_index[*page])
        .collect();
    used.iter()
        .flat_map(|block| &archive.blocks[*block].coders)
        .all(|coder| KNOWN.contains(&coder.encoder_method_id()))
}

fn from_7z_error(error: Error) -> ComicError {
    match error {
        Error::PasswordRequired | Error::MaybeBadPassword(_) => ComicError::Encrypted,
        // Kioku usa la biblioteca sin descifrado: así falla un índice cifrado.
        Error::UnsupportedCompressionMethod(method) if method.contains("AES") => {
            ComicError::Encrypted
        }
        Error::MaxMemLimited { .. } => ComicError::PageTooLarge,
        Error::Io(error, _) | Error::FileOpen(error, _) => from_read_error(error),
        _ => ComicError::Damaged,
    }
}
