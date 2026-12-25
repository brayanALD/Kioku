//! Texto de una página de PDF, con el sitio de cada palabra.

use hayro::{
    hayro_interpret::{
        BlendMode, ClipPath, Context, Device, DrawMode, DrawProps, Image, ImageDrawProps,
        InterpreterCache, InterpreterSettings, SoftMask, TransformExt,
        font::{Glyph, GlyphRun},
        hayro_cmap::BfString,
        interpret_page,
        kurbo::{Affine, BezPath, Point, Rect},
    },
    hayro_syntax::page::Page,
};

use crate::PageWord;

/// Una página con más palabras no es texto que se lea: se ignora el resto.
const MAX_WORDS: usize = 20_000;
/// Las letras se miden en milésimas de su tamaño.
const EM: f64 = 1000.0;

/// Palabras de una página, en el orden en que se escriben. Vacío si solo tiene imágenes.
pub(crate) fn words(page: &Page<'_>) -> Vec<PageWord> {
    let (width, height) = page.render_dimensions();
    let (width, height) = (f64::from(width), f64::from(height));
    if width <= 0.0 || height <= 0.0 {
        return Vec::new();
    }
    let mut writer = Writer::default();
    let mut context = Context::new(
        page.initial_transform(true).to_kurbo(),
        Rect::new(0.0, 0.0, width, height),
        &InterpreterCache::new(),
        page.xref(),
        InterpreterSettings::default(),
    );
    interpret_page(page, &mut context, &mut writer);
    writer.finish_word();

    let part = |value: f64, whole: f64| (value / whole).clamp(0.0, 1.0) as f32;
    writer
        .words
        .into_iter()
        .map(|(text, area)| PageWord {
            text,
            left: part(area.x0, width),
            top: part(area.y0, height),
            right: part(area.x1, width),
            bottom: part(area.y1, height),
        })
        .collect()
}

/// Junta letras en palabras. Un PDF no guarda espacios fiables: se deducen de los huecos.
#[derive(Default)]
struct Writer {
    words: Vec<(String, Rect)>,
    text: String,
    area: Rect,
    /// Dónde debería empezar la letra siguiente si es de la misma palabra.
    end: Point,
}

impl Writer {
    fn add(&mut self, glyph: &Glyph<'_>, place: Affine) {
        let Some(text) = glyph.as_unicode() else {
            return self.finish_word();
        };
        let text = match text {
            BfString::Char(letter) => letter.to_string(),
            BfString::String(text) => text,
        };
        if text.trim().is_empty() {
            return self.finish_word();
        }
        let advance = match glyph {
            Glyph::Outline(glyph) => glyph.advance_width(),
            Glyph::Type3(glyph) => glyph.advance_width(),
        };
        let advance = f64::from(advance.unwrap_or(500.0));
        let start = place * Point::ORIGIN;
        let end = place * Point::new(advance, 0.0);
        // Alto de la letra en la página, también si el texto está girado.
        let size = (place * Point::new(0.0, EM) - start).hypot();
        if self.end.distance(start) > size * 0.2 || self.words.len() >= MAX_WORDS {
            self.finish_word();
        }
        let corners =
            [(0.0, -0.2 * EM), (advance, 0.8 * EM)].map(|(x, y)| place * Point::new(x, y));
        let area = Rect::from_points(corners[0], corners[1]);
        self.area = if self.text.is_empty() {
            area
        } else {
            self.area.union(area)
        };
        self.text += &text;
        self.end = end;
    }

    fn finish_word(&mut self) {
        if !self.text.is_empty() && self.words.len() < MAX_WORDS {
            self.words.push((std::mem::take(&mut self.text), self.area));
        }
        self.text.clear();
    }
}

/// Solo interesan las letras; el resto del dibujo se descarta.
impl<'a> Device<'a> for Writer {
    fn draw_glyph_run(&mut self, run: &GlyphRun<'_, 'a>, props: DrawProps<'a>, _: &DrawMode) {
        for glyph in run.glyphs() {
            self.add(glyph, props.transform * glyph.transform());
        }
    }

    fn draw_path(&mut self, _: &BezPath, _: DrawProps<'a>, _: &DrawMode) {}
    fn push_clip_path(&mut self, _: &ClipPath) {}
    fn push_transparency_group(
        &mut self,
        _: f32,
        _: Option<SoftMask<'a>>,
        _: BlendMode,
        _: bool,
        _: bool,
    ) {
    }
    fn draw_image(&mut self, _: Image<'a, '_>, _: ImageDrawProps<'a>) {}
    fn pop_clip(&mut self) {}
    fn pop_transparency_group(&mut self) {}
}
