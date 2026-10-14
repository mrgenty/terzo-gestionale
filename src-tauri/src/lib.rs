// SPDX-License-Identifier: EUPL-1.2
//! Terzo Gestionale: shell nativa Tauri. Tutta la logica sta nel frontend
//! (src/domain) e il database SQLite è gestito tramite tauri-plugin-sql.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Terzo Gestionale");
}
