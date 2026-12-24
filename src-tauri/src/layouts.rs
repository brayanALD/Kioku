//! Distribuciones Bento, tal como las ve la interfaz.

use comic_library::{Layout, Library, Tile, TileSize, TileTarget};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::{commands::with_library, state::AppState};

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutData {
    name: String,
    cell: u32,
    gap: u32,
    dense: bool,
    show_rest: bool,
    tiles: Vec<TileData>,
}

#[derive(Serialize)]
pub struct SavedLayout {
    id: i64,
    #[serde(flatten)]
    layout: LayoutData,
}

#[derive(Serialize, Deserialize)]
struct TileData {
    #[serde(with = "Target")]
    target: TileTarget,
    #[serde(with = "Size")]
    size: TileSize,
    featured: bool,
}

/// Enseña a `serde` a escribir los tipos de la biblioteca, que no lo conoce.
#[derive(Serialize, Deserialize)]
#[serde(remote = "TileSize", rename_all = "camelCase")]
enum Size {
    Small,
    Medium,
    Portrait,
    Tall,
    Wide,
    Large,
}

/// Se escribe como `{ "kind": "comic", "value": 5 }`.
#[derive(Serialize, Deserialize)]
#[serde(
    remote = "TileTarget",
    rename_all = "camelCase",
    tag = "kind",
    content = "value"
)]
enum Target {
    Continue,
    Comic(i64),
    Collection(i64),
    Series(String),
}

impl From<Layout> for LayoutData {
    fn from(layout: Layout) -> Self {
        let tile = |tile: Tile| TileData {
            target: tile.target,
            size: tile.size,
            featured: tile.featured,
        };
        Self {
            name: layout.name,
            cell: layout.cell,
            gap: layout.gap,
            dense: layout.dense,
            show_rest: layout.show_rest,
            tiles: layout.tiles.into_iter().map(tile).collect(),
        }
    }
}

impl From<LayoutData> for Layout {
    fn from(layout: LayoutData) -> Self {
        let tile = |tile: TileData| Tile {
            target: tile.target,
            size: tile.size,
            featured: tile.featured,
        };
        Self {
            name: layout.name,
            cell: layout.cell,
            gap: layout.gap,
            dense: layout.dense,
            show_rest: layout.show_rest,
            tiles: layout.tiles.into_iter().map(tile).collect(),
        }
    }
}

#[tauri::command]
pub fn layouts(state: State<'_, AppState>) -> Result<Vec<SavedLayout>, String> {
    let layouts = with_library(&state, Library::layouts)?;
    Ok(layouts
        .into_iter()
        .map(|(id, layout)| SavedLayout {
            id,
            layout: layout.into(),
        })
        .collect())
}

/// Crea una distribución o reemplaza la que tiene ese número.
#[tauri::command]
pub fn save_layout(
    state: State<'_, AppState>,
    id: Option<i64>,
    layout: LayoutData,
) -> Result<i64, String> {
    with_library(&state, |library| library.save_layout(id, &layout.into()))
}

#[tauri::command]
pub fn delete_layout(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    with_library(&state, |library| library.delete_layout(id))
}
