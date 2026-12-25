// Evita que Windows abra una consola junto a la aplicación publicada.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod closing;
mod commands;
mod covers;
mod dropping;
mod import;
mod layouts;
mod memory;
mod page_protocol;
mod state;
mod storage;
#[cfg(test)]
mod test_support;
mod turns;
mod window;

use std::{
    env,
    path::{Path, PathBuf},
    process::ExitCode,
};

use comic_formats::{PDF_WORKER_ARGUMENT, serve_pdf};
use tauri::{Emitter, Manager, RunEvent, WindowEvent};

use closing::Closing;
use state::AppState;
use window::WindowMemory;

fn main() -> ExitCode {
    let mut arguments = env::args_os().skip(1);
    let first = arguments.next();
    if first.as_deref() == Some(PDF_WORKER_ARGUMENT.as_ref()) {
        return read_pdf(arguments.next().map(PathBuf::from));
    }
    run_application(first.map(PathBuf::from));
    ExitCode::SUCCESS
}

/// Este mismo programa, sin ventana y con la memoria limitada, lee los PDF.
fn read_pdf(path: Option<PathBuf>) -> ExitCode {
    let Some(path) = path else {
        return ExitCode::FAILURE;
    };
    // Sin límite, un PDF malicioso podría dejar el equipo sin memoria.
    match memory::limit_this_process().and_then(|()| serve_pdf(&path, memory::map_file)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}

fn run_application(startup_file: Option<PathBuf>) {
    tauri::Builder::default()
        // Debe ser el primero: si Kioku ya está abierto, este proceso termina aquí.
        .plugin(tauri_plugin_single_instance::init(
            |app, arguments, folder| {
                if let Some(file) = arguments.get(1) {
                    app.state::<AppState>()
                        .open_later(Path::new(&folder).join(file));
                    // Si la ventana aún se está creando, lo leerá al terminar.
                    let _ = app.emit("open-requested", ());
                }
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            },
        ))
        .plugin(tauri_plugin_dialog::init())
        .manage(Closing::default())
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
        .setup(move |app| {
            let data_dir = app.path().app_data_dir()?;
            let cache_dir = app.path().app_cache_dir()?;
            app.manage(AppState::new(&data_dir, &cache_dir, startup_file.clone()));
            let memory = WindowMemory::new(&data_dir);
            if let Some(window) = app.get_webview_window("main") {
                memory.restore(&window);
                // Nace oculta para que no se la vea saltar a su sitio.
                window.show()?;
            }
            app.manage(memory);
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            if let WindowEvent::DragDrop(event) = event {
                return dropping::follow(app, event);
            }
            if let (Some(memory), Some(window)) = (
                app.try_state::<WindowMemory>(),
                app.get_webview_window(window.label()),
            ) {
                memory.follow(&window, event);
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                // La ventana espera a que todo esté guardado.
                api.prevent_close();
                closing::request(app);
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_language,
            commands::startup_comic,
            commands::library_comics,
            commands::open_comic,
            commands::comic_presence,
            commands::locate_comic,
            commands::use_located_comic,
            commands::remove_comics,
            commands::edit_details,
            commands::detect_details,
            commands::set_favorite,
            commands::set_read,
            commands::set_direction,
            commands::edit_shared_details,
            commands::collections,
            commands::create_collection,
            commands::rename_collection,
            commands::delete_collection,
            commands::add_to_collection,
            commands::remove_from_collection,
            commands::arrange_collection,
            layouts::layouts,
            layouts::save_layout,
            layouts::delete_layout,
            commands::import_files,
            commands::import_folder,
            commands::import_dropped,
            commands::open_dropped,
            commands::review_library,
            commands::cancel_import,
            commands::library_folders,
            commands::forget_folder,
            backup::export_backup,
            backup::choose_backup,
            backup::restore_backup,
            backup::undo_restore,
            storage::storage,
            storage::clear_covers,
            storage::clear_copies,
            commands::save_progress,
            commands::save_mode,
            commands::save_mode_for,
            commands::save_bookmark,
            commands::page_sizes,
            commands::page_words,
            window::screens,
            window::set_fullscreen,
            commands::close_comic,
            closing::closing_heard,
            closing::stay_open,
            closing::close_app,
        ])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar la aplicación")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                closing::finish(app);
            }
        });
}
