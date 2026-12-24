//! Reducción de páginas a portadas y miniaturas, y lectura de su tamaño.
#![forbid(unsafe_code)]

use std::io::Cursor;

use image::{ImageReader, ImageResult, Limits, codecs::jpeg::JpegEncoder};

/// Tamaño máximo de una imagen reducida, en píxeles.
#[derive(Debug, Clone, Copy)]
pub struct MaxSize {
    pub width: u32,
    pub height: u32,
}

pub const COVER: MaxSize = MaxSize {
    width: 400,
    height: 600,
};
/// Portada para las tarjetas grandes de la biblioteca.
pub const LARGE_COVER: MaxSize = MaxSize {
    width: 900,
    height: 1350,
};
/// Miniatura para el índice de páginas.
pub const THUMBNAIL: MaxSize = MaxSize {
    width: 200,
    height: 300,
};
const QUALITY: u8 = 82;

/// Límites al abrir una imagen: una página normal ocupa menos de 100 MB.
const MAX_SIDE: u32 = 20_000;
const MAX_DECODED_BYTES: u64 = 256 * 1024 * 1024;

/// Crea una copia JPEG que cabe en `max` sin deformarse.
///
/// Las imágenes más pequeñas no se amplían.
pub fn reduce(page: &[u8], max: MaxSize) -> ImageResult<Vec<u8>> {
    let image = reader(page)?.decode()?;
    let reduced = if image.width() > max.width || image.height() > max.height {
        image.thumbnail(max.width, max.height)
    } else {
        image
    };

    let mut jpeg = Vec::new();
    // JPEG no admite transparencia: se convierte a RGB.
    reduced
        .to_rgb8()
        .write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, QUALITY))?;
    Ok(jpeg)
}

/// Ancho y alto de una imagen. Suele bastar con sus primeros bytes.
pub fn dimensions(start: &[u8]) -> Option<(u32, u32)> {
    let known = reader(start).ok()?.into_dimensions().ok();
    known.or_else(|| avif_dimensions(start))
}

/// Ancho y alto de un AVIF, que solo sabe mostrar la ventana.
///
/// Están en sus cajas `ispe`: una para la imagen y, si está dividida en trozos,
/// otra por cada uno. La mayor es la de la imagen completa.
fn avif_dimensions(start: &[u8]) -> Option<(u32, u32)> {
    if !matches!(start.get(4..12), Some(b"ftypavif" | b"ftypavis")) {
        return None;
    }
    // Tras el nombre van 4 bytes de versión, el ancho y el alto.
    start
        .windows(16)
        .filter(|window| window.starts_with(b"ispe"))
        .map(|window| {
            let number = |at: usize| {
                window[at..at + 4]
                    .iter()
                    .fold(0, |total, byte| total << 8 | u32::from(*byte))
            };
            (number(8), number(12))
        })
        .filter(|(width, height)| (1..=MAX_SIDE).contains(width) && (1..=MAX_SIDE).contains(height))
        .max_by_key(|(width, height)| u64::from(*width) * u64::from(*height))
}

fn reader(page: &[u8]) -> ImageResult<ImageReader<Cursor<&[u8]>>> {
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(MAX_DECODED_BYTES);

    let mut reader = ImageReader::new(Cursor::new(page)).with_guessed_format()?;
    reader.limits(limits);
    Ok(reader)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat};

    fn png(image: DynamicImage) -> Vec<u8> {
        let mut bytes = Cursor::new(Vec::new());
        image.write_to(&mut bytes, ImageFormat::Png).unwrap();
        bytes.into_inner()
    }

    fn size_of_cover(image: DynamicImage) -> (u32, u32) {
        let cover = image::load_from_memory(&reduce(&png(image), COVER).unwrap()).unwrap();
        (cover.width(), cover.height())
    }

    #[test]
    fn reduces_keeping_proportions_and_never_enlarges() {
        assert_eq!(
            size_of_cover(DynamicImage::new_rgb8(1000, 1500)),
            (400, 600)
        );
        assert_eq!(
            size_of_cover(DynamicImage::new_rgba8(2000, 1000)),
            (400, 200)
        );
        assert_eq!(
            size_of_cover(DynamicImage::new_luma16(100, 150)),
            (100, 150)
        );
    }

    #[test]
    fn knows_the_size_from_the_first_bytes() {
        let page = png(DynamicImage::new_rgb8(640, 480));
        assert_eq!(dimensions(&page[..64]), Some((640, 480)));
        assert_eq!(dimensions(&page[..12]), None);
        assert_eq!(dimensions(b"no es una imagen"), None);
    }

    #[test]
    fn knows_the_size_of_an_avif() {
        let ispe = |width: u32, height: u32| {
            [
                &b"\0\0\0\x14ispe\0\0\0\0"[..],
                &width.to_be_bytes(),
                &height.to_be_bytes(),
            ]
            .concat()
        };
        let header = b"\0\0\0\x1cftypavif\0\0\0\0".to_vec();
        let image = [header.clone(), ispe(512, 512), ispe(3000, 2300)].concat();
        assert_eq!(dimensions(&image), Some((3000, 2300)));
        assert_eq!(dimensions(&header), None);
        // Un tamaño imposible no se cree.
        assert_eq!(dimensions(&[header, ispe(0, u32::MAX)].concat()), None);
    }

    #[test]
    fn rejects_damaged_and_oversized_images() {
        assert!(reduce(b"no es una imagen", COVER).is_err());
        let valid = png(DynamicImage::new_rgb8(500, 500));
        assert!(reduce(&valid[..valid.len() / 2], COVER).is_err());
        assert!(reduce(&png(DynamicImage::new_luma8(MAX_SIDE + 1, 1)), COVER).is_err());
    }
}
