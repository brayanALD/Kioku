//! Copia de seguridad: lo que una persona ha hecho con sus cómics, sin los cómics.
//!
//! Es un JSON. Al recuperarla, cada cómic se busca por su huella y luego por su ruta. Los que no
//! están en este equipo conservan su ficha: al importar su archivo, la recupera.

use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    path::{Component, Path, PathBuf, Prefix},
};

use comic_core::Details;
use rusqlite::{MAIN_DB, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

use crate::{
    Layout, Library, LibraryError, Places, Presence, Tile, TileSize, TileTarget,
    collections::valid_name,
    details::{DETAILS, read_details},
    folders::{is_inside, path_key},
    place_of,
};

/// Cambia cuando una versión anterior ya no entendería el archivo.
const VERSION: u32 = 1;
/// Ningún dato que escriba una persona es tan largo.
const MAX_TEXT: usize = 2000;

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub enum BackupError {
    #[error("Ese archivo no es una copia de Kioku.")]
    NotABackup,
    #[error("Esa copia es de una versión más reciente de Kioku.")]
    Newer,
    #[error("La copia está dañada y no se puede usar.")]
    Damaged,
}

/// Contenido de una copia, ya comprobado.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Backup {
    /// Versión del formato. Su nombre identifica el archivo.
    kioku: u32,
    /// Segundos desde 1970.
    pub created: i64,
    comics: Vec<SavedComic>,
    collections: Vec<SavedCollection>,
    layouts: Vec<SavedLayout>,
    folders: Vec<String>,
    /// Ajustes de la interfaz, que solo ella entiende.
    pub preferences: BTreeMap<String, String>,
}

