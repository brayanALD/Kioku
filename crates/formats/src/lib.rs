//! Lectores de cómics. Cada formato implementa [`ComicSource`].
//!
//! Los archivos se abren en solo lectura y nada se extrae al disco.
#![forbid(unsafe_code)]

mod bmp;
mod error;
mod image;
mod pdf_source;
mod rar_source;
mod zip_source;

use std::{
    fs::File,
    io::Read,
    panic::{AssertUnwindSafe, catch_unwind},
    path::Path,
};

use comic_core::ComicFormat;

pub use error::ComicError;
pub use image::PageImage;

/// Contrato que cumple cualquier formato: contar páginas y leer una concreta.
pub trait ComicSource: Send {
    fn page_count(&self) -> usize;

    /// Lee una sola página; `index` empieza en 0.
    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError>;

    /// Lee como mucho los primeros `limit` bytes de una página, sin validarla.
    /// Basta para conocer su tamaño sin descomprimirla entera.
    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError>;
}

/// Un fallo interno de una biblioteca solo afecta a lo pedido, no cierra Kioku.
fn guard<T>(work: impl FnOnce() -> Result<T, ComicError>) -> Result<T, ComicError> {
    catch_unwind(AssertUnwindSafe(work)).unwrap_or(Err(ComicError::Damaged))
}

/// Indica si ya existe un lector para la extensión del archivo.
pub fn is_supported(path: &Path) -> bool {
    matches!(
        ComicFormat::from_path(path),
        Some(ComicFormat::Zip | ComicFormat::Rar | ComicFormat::Pdf)
    )
}

/// Abre un cómic eligiendo el lector por su contenido, no por su extensión.
pub fn open(path: &Path) -> Result<Box<dyn ComicSource>, ComicError> {
    let mut header = Vec::with_capacity(8);
    File::open(path)?.take(8).read_to_end(&mut header)?;

    match ComicFormat::from_signature(&header) {
        Some(ComicFormat::Zip) => Ok(Box::new(zip_source::ZipSource::open(File::open(path)?)?)),
        Some(ComicFormat::Rar) => Ok(Box::new(rar_source::RarSource::open(File::open(path)?)?)),
        Some(ComicFormat::Pdf) => Ok(Box::new(pdf_source::PdfSource::open(File::open(path)?)?)),
        Some(other) => Err(ComicError::NotSupportedYet(other.label())),
        None => Err(ComicError::Unrecognized),
    }
}
