//! Portadas de la biblioteca: se crean al verse por primera vez y se guardan en caché.

use std::{fs, io, path::Path};

use comic_formats::PageImage;
use comic_imaging::{COVER, LARGE_COVER};

use crate::state::{AppState, NewComic, new_id, open_source};

/// Páginas que se prueban si las primeras están dañadas.
const ATTEMPTS: usize = 3;

pub fn cover(state: &AppState, comic_id: i64, large: bool) -> Result<PageImage, String> {
    let (size, mark) = if large {
        (LARGE_COVER, "-grande")
    } else {
        (COVER, "")
    };
    let comic = state.comic(comic_id)?;
    let cached = match &comic.fingerprint {
        Some(fingerprint) => state.covers_dir.join(format!("{fingerprint}{mark}.jpg")),
        // Lectura guardada por una versión anterior: ahora se completa su ficha.
        None => {
            let mut source = open_source(&comic.path).map_err(|error| error.to_string())?;
            let (comic, _) = state.register(&NewComic::read(&comic.path, &mut *source)?)?;
            let fingerprint = comic.fingerprint.unwrap_or_default();
            state.covers_dir.join(format!("{fingerprint}{mark}.jpg"))
        }
    };
    if let Some(cover) = read_cached(&cached) {
        return Ok(cover);
    }

    let _turn = state.cover_turns.take();
    // Otra petición pudo crearla mientras se esperaba el turno.
    if let Some(cover) = read_cached(&cached) {
        return Ok(cover);
    }
    let mut source = open_source(&comic.path).map_err(|error| error.to_string())?;
    let page = (0..source.page_count().min(ATTEMPTS))
        .find_map(|index| source.read_page(index).ok())
        .ok_or("Ninguna de las primeras páginas se puede leer.")?;
    // AVIF y otras variantes que no sabemos reducir: las mostrará la propia ventana.
    let Ok(bytes) = comic_imaging::cover(&page.bytes, size) else {
        return Ok(page);
    };
    // Sin caché todo funciona, solo que más lento la próxima vez.
    if let Err(error) = write_whole(&cached, &bytes) {
        eprintln!("No se pudo guardar una portada: {error}");
    }
    Ok(jpeg(bytes))
}

/// Las tiras guardadas enteras por versiones anteriores se vuelven a crear.
fn read_cached(path: &Path) -> Option<PageImage> {
    fs::read(path)
        .ok()
        .filter(|bytes| !comic_imaging::dimensions(bytes).is_some_and(comic_imaging::is_strip))
        .map(jpeg)
}

fn jpeg(bytes: Vec<u8>) -> PageImage {
    PageImage {
        mime: "image/jpeg",
        bytes,
    }
}

/// Escribe con otro nombre y renombra: así nunca queda una portada a medias.
fn write_whole(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    // Nombre único: la misma portada podría estar creándose dos veces.
    let partial = path.with_extension(format!("{}.part", new_id()));
    fs::write(&partial, bytes)?;
    fs::rename(partial, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{cbz, state};
    use tempfile::TempDir;

    #[test]
    fn creates_a_cover_once_and_then_uses_the_cache() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("a.cbz");
        fs::write(&path, cbz(&["1.png"])).unwrap();
        let state = state(&dir);
        let mut source = open_source(&path).unwrap();
        let comic = NewComic::read(&path, &mut *source).unwrap();
        let (comic, _) = state.register(&comic).unwrap();

        let first = cover(&state, comic.id, false).unwrap();
        assert_eq!(first.mime, "image/jpeg");
        assert_eq!(fs::read_dir(&state.covers_dir).unwrap().count(), 1);

        cover(&state, comic.id, true).unwrap();
        assert_eq!(fs::read_dir(&state.covers_dir).unwrap().count(), 2);

        // Sin el archivo original, solo puede venir de la caché.
        fs::remove_file(&path).unwrap();
        assert_eq!(cover(&state, comic.id, false).unwrap().bytes, first.bytes);
        assert!(cover(&state, comic.id, true).is_ok());
        assert!(cover(&state, 999, false).is_err());
    }
}
