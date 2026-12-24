use std::path::Path;

/// Formatos contenedores que el proyecto contempla.
///
/// Reconocer un formato no implica que ya exista un lector para él.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ComicFormat {
    Zip,
    Rar,
    Tar,
    SevenZip,
    Pdf,
}

impl ComicFormat {
    /// Bytes iniciales que bastan para reconocer cualquier formato.
    pub const SIGNATURE_BYTES: usize = 262;

    /// Deduce el formato por la extensión, sin abrir el archivo.
    ///
    /// Es solo un primer filtro: el contenido debe validarse antes de procesarlo.
    pub fn from_path(path: &Path) -> Option<Self> {
        let extension = path.extension()?.to_str()?.to_ascii_lowercase();
        match extension.as_str() {
            "cbz" | "zip" => Some(Self::Zip),
            "cbr" | "rar" => Some(Self::Rar),
            "cbt" => Some(Self::Tar),
            "cb7" | "7z" => Some(Self::SevenZip),
            "pdf" => Some(Self::Pdf),
            _ => None,
        }
    }

    /// Reconoce el formato por los primeros bytes, que no engañan como la extensión.
    pub fn from_signature(header: &[u8]) -> Option<Self> {
        if header.starts_with(b"PK\x03\x04") || header.starts_with(b"PK\x05\x06") {
            Some(Self::Zip)
        } else if header.starts_with(b"Rar!\x1a\x07") {
            Some(Self::Rar)
        } else if header.starts_with(b"7z\xbc\xaf\x27\x1c") {
            Some(Self::SevenZip)
        } else if header.starts_with(b"%PDF-") {
            Some(Self::Pdf)
        } else if header.get(257..262) == Some(b"ustar") {
            Some(Self::Tar)
        } else {
            None
        }
    }

    /// Nombre breve para mostrar en mensajes.
    pub fn label(self) -> &'static str {
        match self {
            Self::Zip => "CBZ/ZIP",
            Self::Rar => "CBR/RAR",
            Self::Tar => "CBT/TAR",
            Self::SevenZip => "CB7/7Z",
            Self::Pdf => "PDF",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_every_supported_extension() {
        let cases = [
            ("a.cbz", ComicFormat::Zip),
            ("a.zip", ComicFormat::Zip),
            ("a.cbr", ComicFormat::Rar),
            ("a.rar", ComicFormat::Rar),
            ("a.cbt", ComicFormat::Tar),
            ("a.cb7", ComicFormat::SevenZip),
            ("a.7z", ComicFormat::SevenZip),
            ("a.pdf", ComicFormat::Pdf),
        ];
        for (name, expected) in cases {
            assert_eq!(ComicFormat::from_path(Path::new(name)), Some(expected));
        }
    }

    #[test]
    fn ignores_case_and_uses_only_the_last_extension() {
        let path = Path::new("Ñandú vol. 01.zip.CBR");
        assert_eq!(ComicFormat::from_path(path), Some(ComicFormat::Rar));
    }

    #[test]
    fn rejects_unknown_or_missing_extensions() {
        for name in ["notas.txt", "sin_extension", ".cbz", ""] {
            assert_eq!(ComicFormat::from_path(Path::new(name)), None);
        }
    }

    #[test]
    fn recognizes_signatures_and_rejects_unknown_content() {
        assert_eq!(
            ComicFormat::from_signature(b"PK\x03\x04rest"),
            Some(ComicFormat::Zip)
        );
        assert_eq!(
            ComicFormat::from_signature(b"Rar!\x1a\x07\x01\x00"),
            Some(ComicFormat::Rar)
        );
        let mut tar = vec![b'a'; 257];
        assert_eq!(ComicFormat::from_signature(&tar), None);
        tar.extend(b"ustar");
        assert_eq!(tar.len(), ComicFormat::SIGNATURE_BYTES);
        assert_eq!(ComicFormat::from_signature(&tar), Some(ComicFormat::Tar));
        assert_eq!(ComicFormat::from_signature(b"hola"), None);
        assert_eq!(ComicFormat::from_signature(b""), None);
    }
}
