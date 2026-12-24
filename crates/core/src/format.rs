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
}
