// SPDX-License-Identifier: EUPL-1.2
//! Stato del cloud su questo PC (file `cloud.json` nella cartella di configurazione del programma).
//!
//! Contiene la sessione, l'impronta della chiave di accesso (per controllare la password senza
//! rete), la chiave delle etichette dei dispositivi e, per ogni ente collegato, la sua chiave.
//! Le chiavi degli enti stanno accanto ai database, che su questo PC sono già in chiaro: chi può
//! leggere questo file può leggere anche gli archivi. Nel cloud invece tutto resta cifrato.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Archivio {
    pub server: String,
    pub email: String,
    pub account: String,
    pub dispositivo: String,
    pub token: String,
    pub scade: String,
    /// Sale di Argon2id dell'account (base64).
    pub sale: String,
    /// SHA-256 della chiave di accesso (base64): controlla la password senza inviarla.
    pub impronta: String,
    /// Chiave delle etichette dei dispositivi (base64).
    pub chiave_etichette: String,
    /// Enti collegati, per identificativo locale.
    pub enti: BTreeMap<String, EnteCollegato>,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct EnteCollegato {
    /// Identificativo dell'ente nel cloud.
    pub ente: String,
    /// Chiave dell'ente (base64).
    pub chiave: String,
    /// Ultima versione caricata o scaricata da questo PC (0 = mai).
    pub versione: u64,
    /// Modifiche locali non ancora caricate.
    pub modificato: bool,
}

impl Archivio {
    pub fn collegato(&self) -> bool {
        !self.token.is_empty()
    }
}

pub fn percorso(cartella: &Path) -> PathBuf {
    cartella.join("cloud.json")
}

pub fn leggi(file: &Path) -> Archivio {
    std::fs::read(file)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

/// Scrittura atomica: file temporaneo, sincronizzazione, rinomina.
pub fn scrivi(file: &Path, a: &Archivio) -> Result<(), String> {
    use std::io::Write;
    if let Some(c) = file.parent() {
        std::fs::create_dir_all(c).map_err(|e| e.to_string())?;
    }
    let temporaneo = file.with_extension("json.tmp");
    {
        let mut f = std::fs::File::create(&temporaneo).map_err(|e| e.to_string())?;
        f.write_all(&serde_json::to_vec_pretty(a).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?;
    }
    if std::fs::rename(&temporaneo, file).is_ok() {
        return Ok(());
    }
    // Con le cartelle reindirizzate da Windows (per esempio app spostate su un'altra unità) la
    // rinomina può fallire con "unità disco diversa": si ripiega sulla copia.
    let copia = (|| {
        let mut f = std::fs::File::create(file)?;
        f.write_all(&std::fs::read(&temporaneo)?)?;
        f.sync_all()
    })();
    let _ = std::fs::remove_file(&temporaneo);
    copia.map_err(|e| e.to_string())
}
