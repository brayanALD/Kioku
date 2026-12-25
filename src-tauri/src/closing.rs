//! Cierre de la aplicación, en orden y sin dejar nada a medias.
//!
//! Al pedir que se cierre la ventana, esta espera. La interfaz guarda lo que tenga pendiente y
//! pregunta si algo se perdería; después el motor detiene lo que esté haciendo, suelta la base
//! de datos y termina. Si la interfaz no responde, Kioku se cierra igualmente.

use std::{sync::Mutex, thread, time::Duration};

use tauri::{AppHandle, Emitter, Manager, State};

use crate::{
    state::{AppState, lock},
    window::WindowMemory,
};

/// Lo que se espera a que la interfaz diga que se ha enterado.
const ANSWER: Duration = Duration::from_secs(2);
/// Lo que se espera a lo que esté en marcha, como el cómic que se está importando.
const WORK: Duration = Duration::from_secs(10);
/// Lo mismo si es Windows quien se apaga: concede unos cinco segundos.
const HURRY: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct Closing(Mutex<Stage>);

#[derive(Default)]
struct Stage {
    /// Distingue una petición de la siguiente.
    request: u32,
    waiting: bool,
    heard: bool,
    leaving: bool,
}

/// Alguien ha pedido cerrar la ventana.
pub fn request(app: &AppHandle) {
    let number = {
        let closing = app.state::<Closing>();
        let mut stage = lock(&closing.0);
        // Pedirlo otra vez no cambia nada: ya se está cerrando o preguntando.
        if stage.waiting {
            return;
        }
        stage.waiting = true;
        stage.heard = false;
        stage.request += 1;
        stage.request
    };
    let _ = app.emit("close-requested", ());
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(ANSWER);
        let ignored = {
            let closing = app.state::<Closing>();
            let stage = lock(&closing.0);
            stage.waiting && !stage.heard && stage.request == number
        };
        if ignored {
            leave(&app);
        }
    });
}

/// La interfaz se ha enterado: desde ahora manda ella. No es asíncrona a propósito, para que no
/// tenga que esperar a ningún otro trabajo.
#[tauri::command]
pub fn closing_heard(closing: State<'_, Closing>) {
    lock(&closing.0).heard = true;
}

/// Al final no se cierra.
#[tauri::command]
pub fn stay_open(closing: State<'_, Closing>) {
    lock(&closing.0).waiting = false;
}

#[tauri::command(async)]
pub fn close_app(app: AppHandle) {
    leave(&app);
}

fn leave(app: &AppHandle) {
    {
        let closing = app.state::<Closing>();
        let mut stage = lock(&closing.0);
        if std::mem::replace(&mut stage.leaving, true) {
            return;
        }
    }
    app.state::<AppState>().shut_down(WORK);
    app.exit(0);
}

/// Lo último antes de terminar el proceso. Cuando Windows se apaga, es lo único que se ejecuta.
pub fn finish(app: &AppHandle) {
    if let Some(memory) = app.try_state::<WindowMemory>() {
        memory.save();
    }
    if let Some(state) = app.try_state::<AppState>() {
        state.shut_down(HURRY);
    }
}
