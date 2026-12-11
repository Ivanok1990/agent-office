mod attention;
mod commands;
mod events;
mod server;
mod state;

use attention::Attention;
use state::Office;
use tauri::{Manager, RunEvent, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(Office::default())
        .manage(Attention::default())
        .setup(|app| {
            let handle = app.handle().clone();
            attention::setup_tray(&handle)?;
            let endpoint = server::start(handle)?;
            println!(
                "[agent-office] escuchando en 127.0.0.1:{} (endpoint en {})",
                endpoint.port,
                endpoint.file.display()
            );
            app.manage(endpoint);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Cerrar la ventana la esconde: la app sigue en la bandeja / barra
            // de menú avisándote. Para salir del todo: menú de la bandeja → Salir.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_agents,
            commands::open_folder,
            commands::open_terminal
        ])
        .build(tauri::generate_context!())
        .expect("no se pudo iniciar Agent Office");

    app.run(|app, event| match event {
        // Al salir borramos el endpoint para que los hooks no intenten
        // conectarse a un puerto que ya no existe.
        RunEvent::Exit => {
            if let Some(ep) = app.try_state::<server::Endpoint>() {
                let _ = std::fs::remove_file(&ep.file);
            }
        }
        // macOS: clic en el ícono del Dock con la ventana escondida.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => attention::show_main(app),
        _ => {}
    });
}
