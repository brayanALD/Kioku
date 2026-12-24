//! Datos de `ComicInfo.xml`, el archivo que muchos programas guardan en los cómics.

use comic_core::Details;
use roxmltree::Document;

/// Tamaño razonable de sobra: suele ocupar unos pocos KB.
pub(crate) const MAX_INFO_BYTES: u64 = 1024 * 1024;
const MAX_FIELD_CHARS: usize = 300;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ComicInfo {
    pub details: Details,
    /// El cómic indica que se lee de derecha a izquierda.
    pub right_to_left: bool,
}

pub(crate) fn is_info_name(name: &str) -> bool {
    name.rsplit(['/', '\\'])
        .next()
        .is_some_and(|name| name.eq_ignore_ascii_case("ComicInfo.xml"))
}

/// Un archivo ilegible equivale a no tenerlo: el cómic se puede leer igual.
pub(crate) fn parse(xml: &[u8]) -> Option<ComicInfo> {
    let text = std::str::from_utf8(xml).ok()?;
    let document = Document::parse(text.trim_start_matches('\u{feff}')).ok()?;
    let field = |name: &str| -> String {
        document
            .root_element()
            .children()
            .find(|node| node.has_tag_name(name))
            .and_then(|node| node.text())
            .unwrap_or_default()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .chars()
            .take(MAX_FIELD_CHARS)
            .collect()
    };
    // En cómics estadounidenses, "Volume" suele ser el año en que empezó la serie.
    let volume = Some(field("Volume")).filter(|volume| volume.len() < 4 && volume != "-1");
    Some(ComicInfo {
        details: Details {
            series: field("Series"),
            volume: volume.unwrap_or_default(),
            number: field("Number"),
            title: field("Title"),
            author: field("Writer"),
            publisher: field("Publisher"),
            genre: field("Genre"),
        },
        right_to_left: field("Manga") == "YesAndRightToLeft",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_known_fields() {
        let xml = "\u{feff}<?xml version=\"1.0\"?>
            <ComicInfo xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">
              <Series>Akira &amp; Kaneda</Series><Number>5</Number><Volume>1988</Volume>
              <Writer> Katsuhiro\n Otomo </Writer><Genre>Ciencia ficción, Acción</Genre>
              <Manga>YesAndRightToLeft</Manga><Otro>x</Otro>
            </ComicInfo>";
        let info = parse(xml.as_bytes()).unwrap();
        assert_eq!(info.details.series, "Akira & Kaneda");
        assert_eq!(
            (info.details.number.as_str(), info.details.volume.as_str()),
            ("5", "")
        );
        assert_eq!(info.details.author, "Katsuhiro Otomo");
        assert_eq!(info.details.genre, "Ciencia ficción, Acción");
        assert!(info.right_to_left);
    }

    #[test]
    fn ignores_unusable_files() {
        assert_eq!(parse(b"<ComicInfo><Series>"), None);
        assert_eq!(parse(b"\xff\xfe"), None);
        // Las entidades propias permiten ataques que agotan la memoria.
        let bomb = "<!DOCTYPE a [<!ENTITY x \"xxxx\">]><ComicInfo><Series>&x;</Series></ComicInfo>";
        assert_eq!(parse(bomb.as_bytes()), None);
        assert_eq!(parse(b"<ComicInfo/>"), Some(ComicInfo::default()));
    }

    #[test]
    fn finds_the_file_in_any_folder() {
        assert!(is_info_name("ComicInfo.xml"));
        assert!(is_info_name("Tomo 1\\comicinfo.XML"));
        assert!(!is_info_name("MiComicInfo.xml"));
    }
}
