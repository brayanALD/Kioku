use std::path::Path;

use crate::{ComicFormat, naming::parse_name};

/// Datos que describen un cómic. Un texto vacío significa que no se conoce.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Details {
    pub series: String,
    pub volume: String,
    /// Número o capítulo. Puede ser un intervalo, como "1-10".
    pub number: String,
    pub title: String,
    pub author: String,
    pub publisher: String,
    pub genre: String,
}

/// Carpetas superiores en las que se busca lo que el nombre no dice.
const MAX_PARENTS: usize = 3;

impl Details {
    /// Deduce serie, volumen y número por el nombre del archivo y sus carpetas.
    ///
    /// En `Akira/Tomo 2/Capítulo 5`, el nombre da el número, y las carpetas el
    /// volumen y la serie.
    pub fn from_path(path: &Path) -> Self {
        let mut details = parse_name(&display_name(path));
        for folder in path.ancestors().skip(1).take(MAX_PARENTS) {
            if !details.series.is_empty() {
                break;
            }
            let Some(name) = folder.file_name() else {
                break;
            };
            let parent = parse_name(&name.to_string_lossy());
            details.series = parent.series;
            if details.volume.is_empty() {
                details.volume = parent.volume;
            }
        }
        details
    }

    /// Completa los datos que faltan con los de `other`.
    pub fn or(self, other: Self) -> Self {
        let pick = |own: String, other: String| if own.is_empty() { other } else { own };
        Self {
            series: pick(self.series, other.series),
            volume: pick(self.volume, other.volume),
            number: pick(self.number, other.number),
            title: pick(self.title, other.title),
            author: pick(self.author, other.author),
            publisher: pick(self.publisher, other.publisher),
            genre: pick(self.genre, other.genre),
        }
    }

    /// Nombre completo para mostrar: `Akira Vol. 2 #5: El despertar`.
    /// Si no hay ni serie ni título, es el nombre del archivo.
    pub fn label(&self, path: &Path) -> String {
        if self.series.is_empty() {
            return if self.title.is_empty() {
                display_name(path)
            } else {
                self.title.clone()
            };
        }
        let mut label = self.series.clone();
        if !self.volume.is_empty() {
            label += &format!(" Vol. {}", self.volume);
        }
        if !self.number.is_empty() {
            label += &format!(" #{}", self.number);
        }
        if !self.title.is_empty() && self.title != self.series {
            label += &format!(": {}", self.title);
        }
        label
    }
}

/// Nombre de un archivo sin su extensión, o el de una carpeta entero.
fn display_name(path: &Path) -> String {
    // "Vol. 2" es el nombre completo de una carpeta: no tiene extensión que quitar.
    let name = if ComicFormat::from_path(path).is_some() {
        path.file_stem()
    } else {
        path.file_name()
    };
    name.unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn label(path: &str) -> String {
        let path = Path::new(path);
        Details::from_path(path).label(path)
    }

    #[test]
    fn completes_the_name_with_the_folders() {
        assert_eq!(label("C:/Manga/Serie Ñandú/Capítulo 1"), "Serie Ñandú #1");
        assert_eq!(
            label("C:/Akira (1988)/Tomo 2/Capítulo 05.cbz"),
            "Akira Vol. 2 #5"
        );
        assert_eq!(label("C:/Akira/01 - El inicio.cbz"), "Akira #1: El inicio");
        assert_eq!(label("C:/Manga/Akira/Vol. 2"), "Akira Vol. 2");
        // Sin ninguna carpeta que dé la serie, queda el nombre original.
        assert_eq!(label("C:/01.cbz"), "01");
    }

    #[test]
    fn keeps_own_data_and_fills_the_gaps() {
        let own = Details {
            series: "Akira".into(),
            ..Details::default()
        };
        let other = Details {
            series: "Otra".into(),
            author: "Katsuhiro Otomo".into(),
            ..Details::default()
        };
        let merged = own.or(other);
        assert_eq!(
            (merged.series.as_str(), merged.author.as_str()),
            ("Akira", "Katsuhiro Otomo")
        );
    }
}
