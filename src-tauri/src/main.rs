// Evita que Windows abra una consola junto a la aplicación publicada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod page_protocol;
mod state;

use tauri::Manager;

use state::AppState;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol(
            page_protocol::SCHEME,
            |context, request, responder| {
                let app = context.app_handle().clone();
                // Descomprimir una página no debe detener la ventana.
                tauri::async_runtime::spawn_blocking(move || {
                    let state = app.state::<AppState>();
                    responder.respond(page_protocol::respond(&state, request.uri().path()));
                });
            },
        )
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            app.manage(AppState::new(&data_dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::startup_comic,
            commands::pick_comic,
            commands::last_read,
            commands::continue_reading,
            commands::save_progress,
            commands::close_comic,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");
}
