//! Portadas de la biblioteca: se crean al verse por primera vez y se guardan en caché.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use comic_core::messages;
use comic_formats::{ComicSource, PageImage};
use comic_imaging::{COVER, Front, LARGE_COVER, NEARBY, dimensions, front_of, is_strip};

use crate::state::{AppState, NewComic, new_id, open_source, size_of_page};

/// Páginas que se prueban si las primeras están dañadas.
const ATTEMPTS: usize = 3;

pub fn cover(state: &AppState, comic_id: i64, large: bool) -> Result<PageImage, String> {
    let (size, mark) = if large {
        (LARGE_COVER, "-grande")
    } else {
        (COVER, "")
    };
    let comic = state.comic(comic_id)?;
    let manga = comic.manga;
    let name = match comic.fingerprint {
        Some(fingerprint) => format!("{fingerprint}{mark}"),
        // Lectura guardada por una versión anterior: ahora se completa su ficha.
        None => {
            let mut source = open_source(&comic.path).map_err(|error| error.to_string())?;
            let (comic, _) = state.register(&NewComic::read(&comic.path, &mut *source)?)?;
            format!("{}{mark}", comic.fingerprint.unwrap_or_default())
        }
    };
    let cached = || read_cached(&state.covers_dir, &name, manga);
    if let Some(cover) = cached() {
        return Ok(cover);
    }

    let _turn = state.cover_turns.take();
    // Otra petición pudo crearla mientras se esperaba el turno.
    if let Some(cover) = cached() {
        return Ok(cover);
    }
    let mut source = open_source(&comic.path).map_err(|error| error.to_string())?;
    let (index, page) = (0..source.page_count().min(ATTEMPTS))
        .find_map(|index| Some((index, source.read_page(index).ok()?)))
        .ok_or(messages::NO_READABLE_PAGE)?;
    let (front, kind) = find_front(&mut *source, index, &page, manga);
    // AVIF y otras variantes que no sabemos reducir: las mostrará la propia ventana.
    let Ok(bytes) = comic_imaging::cover(&page.bytes, size, front) else {
        return Ok(page);
    };
    // Sin caché todo funciona, solo que más lento la próxima vez.
    if let Err(error) = write_whole(&cover_file(&state.covers_dir, &name, kind), &bytes) {
        eprintln!("No se pudo guardar una portada: {error}");
    }
    Ok(jpeg(bytes))
}

/// Final del nombre de una portada. De una cubierta desplegada se guarda la tapa, que está a un
/// lado o al otro según cómo se lea el cómic.
const WIDE: &str = "-ancha";
const LEFT: &str = "-izquierda";
const RIGHT: &str = "-derecha";

fn cover_file(folder: &Path, name: &str, kind: &str) -> PathBuf {
    folder.join(format!("{name}{kind}.jpg"))
}

/// Dónde está la tapa si la página es una cubierta desplegada, y con qué final se guarda.
fn find_front(
    source: &mut dyn ComicSource,
    index: usize,
    page: &PageImage,
    manga: bool,
) -> (Option<Front>, &'static str) {
    let Some(size) = dimensions(&page.bytes).filter(|(width, height)| width > height) else {
        return (None, "");
    };
    let next: Vec<_> = (index + 1..source.page_count().min(index + 1 + NEARBY))
        .filter_map(|next| size_of_page(source, next))
        .collect();
    let front = front_of(size, &next, manga);
    let kind = match front {
        Some(_) if manga => LEFT,
        Some(_) => RIGHT,
        None => WIDE,
    };
    (front, kind)
}

/// Las versiones anteriores guardaban enteras las tiras y las páginas anchas, sin decirlo en el
/// nombre: esas portadas se vuelven a crear.
fn read_cached(folder: &Path, name: &str, manga: bool) -> Option<PageImage> {
    let read = |kind| fs::read(cover_file(folder, name, kind)).ok();
    let usual = read("")
        .filter(|bytes| !dimensions(bytes).is_some_and(|size| is_strip(size) || size.0 > size.1));
    usual
        .or_else(|| read(if manga { LEFT } else { RIGHT }))
        .or_else(|| read(WIDE))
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
    use crate::test_support::{cbz, cbz_with_images, state};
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

    #[test]
    fn an_unfolded_jacket_shows_the_side_that_is_read_first() {
        let dir = TempDir::new().unwrap();
        let add = |name: &str, sizes: &[(u32, u32)]| {
            let path = dir.path().join(name);
            fs::write(&path, cbz_with_images(sizes)).unwrap();
            path
        };
        let jacket = add("a.cbz", &[(210, 150), (100, 150), (100, 150)]);
        let album = add("b.cbz", &[(210, 150), (210, 150), (210, 150)]);
        let state = state(&dir);
        let register = |path: &Path| {
            let mut source = open_source(path).unwrap();
            let comic = NewComic::read(path, &mut *source).unwrap();
            state.register(&comic).unwrap().0
        };
        let (jacket, album) = (register(&jacket), register(&album));
        let size = |id| dimensions(&cover(&state, id, false).unwrap().bytes).unwrap();
        let turn = |manga| {
            let library = state.library().unwrap();
            library.set_direction(&[jacket.id], Some(manga)).unwrap();
        };

        // Una portada entera, guardada por una versión anterior.
        let old = state
            .covers_dir
            .join(format!("{}.jpg", jacket.fingerprint.unwrap()));
        fs::create_dir_all(&state.covers_dir).unwrap();
        fs::write(&old, cover(&state, album.id, false).unwrap().bytes).unwrap();
        assert_eq!(size(album.id), (210, 150));

        assert_eq!(size(jacket.id), (100, 150));
        let western = cover(&state, jacket.id, false).unwrap().bytes;
        turn(true);
        assert_eq!(size(jacket.id), (100, 150));
        let manga = cover(&state, jacket.id, false).unwrap().bytes;
        assert_ne!(western, manga, "la tapa está al otro lado");
        turn(false);
        assert_eq!(cover(&state, jacket.id, false).unwrap().bytes, western);
    }
}
