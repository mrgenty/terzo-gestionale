// SPDX-License-Identifier: EUPL-1.2
//! Prova completa del client contro un server vero (di solito `wrangler dev` in cloud/).
//! Si esegue solo con le variabili d'ambiente:
//!   TG_CLOUD_SERVER=http://127.0.0.1:8787
//!   TG_CLOUD_INVITI=codice1,codice2   (da `node scripts/invito.mjs` nella cartella cloud)

use super::*;
use serde_json::json;

const VELOCE: ParametriPassword = ParametriPassword {
    memoria_kib: 256,
    passaggi: 1,
};

fn configurazione() -> Option<(String, Vec<String>)> {
    let server = std::env::var("TG_CLOUD_SERVER").ok()?;
    let inviti = std::env::var("TG_CLOUD_INVITI").ok()?;
    Some((server, inviti.split(',').map(str::to_string).collect()))
}

fn servizio(d: &tempfile::TempDir, nome: &str) -> Servizio {
    Servizio::nuovo(
        &d.path().join(nome),
        &d.path().join(nome).join("tmp"),
        VELOCE,
    )
}

#[test]
fn percorsi_consentiti() {
    assert!(percorso_consentito("/v1/enti"));
    assert!(percorso_consentito("/v1/enti/ente_abc/acquisisci"));
    assert!(percorso_consentito("/v1/dispositivi/dis_x"));
    assert!(!percorso_consentito("/v1/trasferimenti"));
    assert!(!percorso_consentito("/v1/registrazione"));
    assert!(!percorso_consentito("/v1/enti/../trasferimenti"));
    assert!(!percorso_consentito("/v1/entix"));
    assert!(!percorso_consentito("https://altro.example/v1/enti"));
}

#[test]
fn identificativi_e_file_temporanei() {
    assert!(id_valido("ente_pMVYjSzWgok8K77BIv-X2Q"));
    for cattivo in ["", "../x", "a/b", "a\\b", "..", "ente.x", "é"] {
        assert!(!id_valido(cattivo), "{cattivo}");
    }
    let d = tempfile::tempdir().unwrap();
    let s = servizio(&d, "pc");
    assert!(s.percorso_temporaneo("ente_a-3.sqlite").is_ok());
    for cattivo in [
        "../ente-1.sqlite",
        "..\\ente-1.sqlite",
        "a/b-1.sqlite",
        ".nascosto",
    ] {
        assert!(s.percorso_temporaneo(cattivo).is_err(), "{cattivo}");
    }
}

#[test]
fn indirizzo_del_server() {
    assert_eq!(
        api::controlla_server(" https://api.example.org/ ").unwrap(),
        "https://api.example.org"
    );
    assert!(api::controlla_server("http://api.example.org").is_err());
    assert!(api::controlla_server("http://localhost:8787").is_ok());
}

