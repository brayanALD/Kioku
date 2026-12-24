//! Pruebas con carpetas de imágenes.

use std::fs;

use comic_formats::{ComicError, open};
use tempfile::TempDir;

const JPEG: &[u8] = b"\xff\xd8\xff\xe0 pagina";

#[test]
fn reads_the_images_of_a_folder_in_order() {
    let dir = TempDir::new().unwrap();
    let folder = dir.path().join("Vol. 2");
    fs::create_dir_all(folder.join("extras")).unwrap();
    for (name, tag) in [("10.jpg", "10"), ("2.jpg", "2"), ("1.JPG", "1")] {
        fs::write(folder.join(name), [JPEG, tag.as_bytes()].concat()).unwrap();
    }
    fs::write(folder.join("falsa.png"), "no soy una imagen").unwrap();
    fs::write(folder.join("Thumbs.db"), "x").unwrap();
    let info = "<ComicInfo><Series>Akira</Series></ComicInfo>";
    fs::write(folder.join("ComicInfo.xml"), info).unwrap();
    fs::write(folder.join("extras/0.jpg"), JPEG).unwrap();

    let mut comic = open(&folder).unwrap();
    assert_eq!(comic.page_count(), 4);
    assert_eq!(comic.info().unwrap().details.series, "Akira");
    for (index, tag) in ["1", "2", "10"].into_iter().enumerate() {
        let page = comic.read_page(index).unwrap();
        assert!(page.bytes.ends_with(tag.as_bytes()));
        assert_eq!(comic.read_page_start(index, 4).unwrap(), JPEG[..4]);
    }
    assert!(matches!(comic.read_page(3), Err(ComicError::InvalidImage)));

    // Una página borrada mientras se lee no afecta a las demás.
    fs::remove_file(folder.join("2.jpg")).unwrap();
    assert!(matches!(comic.read_page(1), Err(ComicError::NotFound)));
    assert!(comic.read_page(2).is_ok());
}

#[test]
fn a_folder_without_images_is_not_a_comic() {
    let dir = TempDir::new().unwrap();
    assert!(matches!(open(dir.path()), Err(ComicError::NoPages)));
}
