// Evita que Windows abra una consola junto a la aplicación publicada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

/// Versión del motor. La interfaz la usa para comprobar que hay conexión con Rust.
#[tauri::command]
fn engine_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![engine_version])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");
}
