//! Reducción de páginas a portadas y miniaturas, y lectura de su tamaño.
#![forbid(unsafe_code)]

use std::io::Cursor;

use image::{
    DynamicImage, ImageDecoder, ImageFormat, ImageReader, ImageResult, Limits,
    codecs::jpeg::JpegEncoder, metadata::Orientation,
};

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
    encode(upright(page)?, max)
}

fn encode(image: DynamicImage, max: MaxSize) -> ImageResult<Vec<u8>> {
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

/// Alto respecto al ancho a partir del cual una página es una tira y no una portada.
const STRIP: u32 = 2;

/// Indica si una imagen es una tira vertical, como las de un webtoon.
pub fn is_strip((width, height): (u32, u32)) -> bool {
    height > width.saturating_mul(STRIP)
}

/// Como [`reduce`], pero de una tira vertical usa solo el principio, con la proporción de
/// una portada. Entera quedaría en una línea de pocos píxeles de ancho.
pub fn cover(page: &[u8], max: MaxSize) -> ImageResult<Vec<u8>> {
    let image = upright(page)?;
    if !is_strip((image.width(), image.height())) {
        return encode(image, max);
    }
    let height = image.width() * max.height / max.width;
    encode(image.crop_imm(0, 0, image.width(), height), max)
}

/// Ancho y alto con los que se ve una imagen. Suele bastar con sus primeros bytes.
pub fn dimensions(start: &[u8]) -> Option<(u32, u32)> {
    let known = reader(start).ok()?.into_dimensions().ok();
    let known = known.map(|size| turned(size, is_sideways(orientation(start))));
    known.or_else(|| avif_dimensions(start))
}

/// La imagen está guardada girada y la ventana la endereza al mostrarla. Basta con sus primeros
/// bytes.
pub fn is_turned(start: &[u8]) -> bool {
    orientation(start) != Orientation::NoTransforms || avif_turn(start) != 0
}

/// Abre una imagen y la pone derecha, igual que hace la ventana al mostrarla.
fn upright(page: &[u8]) -> ImageResult<DynamicImage> {
    let mut image = reader(page)?.decode()?;
    image.apply_orientation(orientation(page));
    Ok(image)
}

/// Cómo hay que girar una foto para verla derecha: las cámaras la guardan tal como la toman y
/// anotan aparte cómo estaban colocadas. En WebP la ventana no lo mira, y aquí tampoco: las
/// medidas deben ser las que se ven.
fn orientation(page: &[u8]) -> Orientation {
    let read = || {
        let reader = reader(page)?;
        if reader.format() == Some(ImageFormat::WebP) {
            return Ok(Orientation::NoTransforms);
        }
        reader.into_decoder()?.orientation()
    };
    read().unwrap_or(Orientation::NoTransforms)
}

fn is_sideways(orientation: Orientation) -> bool {
    use Orientation::{Rotate90, Rotate90FlipH, Rotate270, Rotate270FlipH};
    matches!(
        orientation,
        Rotate90 | Rotate90FlipH | Rotate270 | Rotate270FlipH
    )
}

fn turned((width, height): (u32, u32), sideways: bool) -> (u32, u32) {
    if sideways {
        (height, width)
    } else {
        (width, height)
    }
}

/// Ancho y alto de un AVIF, que solo sabe mostrar la ventana.
///
/// Están en sus cajas `ispe`: una para la imagen y, si está dividida en trozos,
/// otra por cada uno. La mayor es la de la imagen completa.
fn avif_dimensions(start: &[u8]) -> Option<(u32, u32)> {
    if !is_avif(start) {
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
        .map(|size| turned(size, avif_turn(start) % 2 == 1))
}

fn is_avif(start: &[u8]) -> bool {
    matches!(start.get(4..12), Some(b"ftypavif" | b"ftypavis"))
}

/// Cuartos de vuelta que hay que dar a un AVIF, según su caja `irot`.
fn avif_turn(start: &[u8]) -> u8 {
    let turn = || start.windows(5).find(|window| window.starts_with(b"irot"));
    let turn = is_avif(start).then(turn).flatten();
    turn.map_or(0, |window| window[4] % 4)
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
    use image::ImageFormat;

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
    fn the_cover_of_a_strip_is_its_beginning() {
        let size = |width, height| {
            let page = png(DynamicImage::new_rgb8(width, height));
            let cover = image::load_from_memory(&cover(&page, COVER).unwrap()).unwrap();
            (cover.width(), cover.height())
        };
        assert_eq!(size(800, 9000), (400, 600));
        assert_eq!(size(1000, 1500), (400, 600));
        assert_eq!(size(300, 5000), (300, 450), "nunca se amplía");
        assert!(is_strip((53, 600)) && !is_strip((400, 600)));
    }

    #[test]
    fn knows_the_size_from_the_first_bytes() {
        let page = png(DynamicImage::new_rgb8(640, 480));
        assert_eq!(dimensions(&page[..64]), Some((640, 480)));
        assert_eq!(dimensions(&page[..12]), None);
        assert_eq!(dimensions(b"no es una imagen"), None);
    }

    /// Una foto mitad roja y mitad azul, con la nota que dejan las cámaras.
    fn photo(orientation: u8) -> Vec<u8> {
        let mut image = image::RgbImage::from_pixel(600, 400, image::Rgb([200, 0, 0]));
        for x in 300..600 {
            for y in 0..400 {
                image.put_pixel(x, y, image::Rgb([0, 0, 200]));
            }
        }
        let mut jpeg = Vec::new();
        let mut encoder = JpegEncoder::new_with_quality(&mut jpeg, 90);
        // TIFF de una sola entrada: la orientación (0x0112).
        let exif = [
            &b"MM\0\x2a\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0"[..],
            &[orientation],
            &b"\0\0\0\0\0\0"[..],
        ]
        .concat();
        image::ImageEncoder::set_exif_metadata(&mut encoder, exif).unwrap();
        image.write_with_encoder(encoder).unwrap();
        jpeg
    }

    #[test]
    fn photos_are_seen_the_right_way_up() {
        let reddish = |cover: &DynamicImage, x: u32, y: u32| {
            let pixel = cover.to_rgb8().get_pixel(x, y).0;
            pixel[0] > pixel[2]
        };
        for (orientation, size) in [(1, (600, 400)), (3, (600, 400)), (6, (400, 600))] {
            let photo = photo(orientation);
            assert_eq!(dimensions(&photo), Some(size), "{orientation}");
            assert_eq!(is_turned(&photo), orientation != 1, "{orientation}");
            let cover =
                image::load_from_memory(&cover(&photo, LARGE_COVER).unwrap()).unwrap();
            assert_eq!((cover.width(), cover.height()), size, "{orientation}");
            // Con un cuarto de vuelta, la mitad izquierda queda arriba.
            assert_eq!(reddish(&cover, 20, 20), orientation != 3, "{orientation}");
            assert_eq!(
                reddish(&cover, size.0 - 20, 20),
                orientation == 6 || orientation == 3,
                "{orientation}"
            );
        }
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
        let turned = [&image[..], b"\0\0\0\x09irot\x01"].concat();
        assert_eq!(dimensions(&turned), Some((2300, 3000)));
        assert!(is_turned(&turned) && !is_turned(&image));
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
