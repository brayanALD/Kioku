//! Sitio de la ventana, que se recuerda al cerrar, y pantalla completa en cualquier monitor.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
};

use serde::Serialize;
use tauri::{Monitor, PhysicalPosition, PhysicalSize, State, WebviewWindow, WindowEvent};

/// Parte de la ventana que debe caer dentro de un monitor para poder agarrarla.
const VISIBLE: i64 = 120;

/// Sitio de la ventana cuando no está maximizada, en píxeles reales.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Placement {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
}

impl Placement {
    /// Cinco números separados por espacios. Un texto dañado equivale a no tener nada.
    fn parse(text: &str) -> Option<Self> {
        let mut parts = text.split_whitespace();
        let placement = Self {
            x: parts.next()?.parse().ok()?,
            y: parts.next()?.parse().ok()?,
            width: parts.next()?.parse().ok()?,
            height: parts.next()?.parse().ok()?,
            maximized: parts.next()? == "1",
        };
        (parts.next().is_none() && placement.width > 0 && placement.height > 0).then_some(placement)
    }

    fn write(&self) -> String {
        let maximized = u8::from(self.maximized);
        format!(
            "{} {} {} {} {maximized}",
            self.x, self.y, self.width, self.height
        )
    }

    /// Indica si la barra de título se ve en ese monitor.
    fn reachable_in(&self, (x, y): (i32, i32), (width, height): (u32, u32)) -> bool {
        let (left, top) = (i64::from(self.x), i64::from(self.y));
        let (screen_left, screen_top) = (i64::from(x), i64::from(y));
        let shared = (left + i64::from(self.width)).min(screen_left + i64::from(width))
            - left.max(screen_left);
        shared >= VISIBLE
            && top >= screen_top - 10
            && top <= screen_top + i64::from(height) - VISIBLE
    }
}

/// Recuerda dónde estaba la ventana. Vive mientras dura la aplicación.
pub struct WindowMemory {
    file: PathBuf,
    state: Mutex<Remembered>,
}

#[derive(Default)]
struct Remembered {
    last: Option<Placement>,
    /// Se movió a otro monitor solo para la pantalla completa.
    away: bool,
}

impl WindowMemory {
    pub fn new(data_dir: &Path) -> Self {
        Self {
            file: data_dir.join("window.txt"),
            state: Mutex::default(),
        }
    }

    fn state(&self) -> MutexGuard<'_, Remembered> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Devuelve la ventana a su sitio, salvo que ese monitor ya no esté.
    pub fn restore(&self, window: &WebviewWindow) {
        let saved = fs::read_to_string(&self.file)
            .ok()
            .and_then(|text| Placement::parse(&text));
        let Some(placement) = saved else { return };
        let monitors = window.available_monitors().unwrap_or_default();
        let reachable = monitors.iter().any(|monitor| {
            let (position, size) = (monitor.position(), monitor.size());
            placement.reachable_in((position.x, position.y), (size.width, size.height))
        });
        if reachable && put(window, placement).is_ok() {
            self.state().last = Some(placement);
        }
    }

    /// Anota cada cambio de sitio y lo guarda al cerrar.
    pub fn follow(&self, window: &WebviewWindow, event: &WindowEvent) {
        match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => self.note(window),
            WindowEvent::CloseRequested { .. } => {
                if let Some(placement) = self.state().last
                    && let Err(error) = fs::write(&self.file, placement.write())
                {
                    eprintln!("No se pudo recordar el sitio de la ventana: {error}");
                }
            }
            _ => {}
        }
    }

    fn note(&self, window: &WebviewWindow) {
        // Minimizada o a pantalla completa, sus medidas no son las que hay que recordar.
        let special =
            window.is_minimized().unwrap_or(true) || window.is_fullscreen().unwrap_or(true);
        let mut state = self.state();
        if special || state.away {
            return;
        }
        if window.is_maximized().unwrap_or(false) {
            if let Some(last) = &mut state.last {
                last.maximized = true;
            }
            return;
        }
        if let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) {
            state.last = Some(Placement {
                x: position.x,
                y: position.y,
                width: size.width,
                height: size.height,
                maximized: false,
            });
        }
    }
}

