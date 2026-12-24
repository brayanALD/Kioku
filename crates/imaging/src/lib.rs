//! Reducción de páginas a portadas ligeras.
#![forbid(unsafe_code)]

use std::io::Cursor;

use image::{ImageReader, ImageResult, Limits, codecs::jpeg::JpegEncoder};

const COVER_WIDTH: u32 = 400;
const COVER_HEIGHT: u32 = 600;
const COVER_QUALITY: u8 = 82;

/// Límites al abrir una imagen: una página normal ocupa menos de 100 MB.
const MAX_SIDE: u32 = 20_000;
const MAX_DECODED_BYTES: u64 = 256 * 1024 * 1024;

/// Crea una portada JPEG que cabe en 400 × 600 píxeles sin deformarse.
///
/// Las imágenes más pequeñas no se amplían.
pub fn cover_jpeg(page: &[u8]) -> ImageResult<Vec<u8>> {
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_SIDE);
    limits.max_image_height = Some(MAX_SIDE);
    limits.max_alloc = Some(MAX_DECODED_BYTES);

    let mut reader = ImageReader::new(Cursor::new(page)).with_guessed_format()?;
    reader.limits(limits);
    let image = reader.decode()?;
    let cover = if image.width() > COVER_WIDTH || image.height() > COVER_HEIGHT {
        image.thumbnail(COVER_WIDTH, COVER_HEIGHT)
    } else {
        image
    };

    let mut jpeg = Vec::new();
    // JPEG no admite transparencia: se convierte a RGB.
    cover
        .to_rgb8()
        .write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, COVER_QUALITY))?;
    Ok(jpeg)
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
        let cover = image::load_from_memory(&cover_jpeg(&png(image)).unwrap()).unwrap();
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
    fn rejects_damaged_and_oversized_images() {
        assert!(cover_jpeg(b"no es una imagen").is_err());
        let valid = png(DynamicImage::new_rgb8(500, 500));
        assert!(cover_jpeg(&valid[..valid.len() / 2]).is_err());
        assert!(cover_jpeg(&png(DynamicImage::new_luma8(MAX_SIDE + 1, 1))).is_err());
    }
}
