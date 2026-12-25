//! Distribuciones Bento: qué tarjetas se ven, en qué orden y con qué tamaño.

use rusqlite::{Row, params, types::Type};

use crate::{
    Library, LibraryError,
    collections::{name_error, valid_name},
};

/// Ancho de una celda y espacio entre tarjetas, en píxeles.
const CELL: (u32, u32) = (90, 220);
const GAP: (u32, u32) = (4, 28);

/// Lo que muestra una tarjeta.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TileTarget {
    /// La lectura a medias más reciente, sea la que sea.
    Continue,
    Comic(i64),
    Collection(i64),
    Series(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TileSize {
    Small,
    Medium,
    Portrait,
    Tall,
    Wide,
    Large,
}

impl TileSize {
    const NAMES: [(Self, &str); 6] = [
        (Self::Small, "small"),
        (Self::Medium, "medium"),
        (Self::Portrait, "portrait"),
        (Self::Tall, "tall"),
        (Self::Wide, "wide"),
        (Self::Large, "large"),
    ];

    pub(crate) fn name(self) -> &'static str {
        Self::NAMES
            .iter()
            .find(|(size, _)| *size == self)
            .map_or("medium", |(_, name)| name)
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        Self::NAMES
            .iter()
            .find(|(_, known)| *known == name)
            .map(|(size, _)| *size)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tile {
    pub target: TileTarget,
    pub size: TileSize,
    /// Lleva la marca de destacado.
    pub featured: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Layout {
    pub name: String,
    pub cell: u32,
    pub gap: u32,
    /// Las tarjetas pequeñas suben a rellenar los huecos.
    pub dense: bool,
    /// Tras las tarjetas elegidas sigue el resto de la biblioteca.
    pub show_rest: bool,
    pub tiles: Vec<Tile>,
}

impl Library {
    /// Distribuciones guardadas, con su número, en orden de creación.
    pub fn layouts(&self) -> Result<Vec<(i64, Layout)>, LibraryError> {
        let mut layouts = self
            .connection
            .prepare_cached(
                "SELECT id, name, cell, gap, dense, show_rest FROM bento_layouts ORDER BY id",
            )?
            .query_map([], |row| {
                let layout = Layout {
                    name: row.get(1)?,
                    cell: row.get(2)?,
                    gap: row.get(3)?,
                    dense: row.get(4)?,
                    show_rest: row.get(5)?,
                    tiles: Vec::new(),
                };
                Ok((row.get(0)?, layout))
            })?
            .collect::<Result<Vec<(i64, Layout)>, _>>()?;
        let mut statement = self.connection.prepare_cached(
            "SELECT size, featured, comic_id, collection_id, series
             FROM bento_tiles WHERE layout_id = ?1 ORDER BY position",
        )?;
        for (id, layout) in &mut layouts {
            layout.tiles = statement
                .query_map([*id], read_tile)?
                .collect::<Result<_, _>>()?;
        }
        Ok(layouts)
    }

    /// Guarda una distribución nueva, o reemplaza la que tiene ese número.
    pub fn save_layout(&self, id: Option<i64>, layout: &Layout) -> Result<i64, LibraryError> {
        // Si algo falla a medias, se conserva la distribución anterior.
        let transaction = self.connection.unchecked_transaction()?;
        let id = self.write_layout(id, layout)?;
        transaction.commit()?;
        Ok(id)
    }

    /// Quien llama abre la transacción.
    pub(crate) fn write_layout(
        &self,
        id: Option<i64>,
        layout: &Layout,
    ) -> Result<i64, LibraryError> {
        let name = valid_name(&layout.name)?;
        let id: i64 = self
            .connection
            .query_row(
                "INSERT INTO bento_layouts (id, name, cell, gap, dense, show_rest)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT (id) DO UPDATE SET name = excluded.name, cell = excluded.cell,
                     gap = excluded.gap, dense = excluded.dense, show_rest = excluded.show_rest
                 RETURNING id",
                params![
                    id,
                    name,
                    layout.cell.clamp(CELL.0, CELL.1),
                    layout.gap.clamp(GAP.0, GAP.1),
                    layout.dense,
                    layout.show_rest
                ],
                |row| row.get(0),
            )
            .map_err(name_error)?;
        self.connection
            .execute("DELETE FROM bento_tiles WHERE layout_id = ?1", [id])?;
        let mut statement = self.connection.prepare_cached(
            "INSERT INTO bento_tiles
                 (layout_id, position, size, featured, comic_id, collection_id, series)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )?;
        for (position, tile) in layout.tiles.iter().enumerate() {
            let (comic, collection, series) = match &tile.target {
                TileTarget::Continue => (None, None, None),
                TileTarget::Comic(comic) => (Some(comic), None, None),
                TileTarget::Collection(collection) => (None, Some(collection), None),
                TileTarget::Series(series) => (None, None, Some(series)),
            };
            statement.execute(params![
                id,
                position as i64,
                tile.size.name(),
                tile.featured,
                comic,
                collection,
                series
            ])?;
        }
        Ok(id)
    }

    pub fn delete_layout(&self, id: i64) -> Result<(), LibraryError> {
        self.connection
            .execute("DELETE FROM bento_layouts WHERE id = ?1", [id])?;
        Ok(())
    }
}

fn read_tile(row: &Row) -> rusqlite::Result<Tile> {
    let size: String = row.get(0)?;
    let target = if let Some(comic) = row.get(2)? {
        TileTarget::Comic(comic)
    } else if let Some(collection) = row.get(3)? {
        TileTarget::Collection(collection)
    } else if let Some(series) = row.get(4)? {
        TileTarget::Series(series)
    } else {
        TileTarget::Continue
    };
    Ok(Tile {
        target,
        size: TileSize::from_name(&size)
            .ok_or_else(|| rusqlite::Error::InvalidColumnType(0, size, Type::Text))?,
        featured: row.get(1)?,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use tempfile::TempDir;

    fn tile(target: TileTarget, size: TileSize) -> Tile {
        Tile {
            target,
            size,
            featured: size == TileSize::Tall,
        }
    }

    fn layout(name: &str, tiles: Vec<Tile>) -> Layout {
        Layout {
            name: name.into(),
            cell: 130,
            gap: 16,
            dense: true,
            show_rest: false,
            tiles,
        }
    }

    #[test]
    fn saves_replaces_and_deletes_layouts() {
        let dir = TempDir::new().unwrap();
        let file = dir.path().join("kioku.db");
        let library = Library::open(&file).unwrap();
        let comic = library.add(Path::new("C:/a.cbz"), "a", 10).unwrap().0.id;
        let collection = library.create_collection("Verano", &[comic]).unwrap();
        let mut home = layout(
            "Portada",
            vec![
                tile(TileTarget::Continue, TileSize::Large),
                tile(TileTarget::Comic(comic), TileSize::Tall),
                tile(TileTarget::Collection(collection), TileSize::Wide),
                tile(TileTarget::Series("Kumo".into()), TileSize::Medium),
            ],
        );
        let id = library.save_layout(None, &home).unwrap();
        let other = library.save_layout(None, &layout("Otra", vec![])).unwrap();

        home.tiles.reverse();
        home.gap = 24;
        assert_eq!(library.save_layout(Some(id), &home).unwrap(), id);
        drop(library);

        let library = Library::open(&file).unwrap();
        let saved = library.layouts().unwrap();
        assert_eq!(saved, [(id, home), (other, layout("Otra", vec![]))]);

        library.delete_layout(id).unwrap();
        assert_eq!(library.layouts().unwrap().len(), 1);
        assert_eq!(library.comics().unwrap().len(), 1, "los cómics no se tocan");
    }

    #[test]
    fn forgets_tiles_of_removed_comics_and_collections() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let comic = library.add(Path::new("C:/a.cbz"), "a", 10).unwrap().0.id;
        let collection = library.create_collection("Verano", &[]).unwrap();
        let series = tile(TileTarget::Series("Kumo".into()), TileSize::Small);
        let tiles = vec![
            tile(TileTarget::Comic(comic), TileSize::Small),
            tile(TileTarget::Collection(collection), TileSize::Small),
            series.clone(),
        ];
        library.save_layout(None, &layout("A", tiles)).unwrap();

        library.remove(&[comic]).unwrap();
        library.delete_collection(collection).unwrap();
        assert_eq!(library.layouts().unwrap()[0].1.tiles, [series]);
    }

    #[test]
    fn a_failed_save_keeps_the_previous_layout() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let good = layout("A", vec![tile(TileTarget::Continue, TileSize::Large)]);
        let id = library.save_layout(None, &good).unwrap();

        let missing = layout("A", vec![tile(TileTarget::Comic(99), TileSize::Small)]);
        assert!(library.save_layout(Some(id), &missing).is_err());
        assert!(matches!(
            library.save_layout(None, &layout(" a ", vec![])),
            Err(LibraryError::RepeatedName)
        ));
        assert!(matches!(
            library.save_layout(None, &layout(" ", vec![])),
            Err(LibraryError::EmptyName)
        ));
        assert_eq!(library.layouts().unwrap(), [(id, good)]);
    }

    #[test]
    fn limits_the_measures() {
        let dir = TempDir::new().unwrap();
        let library = Library::open(&dir.path().join("kioku.db")).unwrap();
        let mut wild = layout("A", vec![]);
        (wild.cell, wild.gap) = (0, 9999);
        library.save_layout(None, &wild).unwrap();
        let saved = &library.layouts().unwrap()[0].1;
        assert_eq!((saved.cell, saved.gap), (CELL.0, GAP.1));
    }
}