#[test]
fn flusso_completo_contro_il_server() {
    let Some((server, inviti)) = configurazione() else {
        eprintln!("TG_CLOUD_SERVER non impostata: prova saltata");
        return;
    };
    tauri::async_runtime::block_on(async {
        let d = tempfile::tempdir().unwrap();
        let email = format!("prova{}@example.org", std::process::id());
        let password = "una password lunga".to_string();

        // PC 1: registrazione e attivazione dell'ente
        let pc1 = servizio(&d, "pc1");
        pc1.registra(&server, &inviti[0], &email, password.clone(), "PC ufficio")
            .await
            .unwrap();
        assert!(pc1.stato().await.collegato);
        let attivato = pc1
            .attiva_ente("locale-1", "Associazione Prova APS")
            .await
            .unwrap();
        assert_eq!(attivato.codice_recupero.len(), 69);

        // presa in carico e prima versione
        let a = pc1
            .richiesta(
                "POST",
                &format!("/v1/enti/{}/acquisisci", attivato.ente),
                None,
            )
            .await
            .unwrap();
        let epoca = a["stato"]["epoca"].as_u64().unwrap();
        assert_eq!(a["stato"]["corrente"].as_u64().unwrap(), 0);
        let db = d.path().join("db1.sqlite");
        let contenuto: Vec<u8> = (0..3_000_000u32).map(|i| (i % 253) as u8).collect();
        std::fs::write(&db, &contenuto).unwrap();
        let c = pc1.carica("locale-1", &db, epoca, 0).await.unwrap();
        assert_eq!(
            c["versione"]["versione"]
                .as_u64()
                .or(c["versione"].as_u64()),
            Some(1)
        );
        assert_eq!(pc1.stato().await.enti["locale-1"].versione, 1);
        // versione base vecchia: rifiutata
        let e = pc1.carica("locale-1", &db, epoca, 0).await.unwrap_err();
        assert_eq!(e.codice, "versione_superata", "{e}");

        // PC 2: accesso, nome dell'ente decifrato solo con la password
        let pc2 = servizio(&d, "pc2");
        pc2.accedi(
            &server,
            &email.to_uppercase(),
            password.clone(),
            "Portatile",
        )
        .await
        .unwrap();
        let remoti = pc2.enti_remoti().await.unwrap();
        assert_eq!(remoti[0].nome.as_deref(), Some("Associazione Prova APS"));
        assert!(pc2
            .verifica_password("password sbagliata!".into())
            .await
            .is_err());
        pc2.collega_ente("locale-2", &attivato.ente).await.unwrap();

        // l'ente è in uso sul PC 1
        let e = pc2
            .richiesta(
                "POST",
                &format!("/v1/enti/{}/acquisisci", attivato.ente),
                None,
            )
            .await
            .unwrap_err();
        assert_eq!(e.codice, "in_uso");
        let etichetta = e.dettagli["etichettaTitolare"].as_str().unwrap();
        assert_eq!(pc2.decifra_etichetta(etichetta).await, "PC ufficio");

        // sola lettura: scaricare senza presa
        let scaricato = pc2.scarica("locale-2", 1).await.unwrap();
        assert_eq!(std::fs::read(&scaricato).unwrap(), contenuto);

        // presa forzata: il PC 1 non può più caricare
        let f = pc2
            .richiesta("POST", &format!("/v1/enti/{}/forza", attivato.ente), None)
            .await
            .unwrap();
        let epoca2 = f["stato"]["epoca"].as_u64().unwrap();
        assert_ne!(epoca, epoca2);
        let e = pc1.carica("locale-1", &db, epoca, 1).await.unwrap_err();
        assert_eq!(e.codice, "presa_persa", "{e}");
        std::fs::write(&db, b"seconda versione").unwrap();
        pc2.carica("locale-2", &db, epoca2, 1).await.unwrap();
        let s = pc2.scarica("locale-2", 2).await.unwrap();
        assert_eq!(std::fs::read(&s).unwrap(), b"seconda versione");

        // cambio password sul PC 2: il PC 1 resta con la chiave dell'ente (locale) ma deve riaccedere
        pc2.cambia_password(password.clone(), "nuova password lunga".into())
            .await
            .unwrap();
        assert!(pc2
            .verifica_password("nuova password lunga".into())
            .await
            .is_ok());
        let e = pc1.enti_remoti().await.unwrap_err();
        assert_eq!(e.stato, 401);
        assert!(!pc1.stato().await.collegato);

        // recupero con il codice stampato
        let pc3 = servizio(&d, "pc3");
        pc3.reimposta(
            &server,
            &email,
            "password dopo il recupero".into(),
            vec![CodiceEnte {
                ente: attivato.ente.clone(),
                codice: attivato.codice_recupero.to_lowercase(),
            }],
            "PC nuovo",
        )
        .await
        .unwrap();
        pc3.collega_ente("locale-3", &attivato.ente).await.unwrap();
        let s = pc3.scarica("locale-3", 2).await.unwrap();
        assert_eq!(std::fs::read(&s).unwrap(), b"seconda versione");

        // un codice sbagliato non basta
        let altro = cripto::codice_recupero(&cripto::casuale::<32>());
        let e = servizio(&d, "pc4")
            .reimposta(
                &server,
                &email,
                "ancora un'altra password".into(),
                vec![CodiceEnte {
                    ente: attivato.ente.clone(),
                    codice: altro,
                }],
                "x",
            )
            .await
            .unwrap_err();
        assert!(e.stato == 401 || e.stato == 403 || e.stato == 404, "{e}");

        // eliminazione dell'ente dal cloud
        pc3.elimina_ente("locale-3", "password dopo il recupero".into())
            .await
            .unwrap();
        assert!(pc3.enti_remoti().await.unwrap().is_empty());

        // eliminazione dell'account: sul PC restano solo il server e nessun collegamento
        assert!(pc3
            .elimina_account("password sbagliata!".into())
            .await
            .is_err());
        pc3.elimina_account("password dopo il recupero".into())
            .await
            .unwrap();
        let st = pc3.stato().await;
        assert!(!st.collegato && st.enti.is_empty());
        let e = pc3
            .accedi(
                &server,
                &email,
                "password dopo il recupero".into(),
                "PC nuovo",
            )
            .await
            .unwrap_err();
        assert!(e.stato == 401 || e.stato == 403 || e.stato == 404, "{e}");
        let _ = json!(null);
    });
}