/// Coloca la ventana. Maximizada, lo hace en el monitor donde está su sitio normal.
fn put(window: &WebviewWindow, placement: Placement) -> tauri::Result<()> {
    window.set_position(PhysicalPosition::new(placement.x, placement.y))?;
    window.set_size(PhysicalSize::new(placement.width, placement.height))?;
    if placement.maximized {
        window.maximize()?;
    }
    Ok(())
}

/// Monitor, tal como lo ve la interfaz.
#[derive(Serialize)]
pub struct Screen {
    /// Nombre que le da el sistema; sirve para volver a encontrarlo.
    name: String,
    width: u32,
    height: u32,
    primary: bool,
}

#[tauri::command(async)]
pub fn screens(window: WebviewWindow) -> Vec<Screen> {
    let primary = window.primary_monitor().ok().flatten();
    let is_primary = |monitor: &Monitor| {
        primary
            .as_ref()
            .is_some_and(|other| other.name() == monitor.name())
    };
    window
        .available_monitors()
        .unwrap_or_default()
        .iter()
        .filter_map(|monitor| {
            Some(Screen {
                name: monitor.name()?.clone(),
                width: monitor.size().width,
                height: monitor.size().height,
                primary: is_primary(monitor),
            })
        })
        .collect()
}

/// Pone o quita la pantalla completa. Con `screen`, en ese monitor si está conectado.
#[tauri::command(async)]
pub fn set_fullscreen(
    window: WebviewWindow,
    memory: State<'_, WindowMemory>,
    fullscreen: bool,
    screen: Option<String>,
) -> Result<(), String> {
    let change = || {
        if fullscreen {
            enter(&window, &memory, screen.as_deref())
        } else {
            leave(&window, &memory)
        }
    };
    change().map_err(|error| format!("No se pudo cambiar a pantalla completa: {error}"))
}

fn enter(window: &WebviewWindow, memory: &WindowMemory, screen: Option<&str>) -> tauri::Result<()> {
    let here = window.current_monitor()?;
    let target = window.available_monitors()?.into_iter().find(|monitor| {
        monitor.name().map(String::as_str) == screen
            && here
                .as_ref()
                .is_none_or(|here| here.name() != monitor.name())
    });
    if let Some(target) = target {
        memory.state().away = true;
        // El sistema amplía la ventana en el monitor donde está.
        window.unmaximize()?;
        let corner = target.position();
        window.set_position(PhysicalPosition::new(corner.x + 40, corner.y + 40))?;
    }
    window.set_fullscreen(true)
}

fn leave(window: &WebviewWindow, memory: &WindowMemory) -> tauri::Result<()> {
    window.set_fullscreen(false)?;
    let (away, last) = {
        let mut state = memory.state();
        (std::mem::take(&mut state.away), state.last)
    };
    match last {
        Some(placement) if away => put(window, placement),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLACEMENT: Placement = Placement {
        x: -1800,
        y: 60,
        width: 1500,
        height: 1000,
        maximized: true,
    };

    #[test]
    fn remembers_the_placement_as_text() {
        assert_eq!(Placement::parse(&PLACEMENT.write()), Some(PLACEMENT));
        for damaged in ["", "1 2 3", "a b c d e", "1 2 0 5 0", "1 2 3 4 0 9"] {
            assert_eq!(Placement::parse(damaged), None, "{damaged}");
        }
    }

    #[test]
    fn only_returns_to_a_connected_monitor() {
        let left = ((-1920, 0), (1920, 1080));
        let main = ((0, 0), (1920, 1080));
        assert!(PLACEMENT.reachable_in(left.0, left.1));
        assert!(!PLACEMENT.reachable_in(main.0, main.1));
        // Debajo del borde inferior no se podría agarrar la barra de título.
        let low = Placement {
            y: 1070,
            ..PLACEMENT
        };
        assert!(!low.reachable_in(left.0, left.1));
    }
}
