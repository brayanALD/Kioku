//! Si un archivo está, falta o vive en una unidad que ahora no está conectada.

use std::{
    collections::HashMap,
    path::{Component, Path, PathBuf},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Presence {
    Here,
    /// Su unidad responde, pero él no está.
    Gone,
    /// No se sabe: su unidad o su carpeta de red no responde.
    Offline,
}

/// Recuerda qué unidades responden: preguntar por una carpeta de red apagada tarda, y basta
/// con hacerlo una vez en cada revisión.
#[derive(Default)]
pub struct Places(HashMap<PathBuf, bool>);

impl Places {
    pub fn presence(&mut self, path: &Path) -> Presence {
        let place = place_of(path);
        let responds = *self
            .0
            .entry(place)
            .or_insert_with_key(|place| matches!(place.try_exists(), Ok(true)));
        if !responds {
            return Presence::Offline;
        }
        match path.try_exists() {
            Ok(true) => Presence::Here,
            Ok(false) => Presence::Gone,
            Err(_) => Presence::Offline,
        }
    }
}

/// Carpetas donde macOS y Linux conectan las unidades externas, y cuántos nombres siguen
/// hasta la unidad.
const MOUNTS: [(&str, usize); 4] = [
    ("/Volumes", 1),
    ("/mnt", 1),
    ("/run/media", 2),
    ("/media", 2),
];

/// Unidad, carpeta de red o punto de conexión del que depende una ruta.
pub fn place_of(path: &Path) -> PathBuf {
    if let Some((mount, depth)) = MOUNTS.iter().find(|(mount, _)| path.starts_with(mount)) {
        let names = Path::new(mount).components().count() + depth;
        return path.components().take(names).collect();
    }
    path.components()
        .take_while(|part| matches!(part, Component::Prefix(_) | Component::RootDir))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn a_missing_file_is_not_the_same_as_a_disconnected_drive() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("a.cbz");
        std::fs::write(&file, "x").unwrap();
        let mut places = Places::default();
        assert_eq!(places.presence(&file), Presence::Here);
        assert_eq!(places.presence(&dir.path().join("b.cbz")), Presence::Gone);
        assert_eq!(
            places.presence(&dir.path().join("sin/carpeta.cbz")),
            Presence::Gone
        );
        assert_eq!(
            places.presence(Path::new("/Volumes/USB de prueba/a.cbz")),
            Presence::Offline
        );
    }

    #[cfg(windows)]
    #[test]
    fn a_drive_letter_and_a_network_folder_are_places() {
        let place = |path| place_of(Path::new(path));
        assert_eq!(place(r"E:\Cómics\a.cbz"), Path::new(r"E:\"));
        assert_eq!(
            place(r"\\servidor\cómics\serie\a.cbz"),
            Path::new(r"\\servidor\cómics\")
        );
        // Una letra que nadie usa: casi ningún equipo llega a tantas unidades.
        let free = ('G'..='Z')
            .rev()
            .map(|letter| PathBuf::from(format!(r"{letter}:\")))
            .find(|drive| !drive.exists());
        if let Some(drive) = free {
            let presence = Places::default().presence(&drive.join("a.cbz"));
            assert_eq!(presence, Presence::Offline);
        }
    }
}
