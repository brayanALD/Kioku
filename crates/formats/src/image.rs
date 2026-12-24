use std::path::Path;

/// Una página tal como está guardada o, si hubo que dibujarla, en BMP.
#[derive(Debug)]
pub struct PageImage {
    pub mime: &'static str,
    pub bytes: Vec<u8>,
}

/// Indica si una entrada del archivo parece una página por su nombre.
pub(crate) fn is_page_name(name: &str) -> bool {
    let hidden = name
        .split(['/', '\\'])
        .any(|part| part.starts_with('.') || part == "__MACOSX");
    let extension = Path::new(name)
        .extension()
        .and_then(|extension| extension.to_str())
        .map(str::to_ascii_lowercase);
    !hidden
        && matches!(
            extension.as_deref(),
            Some("jpg" | "jpeg" | "png" | "webp" | "avif" | "gif")
        )
}

/// Deduce el tipo de imagen por su contenido. Solo admite los formatos de la lista.
pub(crate) fn detect_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\xff\xd8\xff") {
        Some("image/jpeg")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("image/webp")
    } else if matches!(bytes.get(4..12), Some(b"ftypavif" | b"ftypavis")) {
        Some("image/avif")
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_pages_and_ignores_system_files() {
        assert!(is_page_name("Capítulo 1/001.JPG"));
        assert!(is_page_name("a.avif"));
        for name in [
            "ComicInfo.xml",
            "__MACOSX/001.jpg",
            "a/._001.jpg",
            "a.svg",
            "jpg",
        ] {
            assert!(!is_page_name(name), "{name}");
        }
    }

    #[test]
    fn detects_images_by_content() {
        assert_eq!(detect_mime(b"\xff\xd8\xff\xe0"), Some("image/jpeg"));
        assert_eq!(detect_mime(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(detect_mime(b"\0\0\0\x20ftypavif"), Some("image/avif"));
        assert_eq!(detect_mime(b"<svg onload=alert(1)>"), None);
        assert_eq!(detect_mime(b""), None);
    }
}
