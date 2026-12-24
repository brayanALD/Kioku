//! Lectura continua de archivos sólidos, en los que cada página depende de las
//! anteriores.

use std::collections::{HashSet, VecDeque};

use crate::ComicError;

/// Páginas descomprimidas de una en una, con su posición dentro del archivo.
pub(crate) type Stream = Box<dyn Iterator<Item = Result<(usize, Vec<u8>), ComicError>> + Send>;

/// Páginas recientes que se guardan para poder retroceder.
const MAX_RECENT_BYTES: usize = 64 * 1024 * 1024;

/// Dos lecturas independientes: averiguar el tamaño de todas las páginas no debe
/// hacer retroceder a la que se está leyendo.
pub(crate) struct SolidReader {
    pub(crate) pages: Session,
    pub(crate) sizes: Session,
}

impl SolidReader {
    pub(crate) fn new() -> Self {
        Self {
            pages: Session::new(MAX_RECENT_BYTES),
            sizes: Session::new(0),
        }
    }
}

/// Una lectura en marcha.
///
/// Para ver una página hay que descomprimir todas las anteriores. Por eso se
/// continúa desde la última leída y solo se vuelve a empezar para retroceder
/// más allá de las páginas recientes.
pub(crate) struct Session {
    running: Option<Stream>,
    /// Primera posición del archivo que aún no se ha leído.
    next: usize,
    recent: VecDeque<(usize, Vec<u8>)>,
    max_recent_bytes: usize,
    /// Páginas que ya fallaron: repetir todo el recorrido no las arreglaría.
    damaged: HashSet<usize>,
}

/// Página que se busca y el tramo del archivo que hay que recorrer.
pub(crate) struct Target {
    pub(crate) wanted: usize,
    /// Desde dónde empezaría una lectura nueva.
    pub(crate) start: usize,
    /// Última página del archivo.
    pub(crate) last: usize,
}

impl Session {
    fn new(max_recent_bytes: usize) -> Self {
        Self {
            running: None,
            next: 0,
            recent: VecDeque::new(),
            max_recent_bytes,
            damaged: HashSet::new(),
        }
    }

    /// `begin` crea una lectura nueva a partir de `target.start`.
    pub(crate) fn read(
        &mut self,
        target: Target,
        begin: impl FnOnce() -> Result<Stream, ComicError>,
    ) -> Result<Vec<u8>, ComicError> {
        let Target {
            wanted,
            start,
            last,
        } = target;
        if let Some((_, bytes)) = self.recent.iter().find(|(page, _)| *page == wanted) {
            return Ok(bytes.clone());
        }
        if self.damaged.contains(&wanted) {
            return Err(ComicError::Damaged);
        }
        // Hay que retroceder, o empezar más adelante ahorra camino.
        if wanted < self.next || self.next < start {
            self.running = None;
        }
        let running = match &mut self.running {
            Some(running) => running,
            stopped => {
                self.next = start;
                stopped.insert(begin()?)
            }
        };

        let mut failure = None;
        let found = loop {
            match running.next() {
                Some(Ok((page, bytes))) => {
                    self.next = page + 1;
                    let found = (page == wanted).then(|| bytes.clone());
                    remember(&mut self.recent, self.max_recent_bytes, page, bytes);
                    if page >= wanted {
                        break found;
                    }
                }
                Some(Err(error)) => failure = Some(error),
                None => {
                    self.running = None;
                    break None;
                }
            }
        };
        if self.next > last {
            // No queda nada por leer: se libera la memoria de la descompresión.
            self.running = None;
        }
        found.ok_or_else(|| {
            let failure = failure.unwrap_or(ComicError::Damaged);
            // Un fallo de lectura, como desconectar una USB, puede ser pasajero.
            if !matches!(failure, ComicError::Io(_) | ComicError::NotFound) {
                self.damaged.insert(wanted);
            }
            failure
        })
    }
}

/// Guarda una página y olvida las más antiguas si se supera el límite.
fn remember(
    recent: &mut VecDeque<(usize, Vec<u8>)>,
    max_bytes: usize,
    page: usize,
    bytes: Vec<u8>,
) {
    recent.retain(|(kept, _)| *kept != page);
    recent.push_back((page, bytes));
    let mut total: usize = recent.iter().map(|(_, bytes)| bytes.len()).sum();
    while total > max_bytes {
        let Some((_, oldest)) = recent.pop_front() else {
            break;
        };
        total -= oldest.len();
    }
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use super::*;

    #[test]
    fn forgets_the_oldest_pages_when_the_limit_is_reached() {
        let mut recent = VecDeque::new();
        for page in [1, 2, 3, 2] {
            remember(&mut recent, 10, page, vec![0; 4]);
        }
        let kept: Vec<_> = recent.iter().map(|(page, _)| *page).collect();
        assert_eq!(kept, [3, 2]);
        remember(&mut recent, 10, 9, vec![0; 11]);
        assert!(recent.is_empty());
    }

    #[test]
    fn restarts_only_when_it_has_to() {
        let mut session = Session::new(2);
        let starts = Cell::new(0);
        // Dos bloques independientes: las páginas 0 a 4 y las 5 a 9.
        let mut read = |wanted: usize| {
            let start = wanted / 5 * 5;
            let target = Target {
                wanted,
                start,
                last: 9,
            };
            session.read(target, || {
                starts.set(starts.get() + 1);
                Ok(Box::new(
                    (start..10).map(|page| Ok((page, vec![page as u8]))),
                ))
            })
        };
        for (wanted, expected_starts) in [
            (0, 1),
            (2, 1), // Continúa.
            (1, 1), // Reciente.
            (0, 2), // Retrocede.
            (7, 3), // Salta al segundo bloque.
            (8, 3),
        ] {
            assert_eq!(read(wanted).unwrap(), [wanted as u8]);
            assert_eq!(starts.get(), expected_starts, "página {wanted}");
        }
    }
}
