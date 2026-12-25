//! Lectores de cómics. Cada formato implementa [`ComicSource`].
//!
//! Los archivos se abren en solo lectura y nada se extrae al disco.
#![forbid(unsafe_code)]

mod bmp;
mod comic_info;
mod error;
mod folder_source;
mod image;
mod pdf_source;
mod pdf_text;
mod pdf_worker;
mod rar_source;
mod read;
mod seven_zip_source;
mod solid;
mod tar_source;
mod zip_source;

use std::{
    fs::{self, File},
    io::Read,
    panic::{AssertUnwindSafe, catch_unwind},
    path::Path,
};

use comic_core::ComicFormat;

pub use comic_info::ComicInfo;
pub use error::ComicError;
pub use folder_source::{folder_pages, is_comic_folder};
pub use image::PageImage;
pub use pdf_source::MapFile;
pub use pdf_worker::{PDF_WORKER_ARGUMENT, serve_pdf};

/// Contrato que cumple cualquier formato: contar páginas y leer una concreta.
pub trait ComicSource: Send {
    fn page_count(&self) -> usize;

    /// Lee una sola página; `index` empieza en 0.
    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError>;

    /// Lee como mucho los primeros `limit` bytes de una página, sin validarla.
    /// Basta para conocer su tamaño sin descomprimirla entera.
    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError>;

    /// Palabras de una página, si el formato guarda su texto. Vacío si solo hay imágenes.
    fn read_text(&mut self, _index: usize) -> Result<Vec<PageWord>, ComicError> {
        Ok(Vec::new())
    }

    /// Datos que el propio cómic trae en `ComicInfo.xml`, si los tiene.
    fn info(&mut self) -> Option<ComicInfo> {
        None
    }
}

/// Palabra escrita en una página. Las medidas son partes de la página, de 0 a 1.
#[derive(Debug, Clone, PartialEq)]
pub struct PageWord {
    pub text: String,
    pub left: f32,
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
}

/// Un fallo interno de una biblioteca solo afecta a lo pedido, no cierra Kioku.
fn guard<T>(work: impl FnOnce() -> Result<T, ComicError>) -> Result<T, ComicError> {
    catch_unwind(AssertUnwindSafe(work)).unwrap_or(Err(ComicError::Damaged))
}

/// Indica si ya existe un lector para la extensión del archivo.
pub fn is_supported(path: &Path) -> bool {
    ComicFormat::from_path(path).is_some()
}

/// Abre un archivo o una carpeta de imágenes, eligiendo el lector por su
/// contenido y no por su extensión.
pub fn open(path: &Path) -> Result<Box<dyn ComicSource>, ComicError> {
    open_isolating_pdf(path, None)
}

/// Como [`open`], pero lee los PDF en otro proceso, para que uno malicioso no pueda
/// cerrar la aplicación.
///
/// `program` debe llamar a [`serve_pdf`] al recibir [`PDF_WORKER_ARGUMENT`].
pub fn open_isolating_pdf(
    path: &Path,
    program: Option<&Path>,
) -> Result<Box<dyn ComicSource>, ComicError> {
    if fs::metadata(path)?.is_dir() {
        return Ok(Box::new(folder_source::FolderSource::open(path)?));
    }
    let mut header = Vec::with_capacity(ComicFormat::SIGNATURE_BYTES);
    File::open(path)?
        .take(ComicFormat::SIGNATURE_BYTES as u64)
        .read_to_end(&mut header)?;

    // Los TAR antiguos no llevan firma: solo los delata la extensión.
    let format = ComicFormat::from_signature(&header)
        .or_else(|| ComicFormat::from_path(path).filter(|format| *format == ComicFormat::Tar));
    match format {
        Some(ComicFormat::Zip) => Ok(Box::new(zip_source::ZipSource::open(File::open(path)?)?)),
        Some(ComicFormat::Rar) => Ok(Box::new(rar_source::RarSource::open(File::open(path)?)?)),
        Some(ComicFormat::Tar) => Ok(Box::new(tar_source::TarSource::open(File::open(path)?)?)),
        Some(ComicFormat::Pdf) => Ok(match program {
            Some(program) => Box::new(pdf_worker::IsolatedPdf::open(program, path)?),
            None => Box::new(pdf_source::PdfSource::open(path)?),
        }),
        Some(ComicFormat::SevenZip) => Ok(Box::new(seven_zip_source::SevenZipSource::open(path)?)),
        None => Err(ComicError::Unrecognized),
    }
}