/// Lo primero que se mira, por si el resto ha cambiado de forma.
#[derive(Deserialize)]
struct Header {
    kioku: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct SavedComic {
    path: String,
    fingerprint: Option<String>,
    pages: u32,
    page: u32,
    offset: f64,
    read_order: Option<i64>,
    read_at: Option<i64>,
    finished: bool,
    favorite: bool,
    details: SavedDetails,
    edited: bool,
    mode: SavedMode,
    /// Su archivo dice que es un manga.
    manga: bool,
    bookmarks: BTreeSet<u32>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct SavedDetails {
    series: String,
    volume: String,
    number: String,
    title: String,
    author: String,
    publisher: String,
    genre: String,
}

/// Tal como se guarda: sin sentido, nadie ha elegido nada.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct SavedMode {
    right_to_left: Option<bool>,
    view: Option<String>,
    first_alone: Option<bool>,
    trim: bool,
}

/// Los cómics se nombran por su puesto en la lista de la copia.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct SavedCollection {
    name: String,
    by_hand: Option<bool>,
    comics: Vec<usize>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct SavedLayout {
    name: String,
    cell: u32,
    gap: u32,
    dense: bool,
    show_rest: bool,
    tiles: Vec<SavedTile>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct SavedTile {
    target: SavedTarget,
    size: String,
    featured: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum SavedTarget {
    Continue,
    Comic(usize),
    Collection(usize),
    Series(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RestoreMode {
    /// Suma la copia a lo que hay. De cada cómic queda la lectura más reciente.
    Merge,
    /// Deja los cómics de la copia, las colecciones y las distribuciones como estaban en ella.
    /// Los cómics que no salen en la copia no se tocan.
    Replace,
}

/// Lo que cambia al recuperar una copia.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Restored {
    /// Cómics de la copia.
    pub total: usize,
    /// Ya estaban en la biblioteca y cambia algo en ellos.
    pub updated: usize,
    /// No estaban: se crea su ficha.
    pub added: usize,
    /// De los añadidos, aquellos cuyo archivo no está en este equipo.
    pub absent: usize,
    /// Colecciones nuevas o con cambios.
    pub collections: usize,
    /// Colecciones que desaparecen porque no salen en la copia.
    pub dropped: usize,
    pub layouts: usize,
    /// Carpetas de red que la copia añade y que Kioku visitaría más adelante.
    pub networks: Vec<String>,
}

impl Backup {
    pub fn parse(bytes: &[u8]) -> Result<Self, BackupError> {
        let header: Header = serde_json::from_slice(bytes).map_err(|_| BackupError::NotABackup)?;
        if header.kioku > VERSION {
            return Err(BackupError::Newer);
        }
        let mut backup: Self = serde_json::from_slice(bytes).map_err(|_| BackupError::Damaged)?;
        for comic in &mut backup.comics {
            comic.check()?;
        }
        if !backup
            .folders
            .iter()
            .all(|folder| is_usable(Path::new(folder)))
        {
            return Err(BackupError::Damaged);
        }
        Ok(backup)
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        // Solo hay textos, números y listas: escribirlos no puede fallar.
        serde_json::to_vec_pretty(self).unwrap_or_default()
    }

    pub fn comic_count(&self) -> usize {
        self.comics.len()
    }
}

impl SavedComic {
    /// Un archivo ajeno puede traer cualquier cosa: aquí se queda en lo que Kioku escribiría.
    fn check(&mut self) -> Result<(), BackupError> {
        if !is_usable(Path::new(&self.path)) || !self.offset.is_finite() {
            return Err(BackupError::Damaged);
        }
        self.pages = self.pages.clamp(1, i32::MAX as u32);
        self.fit(self.pages);
        self.read_order = self.read_order.map(|order| order.max(0));
        // Un modo a medias no se podría leer después: o está entero, o nadie lo ha elegido.
        self.mode = match self.mode.right_to_left {
            Some(_) => SavedMode {
                first_alone: Some(self.mode.first_alone.unwrap_or(true)),
                ..std::mem::take(&mut self.mode)
            },
            None => SavedMode::default(),
        };
        let details = &mut self.details;
        for text in [
            &mut details.series,
            &mut details.volume,
            &mut details.number,
            &mut details.title,
            &mut details.author,
            &mut details.publisher,
            &mut details.genre,
        ] {
            if let Some((end, _)) = text.char_indices().nth(MAX_TEXT) {
                text.truncate(end);
            }
        }
        Ok(())
    }

    /// Ajusta la lectura a un archivo con esas páginas.
    fn fit(&mut self, pages: u32) {
        self.page = self.page.min(pages.saturating_sub(1));
        self.offset = self.offset.clamp(0.0, 1.0);
        self.bookmarks.retain(|page| *page < pages);
    }

    /// Cómo queda un cómic de la biblioteca (`self`) al recuperar lo que la copia dice de él.
    fn with(&self, saved: &Self, mode: RestoreMode) -> Self {
        let mut next = match mode {
            RestoreMode::Replace => saved.clone(),
            RestoreMode::Merge => {
                let mut next = self.clone();
                if saved.is_newer_than(self) {
                    next.page = saved.page;
                    next.offset = saved.offset;
                    next.read_order = saved.read_order;
                    next.read_at = saved.read_at;
                }
                next.finished |= saved.finished;
                next.favorite |= saved.favorite;
                next.bookmarks.extend(&saved.bookmarks);
                if saved.edited && !self.edited {
                    next.details = saved.details.clone();
                    next.edited = true;
                }
                if self.mode.right_to_left.is_none() {
                    next.mode = saved.mode.clone();
                }
                next
            }
        };
        // El archivo es el de este equipo.
        next.path.clone_from(&self.path);
        next.fingerprint.clone_from(&self.fingerprint);
        next.pages = self.pages;
        next.manga = self.manga;
        next.fit(self.pages);
        // El orden se vuelve a calcular con las fechas: por sí solo no es un cambio.
        let was_opened = |comic: &Self| comic.read_order.is_some_and(|order| order > 0);
        if next.read_at == self.read_at && was_opened(&next) && was_opened(self) {
            next.read_order = self.read_order;
        }
        next
    }

    fn is_newer_than(&self, other: &Self) -> bool {
        match (self.read_order, other.read_order) {
            (None, _) => false,
            (Some(_), None) => true,
            (Some(_), Some(_)) => self.read_at > other.read_at,
        }
    }
}

impl Library {
    /// Reúne lo que se guarda en una copia. `preferences` son los ajustes de la interfaz.
    pub fn backup(&self, preferences: BTreeMap<String, String>) -> Result<Backup, LibraryError> {
        // Todo se lee del mismo instante, aunque a la vez se guarde el avance de una lectura.
        let _moment = self.connection.unchecked_transaction()?;
        let comics = self.saved_comics()?;
        let place: HashMap<i64, usize> = comics
            .iter()
            .enumerate()
            .map(|(index, (id, _))| (*id, index))
            .collect();
        let collections = self.collections()?;
        let shelf: HashMap<i64, usize> = collections
            .iter()
            .enumerate()
            .map(|(index, collection)| (collection.id, index))
            .collect();
        let layouts = self.layouts()?.into_iter().map(|(_, layout)| SavedLayout {
            tiles: layout
                .tiles
                .into_iter()
                .filter_map(|tile| {
                    let target = match tile.target {
                        TileTarget::Continue => SavedTarget::Continue,
                        TileTarget::Comic(id) => SavedTarget::Comic(*place.get(&id)?),
                        TileTarget::Collection(id) => SavedTarget::Collection(*shelf.get(&id)?),
                        TileTarget::Series(name) => SavedTarget::Series(name),
                    };
                    Some(SavedTile {
                        target,
                        size: tile.size.name().into(),
                        featured: tile.featured,
                    })
                })
                .collect(),
            name: layout.name,
            cell: layout.cell,
            gap: layout.gap,
            dense: layout.dense,
            show_rest: layout.show_rest,
        });
        Ok(Backup {
            kioku: VERSION,
            created: self
                .connection
                .query_row("SELECT unixepoch()", [], |row| row.get(0))?,
            layouts: layouts.collect(),
            collections: collections
                .into_iter()
                .map(|collection| SavedCollection {
                    name: collection.name,
                    by_hand: collection.by_hand,
                    comics: collection
                        .comics
                        .iter()
                        .filter_map(|id| place.get(id).copied())
                        .collect(),
                })
                .collect(),
            folders: self
                .folders()?
                .into_iter()
                .map(|folder| folder.path.to_string_lossy().into_owned())
                .collect(),
            comics: comics.into_iter().map(|(_, comic)| comic).collect(),
            preferences,
        })
    }

    /// Recupera una copia: entera o, si algo falla, nada. Con `rehearsal` solo dice qué
    /// cambiaría.
    pub fn restore(
        &self,
        backup: &Backup,
        mode: RestoreMode,
        rehearsal: bool,
    ) -> Result<Restored, LibraryError> {
        let transaction = self.connection.unchecked_transaction()?;
        let mut restored = Restored {
            total: backup.comics.len(),
            ..Restored::default()
        };
        let mut networks = BTreeSet::new();
        let ids = self.restore_comics(backup, mode, &mut restored, &mut networks)?;
        self.sort_readings()?;
        let collections = self.restore_collections(backup, mode, &ids, &mut restored)?;
        self.restore_layouts(backup, mode, &ids, &collections, &mut restored)?;
        self.restore_folders(backup, mode, &mut networks)?;
        restored.networks = networks.into_iter().collect();
        if rehearsal {
            transaction.rollback()?;
        } else {
            transaction.commit()?;
        }
        Ok(restored)
    }

    /// Guarda la biblioteca entera en otro archivo, para poder volver a ella.
    pub fn save_copy(&self, file: &Path) -> Result<(), LibraryError> {
        // SQLite no escribe sobre un archivo que ya existe.
        let _ = std::fs::remove_file(file);
        self.connection
            .execute("VACUUM INTO ?1", [file.to_string_lossy()])?;
        Ok(())
    }

    /// Deja la biblioteca como en un archivo de [`Self::save_copy`].
    pub fn return_to(&mut self, file: &Path) -> Result<(), LibraryError> {
        self.connection
            .restore(MAIN_DB, file, None::<fn(rusqlite::backup::Progress)>)?;
        Ok(())
    }

    fn saved_comics(&self) -> Result<Vec<(i64, SavedComic)>, LibraryError> {
        let mut bookmarks: HashMap<i64, BTreeSet<u32>> = HashMap::new();
        let mut statement = self
            .connection
            .prepare_cached("SELECT comic_id, page FROM bookmarks")?;
        let mut rows = statement.query([])?;
        while let Some(row) = rows.next()? {
            bookmarks
                .entry(row.get(0)?)
                .or_default()
                .insert(row.get(1)?);
        }
        let comics = self
            .connection
            .prepare_cached(&format!(
                "SELECT id, path, fingerprint, page_count, page, page_offset, read_order, read_at,
                     finished, favorite, edited, right_to_left, page_view, first_alone,
                     trim_margins, detected_rtl, {DETAILS}
                 FROM comics ORDER BY id"
            ))?
            .query_map([], read_saved)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(comics
            .into_iter()
            .map(|(id, comic)| {
                let bookmarks = bookmarks.remove(&id).unwrap_or_default();
                (id, SavedComic { bookmarks, ..comic })
            })
            .collect())
    }

    /// Devuelve la ficha que corresponde a cada cómic de la copia.
    fn restore_comics(
        &self,
        backup: &Backup,
        mode: RestoreMode,
        restored: &mut Restored,
        networks: &mut BTreeSet<String>,
    ) -> Result<Vec<Option<i64>>, LibraryError> {
        let current = self.saved_comics()?;
        let mut places = Places::default();
        let mut ids = Vec::with_capacity(backup.comics.len());
        for (saved, known) in backup.comics.iter().zip(pair(&current, &backup.comics)) {
            if let Some((id, comic)) = known.and_then(|index| current.get(index)) {
                let next = comic.with(saved, mode);
                if next != *comic {
                    self.write_comic(*id, &next)?;
                    restored.updated += 1;
                }
                ids.push(Some(*id));
                continue;
            }
            let path = Path::new(&saved.path);
            // A una carpeta de red no se llama sin que la persona lo sepa: podría no ser suya.
            let here = match network_of(path) {
                Some(network) => {
                    networks.insert(network);
                    false
                }
                None => places.presence(path) == Presence::Here,
            };
            let inserted = self.connection.execute(
                "INSERT OR IGNORE INTO comics (path, fingerprint, page_count, detected_rtl, lost)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    saved.path,
                    saved.fingerprint,
                    saved.pages,
                    saved.manga,
                    !here
                ],
            )?;
            if inserted == 0 {
                // Otro cómic ocupa ahora esa ruta.
                ids.push(None);
                continue;
            }
            let id = self.connection.last_insert_rowid();
            self.write_comic(id, saved)?;
            self.connection
                .execute("DELETE FROM removed_files WHERE path = ?1", [&saved.path])?;
            restored.added += 1;
            restored.absent += usize::from(!here);
            ids.push(Some(id));
        }
        Ok(ids)
    }

    /// Escribe lo que la persona ha hecho con un cómic. Su archivo no cambia.
    fn write_comic(&self, id: i64, comic: &SavedComic) -> Result<(), LibraryError> {
        let SavedComic { details, mode, .. } = comic;
        self.connection
            .prepare_cached(&format!(
                "UPDATE comics SET page = ?2, page_offset = ?3, read_order = ?4,
                     read_at = MIN(?5, unixepoch()), finished = ?6, favorite = ?7, edited = ?8,
                     right_to_left = ?9, page_view = ?10, first_alone = ?11, trim_margins = ?12,
                     ({DETAILS}) = (?13, ?14, ?15, ?16, ?17, ?18, ?19)
                 WHERE id = ?1"
            ))?
            .execute(params![
                id,
                comic.page,
                comic.offset,
                comic.read_order,
                comic.read_at,
                comic.finished,
                comic.favorite,
                comic.edited,
                mode.right_to_left,
                mode.view,
                mode.first_alone,
                mode.trim,
                details.series,
                details.volume,
                details.number,
                details.title,
                details.author,
                details.publisher,
                details.genre
            ])?;
        self.connection
            .execute("DELETE FROM bookmarks WHERE comic_id = ?1", [id])?;
        let mut statement = self
            .connection
            .prepare_cached("INSERT INTO bookmarks (comic_id, page) VALUES (?1, ?2)")?;
        for page in &comic.bookmarks {
            statement.execute(params![id, page])?;
        }
        Ok(())
    }

    /// Vuelve a numerar las lecturas por su fecha, mezclando las de aquí y las de la copia.
    fn sort_readings(&self) -> Result<(), LibraryError> {
        self.connection.execute(
            "UPDATE comics SET read_order = sorted.position
             FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY read_at, read_order, id) AS position
                   FROM comics WHERE read_order > 0) AS sorted
             WHERE comics.id = sorted.id",
            [],
        )?;
        Ok(())
    }

    fn restore_collections(
        &self,
        backup: &Backup,
        mode: RestoreMode,
        ids: &[Option<i64>],
        restored: &mut Restored,
    ) -> Result<Vec<Option<i64>>, LibraryError> {
        let before = self.collections()?;
        if mode == RestoreMode::Replace {
            self.connection.execute("DELETE FROM collections", [])?;
        }
        let mut found = Vec::with_capacity(backup.collections.len());
        for collection in &backup.collections {
            let Ok(name) = valid_name(&collection.name) else {
                found.push(None);
                continue;
            };
            let comics: Vec<i64> = collection
                .comics
                .iter()
                .filter_map(|index| ids.get(*index).copied().flatten())
                .collect();
            let known = self
                .connection
                .query_row(
                    "SELECT id FROM collections WHERE name = ?1",
                    [name],
                    |row| row.get(0),
                )
                .optional()?;
            let id = match known {
                Some(id) => id,
                None => {
                    self.connection.execute(
                        "INSERT INTO collections (name, by_hand) VALUES (?1, ?2)",
                        params![name, collection.by_hand],
                    )?;
                    self.connection.last_insert_rowid()
                }
            };
            self.insert_into_collection(id, &comics)?;
            found.push(Some(id));
        }
        // Al sustituirlas cambian sus números, pero eso no se ve.
        let seen = |collections: Vec<crate::Collection>| -> HashSet<_> {
            collections
                .into_iter()
                .map(|collection| (collection.name, collection.by_hand, collection.comics))
                .collect()
        };
        let (before, after) = (seen(before), seen(self.collections()?));
        restored.collections = after.difference(&before).count();
        restored.dropped = before
            .iter()
            .filter(|(name, ..)| !after.iter().any(|(other, ..)| other == name))
            .count();
        Ok(found)
    }

    fn restore_layouts(
        &self,
        backup: &Backup,
        mode: RestoreMode,
        ids: &[Option<i64>],
        collections: &[Option<i64>],
        restored: &mut Restored,
    ) -> Result<(), LibraryError> {
        if mode == RestoreMode::Replace {
            self.connection.execute("DELETE FROM bento_layouts", [])?;
        }
        let mut names: HashSet<String> = self
            .layouts()?
            .into_iter()
            .map(|(_, layout)| layout.name.to_lowercase())
            .collect();
        for saved in &backup.layouts {
            // Con el mismo nombre, manda la que ya hay.
            if valid_name(&saved.name).is_err() || !names.insert(saved.name.trim().to_lowercase()) {
                continue;
            }
            let tiles = saved.tiles.iter().filter_map(|tile| {
                let target = match &tile.target {
                    SavedTarget::Continue => TileTarget::Continue,
                    SavedTarget::Comic(index) => TileTarget::Comic(ids.get(*index).copied()??),
                    SavedTarget::Collection(index) => {
                        TileTarget::Collection(collections.get(*index).copied()??)
                    }
                    SavedTarget::Series(name) => TileTarget::Series(name.clone()),
                };
                Some(Tile {
                    target,
                    size: TileSize::from_name(&tile.size)?,
                    featured: tile.featured,
                })
            });
            self.write_layout(
                None,
                &Layout {
                    tiles: tiles.collect(),
                    name: saved.name.clone(),
                    cell: saved.cell,
                    gap: saved.gap,
                    dense: saved.dense,
                    show_rest: saved.show_rest,
                },
            )?;
            restored.layouts += 1;
        }
        Ok(())
    }

    fn restore_folders(
        &self,
        backup: &Backup,
        mode: RestoreMode,
        networks: &mut BTreeSet<String>,
    ) -> Result<(), LibraryError> {
        let before = self.folders()?;
        if mode == RestoreMode::Replace {
            self.connection.execute("DELETE FROM folders", [])?;
        }
        for folder in &backup.folders {
            let path = Path::new(folder);
            let known = before.iter().any(|other| is_inside(path, &other.path));
            if !known {
                networks.extend(network_of(path));
            }
            if known && mode == RestoreMode::Merge {
                continue;
            }
            self.connection
                .execute("INSERT OR IGNORE INTO folders (path) VALUES (?1)", [folder])?;
        }
        Ok(())
    }
}

/// Une cada cómic de la copia con uno de la biblioteca: primero el que tiene la misma huella y
/// la misma ruta, luego la misma huella y al final la misma ruta. Ninguno se usa dos veces.
fn pair(current: &[(i64, SavedComic)], saved: &[SavedComic]) -> Vec<Option<usize>> {
    let key = |comic: &SavedComic| path_key(Path::new(&comic.path));
    let mut by_path: HashMap<PathBuf, usize> = HashMap::new();
    let mut by_print: HashMap<&str, Vec<usize>> = HashMap::new();
    for (index, (_, comic)) in current.iter().enumerate() {
        by_path.insert(key(comic), index);
        if let Some(print) = &comic.fingerprint {
            by_print.entry(print).or_default().push(index);
        }
    }
    let mut found = vec![None; saved.len()];
    let mut taken = HashSet::new();
    let mut pass = |candidates: &dyn Fn(&SavedComic) -> Vec<usize>| {
        for (comic, found) in saved.iter().zip(&mut found) {
            if found.is_none() {
                *found = candidates(comic)
                    .into_iter()
                    .find(|index| taken.insert(*index));
            }
        }
    };
    let same_path = |comic: &SavedComic| by_path.get(&key(comic)).copied();
    let same_print = |comic: &SavedComic| -> Vec<usize> {
        let print = comic.fingerprint.as_deref();
        print
            .and_then(|print| by_print.get(print))
            .cloned()
            .unwrap_or_default()
    };
    pass(&|comic| {
        let path = same_path(comic);
        let mut prints = same_print(comic);
        prints.retain(|index| Some(*index) == path);
        prints
    });
    pass(&same_print);
    pass(&|comic| same_path(comic).into_iter().collect());
    found
}

/// Ruta que Kioku podría haber guardado: completa y de un disco o una carpeta de red.
fn is_usable(path: &Path) -> bool {
    match path.components().next() {
        Some(Component::Prefix(prefix)) => {
            path.has_root() && !matches!(prefix.kind(), Prefix::Verbatim(_) | Prefix::DeviceNS(_))
        }
        Some(Component::RootDir) => true,
        _ => false,
    }
}

/// Servidor y carpeta compartida, si la ruta es de red.
fn network_of(path: &Path) -> Option<String> {
    match path.components().next()? {
        Component::Prefix(prefix)
            if matches!(prefix.kind(), Prefix::UNC(..) | Prefix::VerbatimUNC(..)) =>
        {
            let place = place_of(path);
            Some(place.to_string_lossy().trim_end_matches('\\').to_owned())
        }
        _ => None,
    }
}

fn read_saved(row: &Row) -> rusqlite::Result<(i64, SavedComic)> {
    let details: Details = read_details(row, 16)?;
    let comic = SavedComic {
        path: row.get(1)?,
        fingerprint: row.get(2)?,
        pages: row.get(3)?,
        page: row.get(4)?,
        offset: row.get(5)?,
        read_order: row.get(6)?,
        read_at: row.get(7)?,
        finished: row.get(8)?,
        favorite: row.get(9)?,
        edited: row.get(10)?,
        mode: SavedMode {
            right_to_left: row.get(11)?,
            view: row.get(12)?,
            first_alone: row.get(13)?,
            trim: row.get(14)?,
        },
        manga: row.get(15)?,
        details: SavedDetails {
            series: details.series,
            volume: details.volume,
            number: details.number,
            title: details.title,
            author: details.author,
            publisher: details.publisher,
            genre: details.genre,
        },
        bookmarks: BTreeSet::new(),
    };
    Ok((row.get(0)?, comic))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{PageView, Progress, ReadingMode, testing::at};
    use tempfile::TempDir;

    fn open(dir: &TempDir, name: &str) -> Library {
        Library::open(&dir.path().join(name)).unwrap()
    }

    fn copy(library: &Library) -> Backup {
        Backup::parse(&library.backup(BTreeMap::new()).unwrap().to_bytes()).unwrap()
    }

    fn set_date(library: &Library, id: i64, read_at: i64) {
        library
            .connection
            .execute(
                "UPDATE comics SET read_at = ?2 WHERE id = ?1",
                params![id, read_at],
            )
            .unwrap();
    }

    /// Biblioteca con dos cómics, uno empezado y corregido, una colección y una distribución.
    fn sample(library: &Library) -> [i64; 2] {
        let add = |path: &str, print: &str| library.add(Path::new(path), print, 20).unwrap().0.id;
        let [a, b] = [add("C:/a.cbz", "aa"), add("C:/b.cbz", "bb")];
        let progress = Progress {
            page: 7,
            offset: 0.25,
            ended: true,
        };
        library.save_progress(a, progress).unwrap();
        library.set_bookmark(a, 3, true).unwrap();
        library.set_favorite(&[b], true).unwrap();
        let details = Details {
            series: "Ñandú".into(),
            ..Details::default()
        };
        library.edit_details(a, &details).unwrap();
        let mode = ReadingMode {
            right_to_left: Some(true),
            view: Some(PageView::Book),
            first_alone: false,
            trim: true,
        };
        library.set_reading_mode(&[a], mode).unwrap();
        let summer = library.create_collection("Verano", &[a, b]).unwrap();
        library.arrange_collection(summer, Some(&[b, a])).unwrap();
        let tile = |target| Tile {
            target,
            size: TileSize::Tall,
            featured: true,
        };
        let layout = Layout {
            name: "Mía".into(),
            cell: 130,
            gap: 16,
            dense: true,
            show_rest: true,
            tiles: vec![
                tile(TileTarget::Continue),
                tile(TileTarget::Comic(b)),
                tile(TileTarget::Collection(summer)),
                tile(TileTarget::Series("Ñandú".into())),
            ],
        };
        library.save_layout(None, &layout).unwrap();
        library.remember_folder(Path::new("C:/Cómics")).unwrap();
        [a, b]
    }

    #[test]
    fn everything_comes_back_in_an_empty_library() {
        let dir = TempDir::new().unwrap();
        let old = open(&dir, "viejo.db");
        let [a, b] = sample(&old);
        let backup = copy(&old);

        let new = open(&dir, "nuevo.db");
        // Otro cómic desplaza los números: nada debe depender de ellos.
        new.add(Path::new("C:/otro.cbz"), "zz", 5).unwrap();
        let restored = new.restore(&backup, RestoreMode::Merge, false).unwrap();
        assert_eq!((restored.total, restored.added, restored.absent), (2, 2, 2));
        assert_eq!((restored.collections, restored.layouts), (1, 1));

        let comics = new.comics().unwrap();
        let (a2, b2) = (&comics[1], &comics[2]);
        let mut expected = old.comic(a).unwrap().unwrap();
        expected.id = a2.id;
        expected.lost = true;
        assert_eq!(*a2, expected);
        assert!(b2.favorite && b2.read_order.is_none());
        assert_eq!(new.bookmarks(a2.id).unwrap(), [3]);
        assert_eq!(
            new.reading_mode(a2.id).unwrap(),
            old.reading_mode(a).unwrap()
        );
        let collection = new.collections().unwrap().remove(0);
        assert_eq!(collection.comics, [b2.id, a2.id]);
        assert_eq!(collection.by_hand, Some(true));
        let layout = new.layouts().unwrap().remove(0).1;
        assert_eq!(layout.tiles[1].target, TileTarget::Comic(b2.id));
        assert_eq!(
            layout.tiles[2].target,
            TileTarget::Collection(collection.id)
        );
        assert_eq!(new.folders().unwrap()[0].path, Path::new("C:/Cómics"));
        assert_ne!(b2.id, b);

        // En otro equipo están en otro sitio: al importarlos, recuperan su ficha.
        let (found, outcome) = new.add(Path::new("D:/Manga/a.cbz"), "aa", 20).unwrap();
        assert_eq!(outcome, crate::AddOutcome::Moved);
        assert_eq!((found.id, found.page, found.lost), (a2.id, 7, false));
    }

    /// Si falla, la base de datos guarda algo nuevo. Decide si es de la persona: entonces debe ir
    /// en la copia. Después, añádelo a esta lista.
    #[test]
    fn nothing_new_is_left_out_of_the_copy() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        let columns: Vec<String> = library
            .connection
            .prepare(
                "SELECT tables.name || '.' || columns.name
                 FROM sqlite_schema AS tables, pragma_table_info(tables.name) AS columns
                 WHERE tables.type = 'table' AND tables.name NOT LIKE 'sqlite_%'
                 ORDER BY 1",
            )
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        // `comics.lost`, `removed_files` y `folders.checked_at` solo valen en este equipo.
        let known = "bento_layouts.cell bento_layouts.dense bento_layouts.gap bento_layouts.id \
            bento_layouts.name bento_layouts.show_rest bento_tiles.collection_id \
            bento_tiles.comic_id bento_tiles.featured bento_tiles.layout_id bento_tiles.position \
            bento_tiles.series bento_tiles.size bookmarks.comic_id bookmarks.page \
            collection_comics.collection_id collection_comics.comic_id collection_comics.position \
            collections.by_hand collections.id collections.name comics.author \
            comics.detected_rtl comics.edited comics.favorite comics.fingerprint \
            comics.finished comics.first_alone comics.genre comics.id comics.lost comics.number \
            comics.page comics.page_count comics.page_offset comics.page_view comics.path \
            comics.publisher comics.read_at comics.read_order comics.right_to_left comics.series \
            comics.title comics.trim_margins comics.volume folders.checked_at folders.id \
            folders.path removed_files.path";
        assert_eq!(columns.join(" "), known);
    }

