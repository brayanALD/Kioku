use std::{
    fs::File,
    io::Read,
    panic::{AssertUnwindSafe, catch_unwind},
};

use hayro::{
    PixmapSettings, RenderCache, RenderSettings,
    hayro_interpret::InterpreterSettings,
    hayro_syntax::{
        Filter, LoadPdfError, Pdf,
        content::ops::TypedInstruction,
        object::{Dict, Name, Stream},
        page::{Page, Rotation},
    },
    vello_cpu::color::palette::css::WHITE,
};

use crate::{
    ComicError, ComicSource, PageImage,
    bmp::{self, HEADER_BYTES},
    image::detect_mime,
};

/// El archivo se mantiene en memoria mientras está abierto.
const MAX_FILE_BYTES: u64 = 1024 * 1024 * 1024;
const MAX_PAGES: usize = 50_000;
/// Una imagen mayor podría agotar la memoria al descomprimirse.
const MAX_IMAGE_PIXELS: u64 = 120_000_000;
/// Profundidad a la que se buscan imágenes dentro de otros elementos.
const MAX_NESTING: usize = 4;

/// Altura con la que se dibujan las páginas sin una imagen de referencia.
const DEFAULT_HEIGHT: f32 = 2400.0;
const MAX_SIDE: f32 = 4000.0;

/// Lector de PDF. Entrega la imagen original de las páginas escaneadas y dibuja
/// las demás.
pub(crate) struct PdfSource {
    pdf: Pdf,
}

impl PdfSource {
    pub(crate) fn open(mut file: File) -> Result<Self, ComicError> {
        if file.metadata()?.len() > MAX_FILE_BYTES {
            return Err(ComicError::FileTooLarge);
        }
        let mut bytes = Vec::new();
        file.by_ref().take(MAX_FILE_BYTES).read_to_end(&mut bytes)?;

        let pdf = guard(|| {
            let pdf = Pdf::new(bytes).map_err(|error| match error {
                LoadPdfError::Decryption(_) => ComicError::Encrypted,
                LoadPdfError::Invalid => ComicError::Damaged,
            })?;
            match pdf.pages().len() {
                0 => Err(ComicError::NoPages),
                count if count > MAX_PAGES => Err(ComicError::TooManyEntries),
                _ => Ok(pdf),
            }
        })?;
        Ok(Self { pdf })
    }

    fn page(&self, index: usize) -> Result<&Page<'_>, ComicError> {
        self.pdf
            .pages()
            .get(index)
            .ok_or(ComicError::PageOutOfRange)
    }
}

impl ComicSource for PdfSource {
    fn page_count(&self) -> usize {
        self.pdf.pages().len()
    }

    fn read_page(&mut self, index: usize) -> Result<PageImage, ComicError> {
        let page = self.page(index)?;
        guard(|| {
            if let Some(scan) = whole_page_jpeg(page) {
                let bytes = scan.raw_data().into_owned();
                if let Some(mime @ "image/jpeg") = detect_mime(&bytes) {
                    return Ok(PageImage { mime, bytes });
                }
            }
            draw(page)
        })
    }

    fn read_page_start(&mut self, index: usize, limit: u64) -> Result<Vec<u8>, ComicError> {
        let page = self.page(index)?;
        let limit = usize::try_from(limit).unwrap_or(usize::MAX);
        guard(|| {
            if let Some(scan) = whole_page_jpeg(page) {
                let bytes = scan.raw_data();
                return Ok(bytes[..bytes.len().min(limit)].to_vec());
            }
            // El tamaño se sabe sin dibujar la página.
            let (_, width, height) = drawing_size(page);
            let mut start = Vec::with_capacity(HEADER_BYTES);
            bmp::write_header(&mut start, width, height);
            start.truncate(limit);
            Ok(start)
        })
    }
}

/// Un fallo interno del lector de PDF solo afecta a la página pedida.
fn guard<T>(work: impl FnOnce() -> Result<T, ComicError>) -> Result<T, ComicError> {
    catch_unwind(AssertUnwindSafe(work)).unwrap_or(Err(ComicError::Damaged))
}

