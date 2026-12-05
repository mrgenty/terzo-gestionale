// SPDX-License-Identifier: EUPL-1.2
//! Terzo Gestionale: shell nativa Tauri. La logica sta nel frontend (src/domain);
//! il database SQLite è gestito con tauri-plugin-sql.
//!
//! L'unico comando nativo aggiunto è `esegui_transazione`: il plugin non offre transazioni
//! (usa un pool di connessioni e ogni chiamata può finire su una connessione diversa), quindi
//! le scritture che devono avvenire "tutte o nessuna" passano da qui, su un'unica connessione,
//! con rollback automatico in caso di errore.
//!
//! Aggiornamenti (solo desktop): tauri-plugin-updater scarica il nuovo installatore e ne verifica
//! la firma con la chiave pubblica di tauri.conf.json; il frontend crea prima un punto di
//! ripristino verificato di tutti gli enti (src/app/aggiornamenti.ts).

use serde::Deserialize;
use serde_json::Value as JsonValue;
use sqlx::{Executor, Sqlite};
use tauri::State;
use tauri_plugin_sql::{DbInstances, DbPool};

#[derive(Deserialize)]
struct Istruzione {
    sql: String,
    #[serde(default)]
    params: Vec<JsonValue>,
}

fn collega<'q>(
    mut q: sqlx::query::Query<'q, Sqlite, sqlx::sqlite::SqliteArguments<'q>>,
    params: Vec<JsonValue>,
) -> sqlx::query::Query<'q, Sqlite, sqlx::sqlite::SqliteArguments<'q>> {
    for v in params {
        q = match v {
            JsonValue::Null => q.bind(None::<i64>),
            JsonValue::Bool(b) => q.bind(b as i64),
            // gli importi sono in centesimi interi: li leghiamo come INTEGER, non come REAL
            JsonValue::Number(n) => match n.as_i64() {
                Some(i) => q.bind(i),
                None => q.bind(n.as_f64().unwrap_or_default()),
            },
            JsonValue::String(s) => q.bind(s),
            altro => q.bind(altro.to_string()),
        };
    }
    q
}

/// Esegue le istruzioni in una transazione: se una fallisce, nessuna viene applicata.
#[tauri::command]
async fn esegui_transazione(
    db: String,
    istruzioni: Vec<Istruzione>,
    istanze: State<'_, DbInstances>,
) -> Result<(), String> {
    let mappa = istanze.0.read().await;
    let pool = match mappa.get(&db) {
        Some(DbPool::Sqlite(p)) => p,
        _ => return Err(format!("database non caricato: {db}")),
    };
    let mut tx = pool.begin().await.map_err(|e| e.to_string())?;
    for i in istruzioni {
        let q = collega(sqlx::query::<Sqlite>(&i.sql), i.params);
        // in caso di errore `tx` viene distrutta e sqlx esegue il ROLLBACK
        (&mut *tx).execute(q).await.map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())
}

/// Segnaposto della chiave pubblica finché non viene generata la coppia di chiavi di firma.
const CHIAVE_DA_IMPOSTARE: &str = "DA_IMPOSTARE";

/// Vero se questa build ha una chiave pubblica per verificare gli aggiornamenti.
#[tauri::command]
fn aggiornamenti_configurati(app: tauri::AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|c| c.get("pubkey"))
        .and_then(|v| v.as_str())
        .is_some_and(|k| !k.trim().is_empty() && !k.starts_with(CHIAVE_DA_IMPOSTARE))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());
    builder
        .invoke_handler(tauri::generate_handler![esegui_transazione, aggiornamenti_configurati])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio di Terzo Gestionale");
}
