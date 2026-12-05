// SPDX-License-Identifier: EUPL-1.2
//! Client HTTP del protocollo v1 (cloud/README.md). Non dipende da Tauri, così si può provare
//! contro un server locale (`wrangler dev`).

use std::path::Path;
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};

/// Errore restituito al programma: codice del protocollo (o `rete`, `locale`…) e messaggio in italiano.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Errore {
    pub codice: String,
    pub messaggio: String,
    pub stato: u16,
    pub dettagli: Value,
}

impl Errore {
    pub fn locale(codice: &str, messaggio: impl Into<String>) -> Self {
        Errore {
            codice: codice.into(),
            messaggio: messaggio.into(),
            stato: 0,
            dettagli: Value::Null,
        }
    }
}

impl From<String> for Errore {
    fn from(m: String) -> Self {
        Errore::locale("locale", m)
    }
}

impl std::fmt::Display for Errore {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} ({})", self.messaggio, self.codice)
    }
}

pub type Esito<T> = Result<T, Errore>;

fn errore_rete(e: reqwest::Error) -> Errore {
    let messaggio = if e.is_timeout() {
        "Il server del cloud non risponde. Riprova più tardi."
    } else if e.is_connect() {
        "Impossibile raggiungere il server del cloud: controlla la connessione a Internet."
    } else {
        "Errore di comunicazione con il server del cloud."
    };
    Errore {
        codice: "rete".into(),
        messaggio: messaggio.into(),
        stato: 0,
        dettagli: json!(e.to_string()),
    }
}

// stesso fornitore crittografico di tauri-plugin-updater (ring)
#[allow(deprecated)]
pub fn nuovo_client() -> reqwest::Client {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(60))
        .user_agent(concat!("TerzoGestionale/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("client HTTP")
}

/// Indirizzo del server: solo https (http solo verso questo PC, per le prove).
pub fn controlla_server(server: &str) -> Esito<String> {
    let s = server.trim().trim_end_matches('/').to_string();
    let locale = s.starts_with("http://localhost:") || s.starts_with("http://127.0.0.1:");
    if !(s.starts_with("https://") || locale) || s.contains(char::is_whitespace) {
        return Err(Errore::locale(
            "server_non_valido",
            "L'indirizzo del server deve iniziare con https://.",
        ));
    }
    Ok(s)
}

async fn risposta(r: reqwest::Response) -> Esito<Value> {
    let stato = r.status();
    let corpo: Value = r.json().await.unwrap_or(Value::Null);
    if stato.is_success() {
        return Ok(corpo);
    }
    let codice = corpo
        .get("errore")
        .and_then(Value::as_str)
        .unwrap_or("errore_server")
        .to_string();
    let messaggio = corpo
        .get("messaggio")
        .and_then(Value::as_str)
        .map(str::to_string)
        .unwrap_or_else(|| {
            format!(
                "Il server del cloud ha risposto con un errore ({}).",
                stato.as_u16()
            )
        });
    Err(Errore {
        codice,
        messaggio,
        stato: stato.as_u16(),
        dettagli: corpo,
    })
}

/// Richiesta JSON all'API.
pub async fn richiesta(
    http: &reqwest::Client,
    server: &str,
    metodo: &str,
    percorso: &str,
    token: Option<&str>,
    corpo: Option<&Value>,
) -> Esito<Value> {
    let metodo = match metodo {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "DELETE" => reqwest::Method::DELETE,
        _ => return Err(Errore::locale("locale", "metodo non consentito")),
    };
    let mut r = http.request(metodo, format!("{server}{percorso}"));
    if let Some(t) = token {
        r = r.bearer_auth(t);
    }
    if let Some(c) = corpo {
        r = r.json(c);
    }
    risposta(r.send().await.map_err(errore_rete)?).await
}

/// Indirizzo firmato restituito da `prepara` e `versioni/:n`.
pub struct Trasferimento {
    pub url: String,
    pub intestazioni: Vec<(String, String)>,
}

pub fn trasferimento(v: &Value) -> Esito<Trasferimento> {
    let t = v
        .get("trasferimento")
        .ok_or_else(|| Errore::locale("risposta", "risposta senza trasferimento"))?;
    let url = t
        .get("url")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    if !url.starts_with("https://")
        && !url.starts_with("http://localhost:")
        && !url.starts_with("http://127.0.0.1:")
    {
        return Err(Errore::locale(
            "risposta",
            "indirizzo di trasferimento non valido",
        ));
    }
    let intestazioni = t
        .get("intestazioni")
        .and_then(Value::as_object)
        .map(|m| {
            m.iter()
                .filter_map(|(k, v)| v.as_str().map(|v| (k.clone(), v.to_string())))
                .collect()
        })
        .unwrap_or_default();
    Ok(Trasferimento { url, intestazioni })
}

/// Invia il pacchetto con PUT, leggendolo dal disco a pezzi.
pub async fn carica(http: &reqwest::Client, t: &Trasferimento, file: &Path) -> Esito<()> {
    let f = tokio::fs::File::open(file)
        .await
        .map_err(|e| Errore::from(e.to_string()))?;
    let dimensione = f
        .metadata()
        .await
        .map_err(|e| Errore::from(e.to_string()))?
        .len();
    let mut r = http
        .put(&t.url)
        .timeout(Duration::from_secs(30 * 60))
        .header(reqwest::header::CONTENT_LENGTH, dimensione)
        .header(reqwest::header::CONTENT_TYPE, "application/octet-stream");
    for (k, v) in &t.intestazioni {
        r = r.header(k.as_str(), v.as_str());
    }
    let corpo = reqwest::Body::wrap_stream(tokio_util::io::ReaderStream::new(f));
    let esito = r.body(corpo).send().await.map_err(errore_rete)?;
    if esito.status().is_success() {
        return Ok(());
    }
    // modalità `diretto`: R2 risponde in XML, non in JSON
    let stato = esito.status().as_u16();
    risposta(esito).await.map(|_| ()).map_err(|mut e| {
        if e.codice == "errore_server" && stato == 412 {
            e.codice = "gia_caricato".into();
        }
        e
    })
}

/// Scarica un pacchetto su disco a pezzi.
pub async fn scarica(http: &reqwest::Client, t: &Trasferimento, file: &Path) -> Esito<u64> {
    use tokio::io::AsyncWriteExt;
    let mut r = http.get(&t.url).timeout(Duration::from_secs(30 * 60));
    for (k, v) in &t.intestazioni {
        r = r.header(k.as_str(), v.as_str());
    }
    let mut esito = r.send().await.map_err(errore_rete)?;
    if !esito.status().is_success() {
        return risposta(esito).await.map(|_| 0);
    }
    let mut f = tokio::fs::File::create(file)
        .await
        .map_err(|e| Errore::from(e.to_string()))?;
    let mut totale = 0u64;
    while let Some(pezzo) = esito.chunk().await.map_err(errore_rete)? {
        f.write_all(&pezzo)
            .await
            .map_err(|e| Errore::from(e.to_string()))?;
        totale += pezzo.len() as u64;
    }
    f.flush().await.map_err(|e| Errore::from(e.to_string()))?;
    f.sync_all()
        .await
        .map_err(|e| Errore::from(e.to_string()))?;
    Ok(totale)
}
