//! Lo que se arrastra desde Windows hasta la ventana.
//!
//! La interfaz no recibe las rutas: solo sabe qué se está arrastrando, para decir qué pasará
//! al soltarlo, y después pide importar o abrir lo que se ha guardado aquí.

use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, DragDropEvent, Emitter, Manager};

use crate::state::AppState;

/// Aviso para la interfaz.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Drag {
    phase: Phase,
    /// Archivos y carpetas. Ninguno si lo arrastrado es otra cosa, como un texto.
    items: usize,
    /// Es un solo archivo: se puede abrir.
    single: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    Over,
    Left,
    Dropped,
}

impl Drag {
    fn new(phase: Phase, paths: &[PathBuf]) -> Self {
        Self {
            phase,
            items: paths.len(),
            single: matches!(paths, [path] if path.is_file()),
        }
    }
}

pub fn follow(app: &AppHandle, event: &DragDropEvent) {
    let drag = match event {
        DragDropEvent::Enter { paths, .. } => Drag::new(Phase::Over, paths),
        DragDropEvent::Leave => Drag::new(Phase::Left, &[]),
        DragDropEvent::Drop { paths, .. } => {
            app.state::<AppState>().keep_dropped(paths.clone());
            Drag::new(Phase::Dropped, paths)
        }
        // Se repite con cada movimiento del ratón y no dice nada nuevo.
        _ => return,
    };
    let _ = app.emit("drag", drag);
}
