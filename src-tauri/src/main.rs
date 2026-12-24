// Evita que Windows abra una consola junto a la aplicación publicada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod covers;
mod import;
mod page_protocol;
mod state;
#[cfg(test)]
mod test_support;

use std::path::PathBuf;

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
            let cache_dir = app.path().app_cache_dir()?;
            let startup_file = std::env::args_os().nth(1).map(PathBuf::from);
            app.manage(AppState::new(&data_dir, &cache_dir, startup_file));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::startup_comic,
            commands::library_comics,
            commands::open_comic,
            commands::remove_comic,
            commands::edit_details,
            commands::detect_details,
            commands::set_favorite,
            commands::set_read,
            commands::collections,
            commands::create_collection,
            commands::rename_collection,
            commands::delete_collection,
            commands::add_to_collection,
            commands::remove_from_collection,
            commands::import_files,
            commands::import_folder,
            commands::cancel_import,
            commands::save_progress,
            commands::save_mode,
            commands::save_bookmark,
            commands::page_sizes,
            commands::set_fullscreen,
            commands::close_comic,
        ])
        .run(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación");
}
