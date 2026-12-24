use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

const SAMPLE_BYTES: u64 = 64 * 1024;

/// Huella rápida: tamaño, principio y final del archivo.
///
/// No lee todo el contenido, así importar miles de cómics es ágil. En un ZIP el
/// final contiene el índice con la suma de control de cada página.
pub fn fingerprint(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let size = file.metadata()?.len();
    let mut hasher = blake3::Hasher::new();
    hasher.update(&size.to_le_bytes());

    let mut sample = Vec::new();
    file.by_ref().take(SAMPLE_BYTES).read_to_end(&mut sample)?;
    file.seek(SeekFrom::Start(size.saturating_sub(SAMPLE_BYTES)))?;
    file.take(SAMPLE_BYTES).read_to_end(&mut sample)?;
    hasher.update(&sample);
    Ok(hasher.finalize().to_hex().to_string())
}

/// Huella de una carpeta de imágenes: nombre y tamaño de cada página, en orden, y
/// el principio de la primera.
///
/// Cambia si se añade, quita o renombra una página, pero no al mover la carpeta.
pub fn folder_fingerprint(pages: &[PathBuf]) -> io::Result<String> {
    let mut hasher = blake3::Hasher::new();
    hasher.update(b"carpeta");
    for page in pages {
        let name = page.file_name().unwrap_or_default().to_string_lossy();
        // El tamaño del nombre evita confundir "ab" + "c" con "a" + "bc".
        hasher.update(&(name.len() as u64).to_le_bytes());
        hasher.update(name.as_bytes());
        hasher.update(&page.metadata()?.len().to_le_bytes());
    }
    if let Some(first) = pages.first() {
        let mut sample = Vec::new();
        File::open(first)?
            .take(SAMPLE_BYTES)
            .read_to_end(&mut sample)?;
        hasher.update(&sample);
    }
    Ok(hasher.finalize().to_hex().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn depends_on_the_content_and_not_on_the_name() {
        let dir = TempDir::new().unwrap();
        let print = |name: &str, content: &[u8]| {
            let path = dir.path().join(name);
            std::fs::write(&path, content).unwrap();
            fingerprint(&path).unwrap()
        };
        let mut content = vec![7; 300_000];
        let original = print("a", &content);
        assert_eq!(original, print("b", &content));
        *content.last_mut().unwrap() = 8;
        assert_ne!(original, print("c", &content));
        assert_ne!(print("d", b""), print("e", b"x"));
    }

    #[test]
    fn recognizes_a_moved_folder_and_notices_its_changes() {
        let dir = TempDir::new().unwrap();
        let print = |folder: &str, names: &[&str]| {
            let folder = dir.path().join(folder);
            std::fs::create_dir_all(&folder).unwrap();
            let pages: Vec<_> = names.iter().map(|name| folder.join(name)).collect();
            for page in &pages {
                std::fs::write(page, "x").unwrap();
            }
            folder_fingerprint(&pages).unwrap()
        };
        let original = print("a", &["1.jpg", "2.jpg"]);
        assert_eq!(original, print("b", &["1.jpg", "2.jpg"]));
        assert_ne!(original, print("c", &["1.jpg", "2.jpg", "3.jpg"]));
        assert_ne!(original, print("d", &["1.jpg", "3.jpg"]));
    }
}
