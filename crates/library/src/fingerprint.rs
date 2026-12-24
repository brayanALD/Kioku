use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::Path,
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
}