/// Devuelve el JPEG de una página si es lo único que muestra y la ocupa entera.
///
/// Ante cualquier duda (texto, giros, máscaras, colores de imprenta…) devuelve
/// `None` y la página se dibuja. Si el PDF estira la imagen para igualar el tamaño
/// de sus páginas, se prefiere el dibujo original sin deformar.
fn whole_page_jpeg<'a>(page: &'a Page<'a>) -> Option<Stream<'a>> {
    if !matches!(page.rotation(), Rotation::None) || page.raw().contains_key("Annots") {
        return None;
    }

    let mut placement = None;
    let mut shown = None;
    let mut operations = page.typed_operations();
    while let Some(operation) = operations.next() {
        match operation {
            // Instrucciones que no pintan nada: muchos programas las añaden siempre.
            TypedInstruction::SaveState(_)
            | TypedInstruction::RestoreState(_)
            | TypedInstruction::LineWidth(_)
            | TypedInstruction::LineCap(_)
            | TypedInstruction::LineJoin(_)
            | TypedInstruction::MiterLimit(_)
            | TypedInstruction::DashPattern(_)
            | TypedInstruction::BeginText(_)
            | TypedInstruction::EndText(_)
            | TypedInstruction::TextFont(_)
            | TypedInstruction::NextLine(_)
            | TypedInstruction::SetTextMatrix(_) => {}
            TypedInstruction::Transform(matrix) if placement.is_none() && shown.is_none() => {
                placement = Some(
                    [matrix.0, matrix.1, matrix.2, matrix.3, matrix.4, matrix.5]
                        .map(|number| number.as_f64()),
                );
            }
            TypedInstruction::XObject(object) if shown.is_none() => {
                shown = page.resources().get_x_object(object.0);
            }
            _ => return None,
        }
    }
    let (placement, image) = (placement?, shown?);

    let frame = page.intersected_crop_box();
    let expected = [frame.width(), 0.0, 0.0, frame.height(), frame.x0, frame.y0];
    let tolerance = frame.width().max(frame.height()) * 0.01;
    let fills_page = placement
        .iter()
        .zip(expected)
        .all(|(actual, expected)| (actual - expected).abs() <= tolerance);

    let dict = image.dict();
    let plain = image.filters().as_slice() == [Filter::DctDecode]
        && image_size(dict).is_some()
        && has_screen_colors(dict)
        && !["SMask", "Mask", "Decode", "ImageMask"]
            .iter()
            .any(|key| dict.contains_key(key));
    (fills_page && plain).then_some(image)
}

/// La ventana muestra bien el gris y RGB; CMYK necesita conversión.
fn has_screen_colors(image: &Dict<'_>) -> bool {
    let unusual_encoding = image
        .get::<Dict<'_>>("DecodeParms")
        .and_then(|options| options.get::<i32>("ColorTransform"))
        == Some(0);
    !unusual_encoding
        && image
            .get::<Name<'_>>("ColorSpace")
            .is_some_and(|space| matches!(space.as_ref(), b"DeviceRGB" | b"DeviceGray"))
}

fn image_size(image: &Dict<'_>) -> Option<(u32, u32)> {
    let size = (image.get::<u32>("Width")?, image.get::<u32>("Height")?);
    (size.0 > 0 && size.1 > 0).then_some(size)
}

fn draw(page: &Page<'_>) -> Result<PageImage, ComicError> {
    if largest_image(&page.resources().x_objects, MAX_NESTING) > MAX_IMAGE_PIXELS {
        return Err(ComicError::PageTooLarge);
    }
    let (scale, ..) = drawing_size(page);
    let pixmap = hayro::render(
        page,
        &RenderCache::new(),
        &InterpreterSettings::default(),
        &RenderSettings::default(),
        &PixmapSettings {
            x_scale: scale,
            y_scale: scale,
            bg_color: WHITE,
        },
    );
    Ok(PageImage {
        mime: "image/bmp",
        bytes: bmp::encode(
            pixmap.width().into(),
            pixmap.height().into(),
            pixmap.data_as_u8_slice(),
        ),
    })
}

/// Escala y medidas en píxeles con las que se dibuja una página.
fn drawing_size(page: &Page<'_>) -> (f32, u32, u32) {
    let (width, height) = page.render_dimensions();
    // Un escaneo conserva su resolución; dibujarlo mayor no añade detalle.
    let images = &page.resources().x_objects;
    let scanned = images
        .keys()
        .filter_map(|key| image_size(images.get::<Stream<'_>>(key)?.dict()))
        .map(|size| size.0.max(size.1) as f32 / width.max(height))
        .reduce(f32::max);
    let scale = scanned
        .unwrap_or(0.0)
        .max(DEFAULT_HEIGHT / height)
        .min(MAX_SIDE / width.max(height));
    let pixels = |side: f32| ((side * scale) as u16).into();
    (scale, pixels(width), pixels(height))
}

/// Píxeles de la mayor imagen de una página, según lo que declara el archivo.
fn largest_image(objects: &Dict<'_>, nesting: usize) -> u64 {
    objects
        .keys()
        .filter_map(|key| objects.get::<Stream<'_>>(key))
        .map(|object| {
            let dict = object.dict();
            let own = image_size(dict).map_or(0, |(w, h)| u64::from(w) * u64::from(h));
            let mask = dict
                .get::<Stream<'_>>("SMask")
                .and_then(|mask| image_size(mask.dict()))
                .map_or(0, |(w, h)| u64::from(w) * u64::from(h));
            let inner = dict
                .get::<Dict<'_>>("Resources")
                .and_then(|resources| resources.get::<Dict<'_>>("XObject"))
                .filter(|_| nesting > 0)
                .map_or(0, |objects| largest_image(&objects, nesting - 1));
            own.max(mask).max(inner)
        })
        .max()
        .unwrap_or(0)
}