    #[test]
    fn a_fresh_copy_changes_nothing() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        sample(&library);
        let (backup, before) = (copy(&library), library.comics().unwrap());
        for mode in [RestoreMode::Merge, RestoreMode::Replace] {
            let restored = library.restore(&backup, mode, false).unwrap();
            assert_eq!((restored.updated, restored.added), (0, 0), "{mode:?}");
            assert_eq!((restored.collections, restored.dropped), (0, 0), "{mode:?}");
            assert_eq!(library.comics().unwrap(), before);
            assert_eq!(copy(&library).layouts, backup.layouts);
        }
    }

    #[test]
    fn merging_keeps_the_latest_reading_and_loses_nothing() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        let [a, b] = sample(&library);
        set_date(&library, a, 1000);
        let backup = copy(&library);

        // Desde la copia: `a` se siguió leyendo, `b` se empezó, y hay otra colección.
        library.save_progress(a, at(12)).unwrap();
        set_date(&library, a, 2000);
        library.save_progress(b, at(2)).unwrap();
        library.set_favorite(&[b], false).unwrap();
        library.set_bookmark(a, 5, true).unwrap();
        library.set_bookmark(a, 3, false).unwrap();
        library.create_collection("Nueva", &[a]).unwrap();
        let summer = library.collections().unwrap()[0].id;
        library.remove_from_collection(summer, &[a]).unwrap();

        let restored = library.restore(&backup, RestoreMode::Merge, false).unwrap();
        assert_eq!((restored.updated, restored.added), (2, 0));
        let read = |id| library.comic(id).unwrap().unwrap();
        assert_eq!((read(a).page, read(b).page), (12, 2));
        assert!(read(b).favorite);
        assert!(read(b).read_order > read(a).read_order);
        assert_eq!(library.bookmarks(a).unwrap(), [3, 5]);
        let collections = library.collections().unwrap();
        assert_eq!(collections.len(), 2);
        assert_eq!(collections[0].comics, [b, a]);
        assert_eq!((restored.collections, restored.dropped), (1, 0));
    }

    #[test]
    fn a_newer_reading_in_the_copy_wins() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        let [a, _] = sample(&library);
        set_date(&library, a, 5000);
        let backup = copy(&library);
        library.save_progress(a, at(1)).unwrap();
        set_date(&library, a, 100);
        library.restore(&backup, RestoreMode::Merge, false).unwrap();
        assert_eq!(library.comic(a).unwrap().unwrap().page, 7);
    }

    #[test]
    fn replacing_goes_back_but_never_removes_comics() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        let [a, b] = sample(&library);
        let backup = copy(&library);
        let before = library.comic(a).unwrap().unwrap();
        library.set_read(&[a, b], false).unwrap();
        library.edit_details(a, &Details::default()).unwrap();
        library.create_collection("Nueva", &[a]).unwrap();
        library.remove(&[b]).unwrap();
        let later = library.add(Path::new("C:/c.cbz"), "cc", 9).unwrap().0.id;

        let restored = library
            .restore(&backup, RestoreMode::Replace, false)
            .unwrap();
        assert_eq!((restored.updated, restored.added), (1, 1));
        assert_eq!(restored.dropped, 1);
        assert_eq!(library.comic(a).unwrap().unwrap(), before);
        assert!(library.comic(later).unwrap().is_some());
        let names: Vec<_> = library.collections().unwrap();
        assert_eq!(names.len(), 1);
        assert_eq!(
            names[0].comics.len(),
            2,
            "el que se quitó vuelve a su sitio"
        );
        assert!(library.removed_files().unwrap().is_empty());
    }

    #[test]
    fn a_rehearsal_tells_the_changes_without_making_them() {
        let dir = TempDir::new().unwrap();
        let old = open(&dir, "viejo.db");
        sample(&old);
        let backup = copy(&old);
        let new = open(&dir, "nuevo.db");
        let told = new.restore(&backup, RestoreMode::Merge, true).unwrap();
        assert!(new.comics().unwrap().is_empty() && new.collections().unwrap().is_empty());
        assert!(new.layouts().unwrap().is_empty() && new.folders().unwrap().is_empty());
        let done = new.restore(&backup, RestoreMode::Merge, false).unwrap();
        assert_eq!(told, done);
    }

    #[test]
    fn restoring_can_be_undone() {
        let dir = TempDir::new().unwrap();
        let mut library = open(&dir, "a.db");
        let [a, _] = sample(&library);
        let backup = copy(&library);
        library.save_progress(a, at(15)).unwrap();
        let before = library.comics().unwrap();
        let file = dir.path().join("antes.db");
        for _ in 0..2 {
            library.save_copy(&file).unwrap();
            library
                .restore(&backup, RestoreMode::Replace, false)
                .unwrap();
            assert_ne!(library.comics().unwrap(), before);
            library.return_to(&file).unwrap();
            assert_eq!(library.comics().unwrap(), before);
        }
        // Lo que se guarde después sigue funcionando y sigue ahí al reabrir.
        library.save_progress(a, at(16)).unwrap();
        drop(library);
        assert_eq!(open(&dir, "a.db").comic(a).unwrap().unwrap().page, 16);
    }

    #[test]
    fn copies_of_the_same_comic_do_not_mix_their_readings() {
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        let add = |path: &str| {
            let comic = library.add(Path::new(path), path, 20).unwrap().0;
            library
                .connection
                .execute(
                    "UPDATE comics SET fingerprint = 'igual' WHERE id = ?1",
                    [comic.id],
                )
                .unwrap();
            comic.id
        };
        let [a, b] = [add("C:/a.cbz"), add("C:/b.cbz")];
        library.save_progress(b, at(9)).unwrap();
        let backup = copy(&library);
        library.set_read(&[a, b], false).unwrap();
        library
            .restore(&backup, RestoreMode::Replace, false)
            .unwrap();
        let page = |id| library.comic(id).unwrap().unwrap().page;
        assert_eq!((page(a), page(b)), (0, 9));
    }

    #[test]
    fn rejects_files_that_are_not_a_copy() {
        let parse = |text: &str| Backup::parse(text.as_bytes()).unwrap_err();
        assert_eq!(parse("hola"), BackupError::NotABackup);
        assert_eq!(parse("{\"name\": \"otro\"}"), BackupError::NotABackup);
        assert_eq!(parse("{\"kioku\": 99, \"nuevo\": 1}"), BackupError::Newer);
        assert_eq!(parse("{\"kioku\": 1}"), BackupError::Damaged);
        let with = |path: &str| {
            let comic = serde_json::json!({ "path": path, "pages": 3 });
            serde_json::json!({
                "kioku": 1, "created": 0, "comics": [comic], "collections": [],
                "layouts": [], "folders": [], "preferences": {},
            })
            .to_string()
        };
        assert!(Backup::parse(with("C:/a.cbz").as_bytes()).is_ok());
        assert_eq!(parse(&with("a.cbz")), BackupError::Damaged);
        assert_eq!(parse(&with("")), BackupError::Damaged);
        #[cfg(windows)]
        for path in [r"\\.\PhysicalDrive0", r"\\?\GLOBALROOT\x", "C:a.cbz"] {
            assert_eq!(parse(&with(path)), BackupError::Damaged, "{path}");
        }
    }

    #[test]
    fn strange_values_never_reach_the_library() {
        let comic = serde_json::json!({
            "path": "C:/a.cbz", "pages": 0, "page": 900, "offset": 7.5, "read_order": -4,
            "read_at": 99_999_999_999_i64, "bookmarks": [1, 5000],
            "details": { "series": "x".repeat(9000) },
            "mode": { "right_to_left": true, "view": "inventada" },
        });
        let text = serde_json::json!({
            "kioku": 1, "created": 0, "comics": [comic], "folders": [], "preferences": {},
            "collections": [
                { "name": "  ", "by_hand": null, "comics": [0] },
                { "name": "Una", "by_hand": null, "comics": [0, 0, 77] },
            ],
            "layouts": [{
                "name": "L", "cell": 99999, "gap": 0, "dense": true, "show_rest": true,
                "tiles": [
                    { "target": { "comic": 77 }, "size": "tall", "featured": false },
                    { "target": { "collection": 0 }, "size": "tall", "featured": false },
                    { "target": "continue", "size": "enorme", "featured": false },
                    { "target": { "comic": 0 }, "size": "small", "featured": false },
                ],
            }],
        })
        .to_string();
        let backup = Backup::parse(text.as_bytes()).unwrap();
        let dir = TempDir::new().unwrap();
        let library = open(&dir, "a.db");
        library.restore(&backup, RestoreMode::Merge, false).unwrap();
        let comic = library.comics().unwrap().remove(0);
        assert_eq!(
            (comic.page, comic.page_count, comic.page_offset),
            (0, 1, 1.0)
        );
        assert_eq!(comic.details.series.len(), MAX_TEXT);
        assert!(comic.read_at < Some(99_999_999_999));
        assert_eq!(library.reading_mode(comic.id).unwrap().view, None);
        assert_eq!(library.collections().unwrap()[0].comics, [comic.id]);
        let layout = library.layouts().unwrap().remove(0).1;
        assert_eq!((layout.cell, layout.tiles.len()), (220, 1));
    }

    #[cfg(windows)]
    #[test]
    fn network_folders_are_announced_and_not_visited() {
        let dir = TempDir::new().unwrap();
        let old = open(&dir, "viejo.db");
        old.add(Path::new(r"\\servidor.invalid\cómics\a.cbz"), "a", 5)
            .unwrap();
        old.remember_folder(Path::new(r"\\otro.invalid\manga\serie"))
            .unwrap();
        let backup = copy(&old);
        let new = open(&dir, "nuevo.db");
        let start = std::time::Instant::now();
        let told = new.restore(&backup, RestoreMode::Merge, true).unwrap();
        assert!(start.elapsed().as_millis() < 500);
        assert_eq!(
            told.networks,
            [r"\\otro.invalid\manga", r"\\servidor.invalid\cómics"]
        );
        // En la biblioteca de siempre no hay nada nuevo que anunciar.
        let known = old.restore(&backup, RestoreMode::Merge, true).unwrap();
        assert!(known.networks.is_empty());
    }
}
