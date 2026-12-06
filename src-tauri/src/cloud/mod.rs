// SPDX-License-Identifier: EUPL-1.2
//! Cloud facoltativo: client del protocollo v1 (cloud/README.md) e crittografia end-to-end.
//!
//! La rete e le chiavi stanno qui, in Rust: l'interfaccia web non vede mai la chiave principale né
//! le chiavi degli enti, e i pacchetti vanno dal disco al server (e ritorno) senza passare da lei.
//! La logica di presa in carico e sincronizzazione è in src/app/cloud.ts.

pub mod api;
pub mod archivio;
pub mod cripto;

use std::path::{Path, PathBuf};
use std::sync::Mutex as MutexSync;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::async_runtime::Mutex;
use zeroize::Zeroizing;

use api::{Errore, Esito};
use archivio::{Archivio, EnteCollegato};
use cripto::{Chiave, ParametriPassword};

pub const SERVER_PREDEFINITO: &str = "https://api.terzogestionale.app";
const MAX_NOME: usize = 300;
const MAX_ETICHETTA: usize = 120;

pub struct Servizio {
    http: reqwest::Client,
    file: PathBuf,
    temporanei: PathBuf,
    archivio: Mutex<Archivio>,
    /// Chiave principale: solo in memoria, dopo che la password è stata inserita in questa sessione.
    principale: MutexSync<Option<Chiave>>,
    parametri: ParametriPassword,
}

fn b64(dati: &[u8]) -> String {
    B64.encode(dati)
}

fn da_b64(s: &str) -> Esito<Zeroizing<Vec<u8>>> {
    B64.decode(s)
        .map(Zeroizing::new)
        .map_err(|_| Errore::locale("risposta", "dato base64 non valido"))
}

fn chiave_da_b64(s: &str) -> Esito<Chiave> {
    let v = da_b64(s)?;
    if v.len() != 32 {
        return Err(Errore::locale("locale", "chiave di lunghezza errata"));
    }
    let mut k = Zeroizing::new([0u8; 32]);
    k.copy_from_slice(&v);
    Ok(k)
}

fn testo<'a>(v: &'a Value, campo: &str) -> Esito<&'a str> {
    v.get(campo)
        .and_then(Value::as_str)
        .ok_or_else(|| Errore::locale("risposta", format!("risposta del server senza «{campo}»")))
}

/// Gli identificativi arrivano dal server e finiscono in percorsi di file e indirizzi: si accettano
/// solo lettere, cifre, `_` e `-`, così un server malevolo non può uscire dalla cartella temporanea.
fn id_valido(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn controlla_id(id: &str) -> Esito<&str> {
    if id_valido(id) {
        Ok(id)
    } else {
        Err(Errore::locale(
            "risposta",
            "identificativo dell'ente non valido",
        ))
    }
}

fn id_ente<'a>(v: &'a Value, campo: &str) -> Esito<&'a str> {
    controlla_id(testo(v, campo)?)
}

fn numero(v: &Value, campo: &str) -> Esito<u64> {
    v.get(campo)
        .and_then(Value::as_u64)
        .ok_or_else(|| Errore::locale("risposta", format!("risposta del server senza «{campo}»")))
}

fn tronca(s: &str, max: usize) -> String {
    s.trim().chars().take(max).collect()
}

fn normalizza_email(email: &str) -> String {
    email.trim().to_lowercase()
}

fn password_valida(password: &str) -> Esito<()> {
    if password.chars().count() < 10 {
        return Err(Errore::locale(
            "password_debole",
            "La password del cloud deve avere almeno 10 caratteri.",
        ));
    }
    Ok(())
}

/// Percorsi accettati da `richiesta`: solo le rotte con sessione (le altre hanno comandi dedicati).
fn percorso_consentito(percorso: &str) -> bool {
    let ammessi = ["/v1/account", "/v1/dispositivi", "/v1/enti"];
    percorso.is_ascii()
        && !percorso.contains("..")
        && !percorso.contains('?')
        && ammessi
            .iter()
            .any(|p| percorso == *p || percorso.starts_with(&format!("{p}/")))
}

/// Stato visibile all'interfaccia: niente token né chiavi.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatoPubblico {
    collegato: bool,
    server: String,
    email: String,
    dispositivo: String,
    scade: String,
    password_in_memoria: bool,
    enti: std::collections::BTreeMap<String, EntePubblico>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntePubblico {
    ente: String,
    versione: u64,
    modificato: bool,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct EnteRemoto {
    id: String,
    nome: Option<String>,
    creato: Value,
    id_locale: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnteAttivato {
    ente: String,
    codice_recupero: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CodiceEnte {
    ente: String,
    codice: String,
}

/// Dati dell'archivio che servono a un'operazione di rete (copiati: il lucchetto non resta preso
/// durante i trasferimenti, così il segnale di presenza non aspetta un caricamento lungo).
struct Sessione {
    server: String,
    token: String,
}

impl Servizio {
    pub fn nuovo(
        cartella_config: &Path,
        cartella_temporanei: &Path,
        parametri: ParametriPassword,
    ) -> Self {
        let file = archivio::percorso(cartella_config);
        let a = archivio::leggi(&file);
        Servizio {
            http: api::nuovo_client(),
            file,
            temporanei: cartella_temporanei.to_path_buf(),
            archivio: Mutex::new(a),
            principale: MutexSync::new(None),
            parametri,
        }
    }

    async fn salva(&self, a: &Archivio) -> Esito<()> {
        archivio::scrivi(&self.file, a).map_err(Errore::from)
    }

    async fn sessione(&self) -> Esito<Sessione> {
        let a = self.archivio.lock().await;
        if !a.collegato() {
            return Err(Errore::locale(
                "non_autenticato",
                "Accedi al cloud per continuare.",
            ));
        }
        Ok(Sessione {
            server: a.server.clone(),
            token: a.token.clone(),
        })
    }

    /// Richiesta con sessione; se il server non riconosce più la sessione, la dimentica.
    async fn con_sessione(
        &self,
        metodo: &str,
        percorso: &str,
        corpo: Option<&Value>,
    ) -> Esito<Value> {
        let s = self.sessione().await?;
        let r = api::richiesta(
            &self.http,
            &s.server,
            metodo,
            percorso,
            Some(&s.token),
            corpo,
        )
        .await;
        if let Err(e) = &r {
            if e.stato == 401 {
                let mut a = self.archivio.lock().await;
                if a.token == s.token {
                    a.token.clear();
                    let copia = a.clone();
                    drop(a);
                    self.salva(&copia).await?;
                }
            }
        }
        r
    }

    async fn deriva(&self, password: String, sale: Vec<u8>) -> Esito<cripto::ChiaviAccount> {
        let p = self.parametri;
        tauri::async_runtime::spawn_blocking(move || cripto::deriva(&password, &sale, p))
            .await
            .map_err(|e| Errore::from(e.to_string()))?
            .map_err(Errore::from)
    }

    fn imposta_principale(&self, k: &Chiave) {
        *self.principale.lock().unwrap() = Some(k.clone());
    }

    fn principale(&self) -> Esito<Chiave> {
        self.principale.lock().unwrap().clone().ok_or_else(|| {
            Errore::locale(
                "password_richiesta",
                "Per questa operazione serve la password del cloud.",
            )
        })
    }

    async fn ente_collegato(&self, id_locale: &str) -> Esito<(EnteCollegato, Chiave)> {
        let a = self.archivio.lock().await;
        let e = a.enti.get(id_locale).cloned().ok_or_else(|| {
            Errore::locale("non_collegato", "Questo ente non è collegato al cloud.")
        })?;
        let k = chiave_da_b64(&e.chiave)?;
        Ok((e, k))
    }

    fn percorso_temporaneo(&self, nome: &str) -> Esito<PathBuf> {
        // solo un nome di file semplice, sempre dentro la cartella temporanea
        let semplice = !nome.starts_with('.')
            && !nome.contains("..")
            && nome
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'));
        if !semplice {
            return Err(Errore::locale(
                "percorso",
                "nome di file temporaneo non valido",
            ));
        }
        std::fs::create_dir_all(&self.temporanei).map_err(|e| Errore::from(e.to_string()))?;
        Ok(self.temporanei.join(nome))
    }

    // ---------- stato e account ----------

    pub async fn stato(&self) -> StatoPubblico {
        let a = self.archivio.lock().await;
        StatoPubblico {
            collegato: a.collegato(),
            server: if a.server.is_empty() {
                SERVER_PREDEFINITO.into()
            } else {
                a.server.clone()
            },
            email: a.email.clone(),
            dispositivo: a.dispositivo.clone(),
            scade: a.scade.clone(),
            password_in_memoria: self.principale.lock().unwrap().is_some(),
            enti: a
                .enti
                .iter()
                .map(|(k, e)| {
                    (
                        k.clone(),
                        EntePubblico {
                            ente: e.ente.clone(),
                            versione: e.versione,
                            modificato: e.modificato,
                        },
                    )
                })
                .collect(),
        }
    }

    /// Salva le chiavi e la sessione dopo registrazione, accesso o reimpostazione.
    async fn dopo_accesso(
        &self,
        server: &str,
        email: &str,
        sale: &[u8],
        k: &cripto::ChiaviAccount,
        r: &Value,
    ) -> Esito<()> {
        let mut a = self.archivio.lock().await;
        let stesso = a.server == server && a.email == email;
        let account = testo(r, "account")?.to_string();
        if !stesso || a.account != account {
            // un altro account: i collegamenti degli enti non valgono più
            a.enti.clear();
        }
        a.server = server.into();
        a.email = email.into();
        a.account = account;
        a.dispositivo = testo(r, "dispositivo")?.into();
        a.token = testo(r, "token")?.into();
        a.scade = r
            .get("scade")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .into();
        a.sale = b64(sale);
        a.impronta = b64(&cripto::sha256(&*k.accesso));
        a.chiave_etichette = b64(&*k.etichette);
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await?;
        self.imposta_principale(&k.principale);
        Ok(())
    }

    pub async fn registra(
        &self,
        server: &str,
        invito: &str,
        email: &str,
        password: String,
        etichetta: &str,
    ) -> Esito<()> {
        let server = api::controlla_server(server)?;
        let email = normalizza_email(email);
        password_valida(&password)?;
        let sale = cripto::casuale::<16>().to_vec();
        let k = self.deriva(password, sale.clone()).await?;
        let corpo = json!({
            "invito": invito.trim(),
            "email": email,
            "sale": b64(&sale),
            "chiaveAccesso": b64(&*k.accesso),
            "etichettaDispositivo": b64(&cripto::proteggi(&k.etichette, tronca(etichetta, MAX_ETICHETTA).as_bytes(), cripto::CONTESTO_ETICHETTA)),
        });
        let r = api::richiesta(
            &self.http,
            &server,
            "POST",
            "/v1/registrazione",
            None,
            Some(&corpo),
        )
        .await?;
        self.dopo_accesso(&server, &email, &sale, &k, &r).await
    }

    pub async fn accedi(
        &self,
        server: &str,
        email: &str,
        password: String,
        etichetta: &str,
    ) -> Esito<()> {
        let server = api::controlla_server(server)?;
        let email = normalizza_email(email);
        let r = api::richiesta(
            &self.http,
            &server,
            "POST",
            "/v1/accesso/sale",
            None,
            Some(&json!({ "email": email })),
        )
        .await?;
        let sale = da_b64(testo(&r, "sale")?)?.to_vec();
        let k = self.deriva(password, sale.clone()).await?;
        let dispositivo = {
            let a = self.archivio.lock().await;
            (a.server == server && a.email == email && !a.dispositivo.is_empty())
                .then(|| a.dispositivo.clone())
        };
        let etichetta_cifrata = b64(&cripto::proteggi(
            &k.etichette,
            tronca(etichetta, MAX_ETICHETTA).as_bytes(),
            cripto::CONTESTO_ETICHETTA,
        ));
        let mut corpo = json!({ "email": email, "chiaveAccesso": b64(&*k.accesso) });
        match &dispositivo {
            Some(d) => corpo["dispositivo"] = json!(d),
            None => corpo["etichettaDispositivo"] = json!(etichetta_cifrata),
        }
        let mut r = api::richiesta(
            &self.http,
            &server,
            "POST",
            "/v1/accesso",
            None,
            Some(&corpo),
        )
        .await;
        if matches!(&r, Err(e) if e.codice == "dispositivo_sconosciuto") {
            // il dispositivo è stato rimosso da un altro PC: si registra di nuovo
            let corpo = json!({ "email": email, "chiaveAccesso": b64(&*k.accesso), "etichettaDispositivo": etichetta_cifrata });
            r = api::richiesta(
                &self.http,
                &server,
                "POST",
                "/v1/accesso",
                None,
                Some(&corpo),
            )
            .await;
        }
        self.dopo_accesso(&server, &email, &sale, &k, &r?).await
    }

    /// Chiude la sessione. Restano su questo PC i collegamenti degli enti, che valgono solo per lo
    /// stesso account.
    pub async fn esci(&self) -> Esito<()> {
        if let Ok(s) = self.sessione().await {
            let _ = api::richiesta(
                &self.http,
                &s.server,
                "POST",
                "/v1/uscita",
                Some(&s.token),
                None,
            )
            .await;
        }
        let mut a = self.archivio.lock().await;
        a.token.clear();
        a.scade.clear();
        let copia = a.clone();
        drop(a);
        *self.principale.lock().unwrap() = None;
        self.salva(&copia).await
    }

    /// Controlla la password senza rete e tiene in memoria la chiave principale per questa sessione.
    pub async fn verifica_password(&self, password: String) -> Esito<()> {
        let (sale, impronta) = {
            let a = self.archivio.lock().await;
            (da_b64(&a.sale)?.to_vec(), a.impronta.clone())
        };
        let k = self.deriva(password, sale).await?;
        if b64(&cripto::sha256(&*k.accesso)) != impronta {
            return Err(Errore::locale(
                "password_errata",
                "Password del cloud errata.",
            ));
        }
        self.imposta_principale(&k.principale);
        Ok(())
    }

    async fn chiave_accesso(&self, password: String) -> Esito<Chiave> {
        let sale = da_b64(&self.archivio.lock().await.sale)?.to_vec();
        let k = self.deriva(password, sale).await?;
        let impronta = self.archivio.lock().await.impronta.clone();
        if b64(&cripto::sha256(&*k.accesso)) != impronta {
            return Err(Errore::locale(
                "password_errata",
                "Password del cloud errata.",
            ));
        }
        self.imposta_principale(&k.principale);
        Ok(k.accesso)
    }

    pub async fn decifra_etichetta(&self, cifrata: &str) -> String {
        let a = self.archivio.lock().await;
        chiave_da_b64(&a.chiave_etichette)
            .ok()
            .zip(da_b64(cifrata).ok())
            .and_then(|(k, c)| cripto::apri(&k, &c, cripto::CONTESTO_ETICHETTA).ok())
            .and_then(|t| String::from_utf8(t.to_vec()).ok())
            .unwrap_or_else(|| "dispositivo senza nome".into())
    }

    pub async fn richiesta(
        &self,
        metodo: &str,
        percorso: &str,
        corpo: Option<Value>,
    ) -> Esito<Value> {
        if !percorso_consentito(percorso) {
            return Err(Errore::locale("locale", "percorso non consentito"));
        }
        self.con_sessione(metodo, percorso, corpo.as_ref()).await
    }

    // ---------- enti ----------

    pub async fn attiva_ente(&self, id_locale: &str, nome: &str) -> Esito<EnteAttivato> {
        let p = self.principale()?;
        if self.archivio.lock().await.enti.contains_key(id_locale) {
            return Err(Errore::locale(
                "gia_collegato",
                "Questo ente è già collegato al cloud.",
            ));
        }
        let k = cripto::casuale::<32>();
        let segreto = cripto::casuale::<32>();
        let r = cripto::chiavi_recupero(&segreto);
        let corpo = json!({
            "nome": b64(&cripto::proteggi(&k, tronca(nome, MAX_NOME).as_bytes(), cripto::CONTESTO_NOME_ENTE)),
            "chiavePrincipale": b64(&cripto::proteggi(&p, &*k, cripto::CONTESTO_CHIAVE_PRINCIPALE)),
            "chiaveRecupero": b64(&cripto::proteggi(&r.protezione, &*k, cripto::CONTESTO_CHIAVE_RECUPERO)),
            "provaRecupero": b64(&*r.prova),
        });
        let risposta = self.con_sessione("POST", "/v1/enti", Some(&corpo)).await?;
        let ente = id_ente(&risposta, "id")?.to_string();
        let mut a = self.archivio.lock().await;
        a.enti.insert(
            id_locale.into(),
            EnteCollegato {
                ente: ente.clone(),
                chiave: b64(&*k),
                versione: 0,
                modificato: true,
            },
        );
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await?;
        Ok(EnteAttivato {
            ente,
            codice_recupero: cripto::codice_recupero(&segreto),
        })
    }

    pub async fn enti_remoti(&self) -> Esito<Vec<EnteRemoto>> {
        let r = self.con_sessione("GET", "/v1/enti", None).await?;
        let collegati: Vec<(String, EnteCollegato)> = self
            .archivio
            .lock()
            .await
            .enti
            .iter()
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        let principale = self.principale.lock().unwrap().clone();
        let mut out = vec![];
        for e in r
            .get("enti")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
        {
            let id = id_ente(&e, "id")?.to_string();
            let locale = collegati.iter().find(|(_, c)| c.ente == id);
            let chiave = match (locale, &principale) {
                (Some((_, c)), _) => chiave_da_b64(&c.chiave).ok(),
                (None, Some(p)) => da_b64(testo(&e, "chiavePrincipale")?).ok().and_then(|c| {
                    cripto::apri_chiave(p, &c, cripto::CONTESTO_CHIAVE_PRINCIPALE).ok()
                }),
                _ => None,
            };
            let nome = chiave.and_then(|k| {
                let c = da_b64(testo(&e, "nome").ok()?).ok()?;
                let t = cripto::apri(&k, &c, cripto::CONTESTO_NOME_ENTE).ok()?;
                String::from_utf8(t.to_vec()).ok()
            });
            out.push(EnteRemoto {
                id,
                nome,
                creato: e.get("creato").cloned().unwrap_or(Value::Null),
                id_locale: locale.map(|(k, _)| k.clone()),
            });
        }
        Ok(out)
    }

    /// Collega un ente del cloud a un archivio locale (nuovo, che verrà riempito scaricando).
    pub async fn collega_ente(&self, id_locale: &str, ente: &str) -> Esito<()> {
        let ente = controlla_id(ente)?;
        let p = self.principale()?;
        let r = self
            .con_sessione("GET", &format!("/v1/enti/{ente}"), None)
            .await?;
        let k = cripto::apri_chiave(&p, &da_b64(testo(&r, "chiavePrincipale")?)?, cripto::CONTESTO_CHIAVE_PRINCIPALE)
            .map_err(|_| {
                Errore::locale(
                    "chiave_non_valida",
                    "La chiave dell'ente non si apre con questa password: è stata cambiata da un altro PC? Esci e accedi di nuovo.",
                )
            })?;
        let mut a = self.archivio.lock().await;
        if a.enti.values().any(|e| e.ente == ente) {
            return Err(Errore::locale(
                "gia_collegato",
                "Questo ente del cloud è già collegato a un archivio di questo PC.",
            ));
        }
        a.enti.insert(
            id_locale.into(),
            EnteCollegato {
                ente: ente.into(),
                chiave: b64(&*k),
                versione: 0,
                modificato: false,
            },
        );
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await
    }

    pub async fn scollega(&self, id_locale: &str) -> Esito<()> {
        let mut a = self.archivio.lock().await;
        a.enti.remove(id_locale);
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await
    }

    /// Elimina l'ente dal cloud (tutte le versioni) e lo scollega. L'archivio locale resta.
    pub async fn elimina_ente(&self, id_locale: &str, password: String) -> Esito<()> {
        let (e, _) = self.ente_collegato(id_locale).await?;
        let accesso = self.chiave_accesso(password).await?;
        self.con_sessione(
            "DELETE",
            &format!("/v1/enti/{}", e.ente),
            Some(&json!({ "chiaveAccesso": b64(&*accesso) })),
        )
        .await?;
        self.scollega(id_locale).await
    }

    /// Elimina l'account dal cloud: enti con tutte le versioni, dispositivi e sessioni.
    /// Gli archivi locali restano; su questo PC si azzerano account e collegamenti.
    pub async fn elimina_account(&self, password: String) -> Esito<()> {
        let accesso = self.chiave_accesso(password).await?;
        self.con_sessione(
            "DELETE",
            "/v1/account",
            Some(&json!({ "chiaveAccesso": b64(&*accesso) })),
        )
        .await?;
        let mut a = self.archivio.lock().await;
        *a = Archivio {
            server: std::mem::take(&mut a.server),
            ..Archivio::default()
        };
        let copia = a.clone();
        drop(a);
        *self.principale.lock().unwrap() = None;
        self.salva(&copia).await
    }

    pub async fn segna(
        &self,
        id_locale: &str,
        versione: Option<u64>,
        modificato: Option<bool>,
    ) -> Esito<()> {
        let mut a = self.archivio.lock().await;
        let Some(e) = a.enti.get_mut(id_locale) else {
            return Ok(());
        };
        let prima = (e.versione, e.modificato);
        if let Some(v) = versione {
            e.versione = v;
        }
        if let Some(m) = modificato {
            e.modificato = m;
        }
        if prima == (e.versione, e.modificato) {
            return Ok(());
        }
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await
    }

    // ---------- versioni ----------

    /// Cifra la copia del database `chiaro` e la carica come nuova versione.
    pub async fn carica(
        &self,
        id_locale: &str,
        chiaro: &Path,
        epoca: u64,
        versione_base: u64,
    ) -> Esito<Value> {
        let (e, k) = self.ente_collegato(id_locale).await?;
        let n = std::fs::metadata(chiaro)
            .map_err(|x| Errore::from(x.to_string()))?
            .len();
        let corpo = json!({
            "epoca": epoca,
            "versioneBase": versione_base,
            "dimensione": cripto::dimensione_pacchetto(n),
        });
        let r = self
            .con_sessione(
                "POST",
                &format!("/v1/enti/{}/prepara", e.ente),
                Some(&corpo),
            )
            .await?;
        let versione = numero(&r, "versione")?;
        let caricamento = testo(&r, "caricamento")?.to_string();
        let t = api::trasferimento(&r)?;
        let pacchetto = self.percorso_temporaneo(&format!("{}-{versione}.caricamento", e.ente))?;
        let (ente, origine, destinazione) =
            (e.ente.clone(), chiaro.to_path_buf(), pacchetto.clone());
        let esito = async {
            tauri::async_runtime::spawn_blocking(move || {
                cripto::cifra_pacchetto(&k, &ente, versione, &origine, &destinazione)
            })
            .await
            .map_err(|x| Errore::from(x.to_string()))??;
            api::carica(&self.http, &t, &pacchetto).await?;
            let corpo = json!({ "epoca": epoca, "versioneBase": versione_base, "caricamento": caricamento });
            self.con_sessione("POST", &format!("/v1/enti/{}/conferma", e.ente), Some(&corpo)).await
        }
        .await;
        let _ = std::fs::remove_file(&pacchetto);
        let c = esito?;
        self.segna(id_locale, Some(versione), None).await?;
        Ok(c)
    }

    /// Scarica e decifra una versione in un file temporaneo, di cui restituisce il percorso.
    pub async fn scarica(&self, id_locale: &str, versione: u64) -> Esito<PathBuf> {
        let (e, k) = self.ente_collegato(id_locale).await?;
        let r = self
            .con_sessione(
                "GET",
                &format!("/v1/enti/{}/versioni/{versione}", e.ente),
                None,
            )
            .await?;
        let t = api::trasferimento(&r)?;
        let pacchetto = self.percorso_temporaneo(&format!("{}-{versione}.scaricamento", e.ente))?;
        let chiaro = self.percorso_temporaneo(&format!("{}-{versione}.sqlite", e.ente))?;
        let esito = async {
            api::scarica(&self.http, &t, &pacchetto).await?;
            let (ente, origine, destinazione) = (e.ente.clone(), pacchetto.clone(), chiaro.clone());
            tauri::async_runtime::spawn_blocking(move || {
                cripto::decifra_pacchetto(&k, &ente, versione, &origine, &destinazione)
            })
            .await
            .map_err(|x| Errore::from(x.to_string()))?
            .map_err(|m| Errore::locale("pacchetto_alterato", m))
        }
        .await;
        let _ = std::fs::remove_file(&pacchetto);
        if let Err(x) = esito {
            let _ = std::fs::remove_file(&chiaro);
            return Err(x);
        }
        Ok(chiaro)
    }

    pub fn elimina_temporaneo(&self, percorso: &Path) {
        if percorso.starts_with(&self.temporanei) {
            let _ = std::fs::remove_file(percorso);
        }
    }

    pub fn temporaneo_per_copia(&self, id_locale: &str) -> Esito<PathBuf> {
        let nome: String = id_locale
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        let p = self.percorso_temporaneo(&format!("{nome}-{}.copia", std::process::id()))?;
        let _ = std::fs::remove_file(&p);
        Ok(p)
    }

    // ---------- password e recupero ----------

    /// Chiavi di tutti gli enti dell'account, protette con una nuova chiave principale.
    fn riproteggi(enti: &[(String, Chiave)], nuova: &Chiave) -> Vec<Value> {
        enti.iter()
            .map(|(ente, k)| {
                json!({ "ente": ente, "chiavePrincipale": b64(&cripto::proteggi(nuova, &**k, cripto::CONTESTO_CHIAVE_PRINCIPALE)) })
            })
            .collect()
    }

    pub async fn cambia_password(&self, vecchia: String, nuova: String) -> Esito<()> {
        password_valida(&nuova)?;
        let accesso = self.chiave_accesso(vecchia).await?;
        let p = self.principale()?;
        let r = self.con_sessione("GET", "/v1/enti", None).await?;
        let mut enti = vec![];
        for e in r
            .get("enti")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
        {
            let k = cripto::apri_chiave(
                &p,
                &da_b64(testo(&e, "chiavePrincipale")?)?,
                cripto::CONTESTO_CHIAVE_PRINCIPALE,
            )?;
            enti.push((id_ente(&e, "id")?.to_string(), k));
        }
        let sale = cripto::casuale::<16>().to_vec();
        let k = self.deriva(nuova, sale.clone()).await?;
        let corpo = json!({
            "chiaveAccesso": b64(&*accesso),
            "nuovaSale": b64(&sale),
            "nuovaChiaveAccesso": b64(&*k.accesso),
            "enti": Self::riproteggi(&enti, &k.principale),
        });
        self.con_sessione("POST", "/v1/account/password", Some(&corpo))
            .await?;
        let mut a = self.archivio.lock().await;
        a.sale = b64(&sale);
        a.impronta = b64(&cripto::sha256(&*k.accesso));
        a.chiave_etichette = b64(&*k.etichette);
        let copia = a.clone();
        drop(a);
        self.salva(&copia).await?;
        self.imposta_principale(&k.principale);
        Ok(())
    }

    /// Password dimenticata: con i codici di recupero di tutti gli enti si imposta una nuova password.
    pub async fn reimposta(
        &self,
        server: &str,
        email: &str,
        nuova: String,
        codici: Vec<CodiceEnte>,
        etichetta: &str,
    ) -> Esito<()> {
        let server = api::controlla_server(server)?;
        let email = normalizza_email(email);
        password_valida(&nuova)?;
        if codici.is_empty() {
            return Err(Errore::locale(
                "codici_mancanti",
                "Inserisci il codice di recupero di ogni ente.",
            ));
        }
        let mut enti = vec![];
        let mut prove = vec![];
        for c in &codici {
            let segreto = cripto::leggi_codice_recupero(&c.codice)
                .map_err(|m| Errore::locale("codice_non_valido", format!("{m} ({})", c.ente)))?;
            let r = cripto::chiavi_recupero(&segreto);
            let corpo = json!({ "email": email, "ente": c.ente.trim(), "prova": b64(&*r.prova) });
            let risposta = api::richiesta(
                &self.http,
                &server,
                "POST",
                "/v1/recupero/chiave",
                None,
                Some(&corpo),
            )
            .await?;
            let k = cripto::apri_chiave(
                &r.protezione,
                &da_b64(testo(&risposta, "chiaveRecupero")?)?,
                cripto::CONTESTO_CHIAVE_RECUPERO,
            )?;
            enti.push((c.ente.trim().to_string(), k));
            prove.push(b64(&*r.prova));
        }
        let sale = cripto::casuale::<16>().to_vec();
        let k = self.deriva(nuova.clone(), sale.clone()).await?;
        let mut voci = Self::riproteggi(&enti, &k.principale);
        for (v, prova) in voci.iter_mut().zip(prove) {
            v["prova"] = json!(prova);
        }
        let corpo = json!({
            "email": email,
            "nuovaSale": b64(&sale),
            "nuovaChiaveAccesso": b64(&*k.accesso),
            "enti": voci,
        });
        api::richiesta(
            &self.http,
            &server,
            "POST",
            "/v1/recupero/reimposta",
            None,
            Some(&corpo),
        )
        .await?;
        self.accedi(&server, &email, nuova, etichetta).await
    }
}

// ---------- comandi Tauri ----------

pub mod comandi {
    use super::*;
    use tauri::State;

    type S<'a> = State<'a, Servizio>;

    #[tauri::command]
    pub async fn cloud_stato(s: S<'_>) -> Result<StatoPubblico, Errore> {
        Ok(s.stato().await)
    }

    #[tauri::command]
    pub async fn cloud_registra(
        s: S<'_>,
        server: String,
        invito: String,
        email: String,
        password: String,
        etichetta: String,
    ) -> Result<(), Errore> {
        s.registra(&server, &invito, &email, password, &etichetta)
            .await
    }

    #[tauri::command]
    pub async fn cloud_accedi(
        s: S<'_>,
        server: String,
        email: String,
        password: String,
        etichetta: String,
    ) -> Result<(), Errore> {
        s.accedi(&server, &email, password, &etichetta).await
    }

    #[tauri::command]
    pub async fn cloud_esci(s: S<'_>) -> Result<(), Errore> {
        s.esci().await
    }

    #[tauri::command]
    pub async fn cloud_verifica_password(s: S<'_>, password: String) -> Result<(), Errore> {
        s.verifica_password(password).await
    }

    #[tauri::command]
    pub async fn cloud_richiesta(
        s: S<'_>,
        metodo: String,
        percorso: String,
        corpo: Option<Value>,
    ) -> Result<Value, Errore> {
        s.richiesta(&metodo, &percorso, corpo).await
    }

    #[tauri::command]
    pub async fn cloud_etichetta(s: S<'_>, cifrata: String) -> Result<String, Errore> {
        Ok(s.decifra_etichetta(&cifrata).await)
    }

    #[tauri::command]
    pub async fn cloud_attiva_ente(
        s: S<'_>,
        id_locale: String,
        nome: String,
    ) -> Result<EnteAttivato, Errore> {
        s.attiva_ente(&id_locale, &nome).await
    }

    #[tauri::command]
    pub async fn cloud_enti_remoti(s: S<'_>) -> Result<Vec<EnteRemoto>, Errore> {
        s.enti_remoti().await
    }

    #[tauri::command]
    pub async fn cloud_collega_ente(
        s: S<'_>,
        id_locale: String,
        ente: String,
    ) -> Result<(), Errore> {
        s.collega_ente(&id_locale, &ente).await
    }

    #[tauri::command]
    pub async fn cloud_scollega(s: S<'_>, id_locale: String) -> Result<(), Errore> {
        s.scollega(&id_locale).await
    }

    #[tauri::command]
    pub async fn cloud_elimina_ente(
        s: S<'_>,
        id_locale: String,
        password: String,
    ) -> Result<(), Errore> {
        s.elimina_ente(&id_locale, password).await
    }

    #[tauri::command]
    pub async fn cloud_elimina_account(s: S<'_>, password: String) -> Result<(), Errore> {
        s.elimina_account(password).await
    }

    #[tauri::command]
    pub async fn cloud_segna(
        s: S<'_>,
        id_locale: String,
        versione: Option<u64>,
        modificato: Option<bool>,
    ) -> Result<(), Errore> {
        s.segna(&id_locale, versione, modificato).await
    }

    /// Percorso dove il programma scrive la copia (VACUUM INTO) da caricare.
    #[tauri::command]
    pub async fn cloud_percorso_copia(s: S<'_>, id_locale: String) -> Result<String, Errore> {
        Ok(s.temporaneo_per_copia(&id_locale)?
            .to_string_lossy()
            .into_owned())
    }

    #[tauri::command]
    pub async fn cloud_carica(
        s: S<'_>,
        id_locale: String,
        copia: String,
        epoca: u64,
        versione_base: u64,
    ) -> Result<Value, Errore> {
        let p = PathBuf::from(&copia);
        let r = s.carica(&id_locale, &p, epoca, versione_base).await;
        s.elimina_temporaneo(&p);
        r
    }

    #[tauri::command]
    pub async fn cloud_scarica(
        s: S<'_>,
        id_locale: String,
        versione: u64,
    ) -> Result<String, Errore> {
        Ok(s.scarica(&id_locale, versione)
            .await?
            .to_string_lossy()
            .into_owned())
    }

    /// Legge e cancella il file scaricato (i byte passano alla verifica e al ripristino).
    #[tauri::command]
    pub async fn cloud_leggi_scaricato(
        s: S<'_>,
        percorso: String,
    ) -> Result<tauri::ipc::Response, Errore> {
        let p = PathBuf::from(&percorso);
        if !p.starts_with(&s.temporanei) {
            return Err(Errore::locale("locale", "percorso non consentito"));
        }
        let byte = tokio::fs::read(&p)
            .await
            .map_err(|e| Errore::from(e.to_string()));
        s.elimina_temporaneo(&p);
        Ok(tauri::ipc::Response::new(byte?))
    }

    #[tauri::command]
    pub async fn cloud_cambia_password(
        s: S<'_>,
        vecchia: String,
        nuova: String,
    ) -> Result<(), Errore> {
        s.cambia_password(vecchia, nuova).await
    }

    #[tauri::command]
    pub async fn cloud_reimposta(
        s: S<'_>,
        server: String,
        email: String,
        nuova: String,
        codici: Vec<CodiceEnte>,
        etichetta: String,
    ) -> Result<(), Errore> {
        s.reimposta(&server, &email, nuova, codici, &etichetta)
            .await
    }
}

#[cfg(test)]
mod test;
