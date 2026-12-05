// SPDX-License-Identifier: EUPL-1.2
//! Crittografia del cloud. Tutto avviene sul PC: al server arrivano solo dati cifrati, chiavi
//! protette e l'impronta della chiave di accesso.
//!
//! - Password → Argon2id (64 MiB, 3 passaggi) → 64 byte → HKDF-SHA256 → chiave di accesso
//!   (inviata al server) e chiave principale (resta sul PC).
//! - Chiave dell'ente: 32 byte casuali, protetta con XChaCha20-Poly1305 dalla chiave principale e
//!   dalla chiave di recupero.
//! - Codice di recupero: 32 byte casuali + 3 byte di controllo, in base32 (Crockford) a gruppi di 4.
//! - Pacchetti: il database cifrato a blocchi da 1 MiB (costruzione STREAM). I dati associati di ogni
//!   blocco legano intestazione, ente, versione, posizione e «ultimo blocco»: il server non può
//!   scambiare, riordinare, troncare o spacciare una versione per un'altra.

use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::Path;

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::rand_core::RngCore;
use chacha20poly1305::aead::{Aead, AeadCore, KeyInit, OsRng, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

pub type Chiave = Zeroizing<[u8; 32]>;

/// Parametri di Argon2id (memoria in KiB).
#[derive(Clone, Copy)]
pub struct ParametriPassword {
    pub memoria_kib: u32,
    pub passaggi: u32,
}

pub const PARAMETRI_PASSWORD: ParametriPassword = ParametriPassword {
    memoria_kib: 64 * 1024,
    passaggi: 3,
};

/// Contesti (dati associati) dei dati protetti: un valore protetto per uno scopo non vale per un altro.
pub const CONTESTO_CHIAVE_PRINCIPALE: &[u8] = b"terzo-gestionale/cloud/v1/chiave-ente/principale";
pub const CONTESTO_CHIAVE_RECUPERO: &[u8] = b"terzo-gestionale/cloud/v1/chiave-ente/recupero";
pub const CONTESTO_NOME_ENTE: &[u8] = b"terzo-gestionale/cloud/v1/nome-ente";
pub const CONTESTO_ETICHETTA: &[u8] = b"terzo-gestionale/cloud/v1/etichetta-dispositivo";

const FORMATO_PROTETTO: u8 = 1;
const MAGIA_PACCHETTO: &[u8; 8] = b"TGCLOUD1";
const FORMATO_PACCHETTO: u8 = 1;
pub const BLOCCO: usize = 1024 * 1024;
const TAG: usize = 16;
const INTESTAZIONE: usize = 8 + 1 + 4 + 16;

pub fn casuale<const N: usize>() -> Zeroizing<[u8; N]> {
    let mut b = Zeroizing::new([0u8; N]);
    OsRng.fill_bytes(&mut *b);
    b
}

fn hkdf(materiale: &[u8], info: &str) -> Chiave {
    let mut k = Zeroizing::new([0u8; 32]);
    Hkdf::<Sha256>::new(None, materiale)
        .expand(info.as_bytes(), &mut *k)
        .expect("lunghezza HKDF valida");
    k
}

pub fn sha256(dati: &[u8]) -> [u8; 32] {
    Sha256::digest(dati).into()
}

/// Chiavi ricavate dalla password dell'account.
pub struct ChiaviAccount {
    /// Inviata al server (che ne conserva lo SHA-256).
    pub accesso: Chiave,
    /// Protegge le chiavi degli enti; non lascia mai il PC.
    pub principale: Chiave,
    /// Protegge le etichette dei dispositivi; conservata sul PC per mostrarle senza password.
    pub etichette: Chiave,
}

pub fn deriva(password: &str, sale: &[u8], p: ParametriPassword) -> Result<ChiaviAccount, String> {
    let parametri =
        Params::new(p.memoria_kib, p.passaggi, 1, Some(64)).map_err(|e| e.to_string())?;
    let mut uscita = Zeroizing::new([0u8; 64]);
    Argon2::new(Algorithm::Argon2id, Version::V0x13, parametri)
        .hash_password_into(password.as_bytes(), sale, &mut *uscita)
        .map_err(|e| e.to_string())?;
    let principale = hkdf(&*uscita, "terzo-gestionale/cloud/v1/principale");
    Ok(ChiaviAccount {
        accesso: hkdf(&*uscita, "terzo-gestionale/cloud/v1/accesso"),
        etichette: hkdf(&*principale, "terzo-gestionale/cloud/v1/etichette"),
        principale,
    })
}

/// Protegge `dati` con XChaCha20-Poly1305: formato (1) | nonce (24) | cifrato con tag.
pub fn proteggi(chiave: &[u8; 32], dati: &[u8], contesto: &[u8]) -> Vec<u8> {
    let cifrario = XChaCha20Poly1305::new(chiave.into());
    let nonce = XChaCha20Poly1305::generate_nonce(&mut OsRng);
    let cifrato = cifrario
        .encrypt(
            &nonce,
            Payload {
                msg: dati,
                aad: contesto,
            },
        )
        .expect("cifratura in memoria");
    let mut out = Vec::with_capacity(1 + 24 + cifrato.len());
    out.push(FORMATO_PROTETTO);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&cifrato);
    out
}

pub fn apri(
    chiave: &[u8; 32],
    protetto: &[u8],
    contesto: &[u8],
) -> Result<Zeroizing<Vec<u8>>, String> {
    if protetto.len() < 1 + 24 + TAG || protetto[0] != FORMATO_PROTETTO {
        return Err("dato protetto in un formato sconosciuto".into());
    }
    let nonce = XNonce::from_slice(&protetto[1..25]);
    XChaCha20Poly1305::new(chiave.into())
        .decrypt(
            nonce,
            Payload {
                msg: &protetto[25..],
                aad: contesto,
            },
        )
        .map(Zeroizing::new)
        .map_err(|_| "chiave errata oppure dato alterato".into())
}

pub fn apri_chiave(chiave: &[u8; 32], protetto: &[u8], contesto: &[u8]) -> Result<Chiave, String> {
    let v = apri(chiave, protetto, contesto)?;
    let mut k = Zeroizing::new([0u8; 32]);
    if v.len() != 32 {
        return Err("chiave protetta di lunghezza errata".into());
    }
    k.copy_from_slice(&v);
    Ok(k)
}

// ---------- codice di recupero ----------

const ALFABETO: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// Chiavi ricavate dal codice di recupero di un ente.
pub struct ChiaviRecupero {
    /// Protegge la copia «di recupero» della chiave dell'ente.
    pub protezione: Chiave,
    /// Prova di possesso del codice (il server ne conserva lo SHA-256).
    pub prova: Chiave,
}

pub fn chiavi_recupero(segreto: &[u8; 32]) -> ChiaviRecupero {
    ChiaviRecupero {
        protezione: hkdf(segreto, "terzo-gestionale/cloud/v1/recupero/chiave"),
        prova: hkdf(segreto, "terzo-gestionale/cloud/v1/recupero/prova"),
    }
}

/// 32 byte + 3 byte di controllo → 56 caratteri base32 in 14 gruppi da 4.
pub fn codice_recupero(segreto: &[u8; 32]) -> String {
    let mut dati = Zeroizing::new(Vec::with_capacity(35));
    dati.extend_from_slice(segreto);
    dati.extend_from_slice(&sha256(segreto)[..3]);
    let mut caratteri = Zeroizing::new(String::with_capacity(70));
    let (mut accumulo, mut bit) = (0u32, 0u32);
    for &b in dati.iter() {
        accumulo = (accumulo << 8) | b as u32;
        bit += 8;
        while bit >= 5 {
            bit -= 5;
            caratteri.push(ALFABETO[((accumulo >> bit) & 31) as usize] as char);
        }
        accumulo &= (1 << bit) - 1;
    }
    caratteri
        .as_bytes()
        .chunks(4)
        .map(|g| std::str::from_utf8(g).unwrap())
        .collect::<Vec<_>>()
        .join("-")
}

pub fn leggi_codice_recupero(codice: &str) -> Result<Chiave, String> {
    let errore = || "codice di recupero non valido: controlla di averlo copiato tutto".to_string();
    let mut valori = Vec::with_capacity(56);
    for c in codice.chars() {
        let c = match c.to_ascii_uppercase() {
            '-' | ' ' | '\t' | '\n' | '\r' => continue,
            'O' => '0',
            'I' | 'L' => '1',
            altro => altro,
        };
        let v = ALFABETO
            .iter()
            .position(|&a| a as char == c)
            .ok_or_else(errore)?;
        valori.push(v as u32);
    }
    if valori.len() != 56 {
        return Err(errore());
    }
    let mut dati = Zeroizing::new(Vec::with_capacity(35));
    let (mut accumulo, mut bit) = (0u32, 0u32);
    for v in valori {
        accumulo = (accumulo << 5) | v;
        bit += 5;
        if bit >= 8 {
            bit -= 8;
            dati.push((accumulo >> bit) as u8);
            accumulo &= (1 << bit) - 1;
        }
    }
    let mut segreto = Zeroizing::new([0u8; 32]);
    segreto.copy_from_slice(&dati[..32]);
    if dati[32..35] != sha256(&*segreto)[..3] {
        return Err(errore());
    }
    Ok(segreto)
}

// ---------- pacchetti ----------

/// Dimensione del pacchetto cifrato per un database di `n` byte (serve a `prepara` prima di cifrare).
pub fn dimensione_pacchetto(n: u64) -> u64 {
    let blocchi = n.div_ceil(BLOCCO as u64).max(1);
    INTESTAZIONE as u64 + n + blocchi * TAG as u64
}

fn dati_associati(
    intestazione: &[u8],
    ente: &str,
    versione: u64,
    indice: u64,
    ultimo: bool,
) -> Vec<u8> {
    let mut ad = Vec::with_capacity(intestazione.len() + ente.len() + 32);
    ad.extend_from_slice(intestazione);
    ad.extend_from_slice(&(ente.len() as u32).to_be_bytes());
    ad.extend_from_slice(ente.as_bytes());
    ad.extend_from_slice(&versione.to_be_bytes());
    ad.extend_from_slice(&indice.to_be_bytes());
    ad.push(ultimo as u8);
    ad
}

fn nonce_blocco(prefisso: &[u8], indice: u64) -> XNonce {
    let mut n = [0u8; 24];
    n[..16].copy_from_slice(prefisso);
    n[16..].copy_from_slice(&indice.to_be_bytes());
    n.into()
}

/// Legge fino a `buf.len()` byte (meno solo alla fine del file).
fn leggi_pieno(r: &mut impl Read, buf: &mut [u8]) -> std::io::Result<usize> {
    let mut letti = 0;
    while letti < buf.len() {
        match r.read(&mut buf[letti..])? {
            0 => break,
            n => letti += n,
        }
    }
    Ok(letti)
}

/// Cifra il file `origine` in `destinazione` per la versione `versione` dell'ente `ente`.
pub fn cifra_pacchetto(
    chiave: &[u8; 32],
    ente: &str,
    versione: u64,
    origine: &Path,
    destinazione: &Path,
) -> Result<u64, String> {
    let e = |x: std::io::Error| x.to_string();
    let n = std::fs::metadata(origine).map_err(e)?.len();
    let mut lettore = BufReader::new(File::open(origine).map_err(e)?);
    let mut scrittore = BufWriter::new(File::create(destinazione).map_err(e)?);
    let prefisso = casuale::<16>();
    let mut intestazione = Vec::with_capacity(INTESTAZIONE);
    intestazione.extend_from_slice(MAGIA_PACCHETTO);
    intestazione.push(FORMATO_PACCHETTO);
    intestazione.extend_from_slice(&(BLOCCO as u32).to_be_bytes());
    intestazione.extend_from_slice(&*prefisso);
    scrittore.write_all(&intestazione).map_err(e)?;
    let cifrario = XChaCha20Poly1305::new(chiave.into());
    let blocchi = n.div_ceil(BLOCCO as u64).max(1);
    let mut buf = Zeroizing::new(vec![0u8; BLOCCO]);
    for indice in 0..blocchi {
        let letti = leggi_pieno(&mut lettore, &mut buf).map_err(e)?;
        let ultimo = indice + 1 == blocchi;
        if (!ultimo && letti != BLOCCO) || (ultimo && lettore.read(&mut [0u8; 1]).map_err(e)? != 0)
        {
            return Err("il file è cambiato durante la cifratura".into());
        }
        let ad = dati_associati(&intestazione, ente, versione, indice, ultimo);
        let cifrato = cifrario
            .encrypt(
                &nonce_blocco(&*prefisso, indice),
                Payload {
                    msg: &buf[..letti],
                    aad: &ad,
                },
            )
            .map_err(|_| "cifratura non riuscita".to_string())?;
        scrittore.write_all(&cifrato).map_err(e)?;
    }
    scrittore.flush().map_err(e)?;
    scrittore.get_ref().sync_all().map_err(e)?;
    let scritti = std::fs::metadata(destinazione).map_err(e)?.len();
    if scritti != dimensione_pacchetto(n) {
        return Err("dimensione del pacchetto inattesa".into());
    }
    Ok(scritti)
}

/// Decifra un pacchetto e lo scrive in `destinazione`. Rifiuta pacchetti di un altro ente o di un'altra
/// versione, alterati, troncati o allungati.
pub fn decifra_pacchetto(
    chiave: &[u8; 32],
    ente: &str,
    versione: u64,
    origine: &Path,
    destinazione: &Path,
) -> Result<u64, String> {
    let e = |x: std::io::Error| x.to_string();
    let alterato = || "pacchetto alterato, di un altro ente o di un'altra versione".to_string();
    let totale = std::fs::metadata(origine).map_err(e)?.len();
    if totale < (INTESTAZIONE + TAG) as u64 {
        return Err(alterato());
    }
    let mut lettore = BufReader::new(File::open(origine).map_err(e)?);
    let mut intestazione = [0u8; INTESTAZIONE];
    lettore.read_exact(&mut intestazione).map_err(e)?;
    if &intestazione[..8] != MAGIA_PACCHETTO
        || intestazione[8] != FORMATO_PACCHETTO
        || u32::from_be_bytes(intestazione[9..13].try_into().unwrap()) as usize != BLOCCO
    {
        return Err("pacchetto in un formato sconosciuto: aggiorna il programma".into());
    }
    let prefisso = &intestazione[13..];
    let cifrario = XChaCha20Poly1305::new(chiave.into());
    let mut scrittore = BufWriter::new(File::create(destinazione).map_err(e)?);
    let mut resto = totale - INTESTAZIONE as u64;
    let mut buf = vec![0u8; BLOCCO + TAG];
    let mut indice = 0u64;
    let mut scritti = 0u64;
    while resto > 0 {
        let ultimo = resto <= (BLOCCO + TAG) as u64;
        let lunghezza = if ultimo { resto as usize } else { BLOCCO + TAG };
        if lunghezza < TAG {
            return Err(alterato());
        }
        lettore.read_exact(&mut buf[..lunghezza]).map_err(e)?;
        let ad = dati_associati(&intestazione, ente, versione, indice, ultimo);
        let chiaro = Zeroizing::new(
            cifrario
                .decrypt(
                    &nonce_blocco(prefisso, indice),
                    Payload {
                        msg: &buf[..lunghezza],
                        aad: &ad,
                    },
                )
                .map_err(|_| alterato())?,
        );
        scrittore.write_all(&chiaro).map_err(e)?;
        scritti += chiaro.len() as u64;
        resto -= lunghezza as u64;
        indice += 1;
    }
    scrittore.flush().map_err(e)?;
    scrittore.get_ref().sync_all().map_err(e)?;
    Ok(scritti)
}

#[cfg(test)]
mod test {
    use super::*;

    const VELOCE: ParametriPassword = ParametriPassword {
        memoria_kib: 64,
        passaggi: 1,
    };

    fn cartella() -> tempfile::TempDir {
        tempfile::tempdir().unwrap()
    }

    #[test]
    fn derivazione_stabile_e_separata() {
        let a = deriva("password lunga", b"0123456789abcdef", VELOCE).unwrap();
        let b = deriva("password lunga", b"0123456789abcdef", VELOCE).unwrap();
        let c = deriva("password lungA", b"0123456789abcdef", VELOCE).unwrap();
        let d = deriva("password lunga", b"0123456789abcdeF", VELOCE).unwrap();
        assert_eq!(*a.accesso, *b.accesso);
        assert_eq!(*a.principale, *b.principale);
        assert_ne!(*a.accesso, *a.principale);
        assert_ne!(*a.principale, *a.etichette);
        assert_ne!(*a.accesso, *c.accesso);
        assert_ne!(*a.accesso, *d.accesso);
    }

    /// Vettore fisso: se cambia, gli account esistenti non potrebbero più accedere.
    #[test]
    fn vettore_di_derivazione() {
        let k = deriva("Terzo Gestionale", &[7u8; 16], PARAMETRI_PASSWORD).unwrap();
        let hex = |b: &[u8]| b.iter().map(|x| format!("{x:02x}")).collect::<String>();
        // valori confermati con un'implementazione indipendente (hash-wasm + HKDF di Node.js)
        assert_eq!(
            hex(&*k.accesso),
            "f8bfd3c0c6ce4ea31fbea3f2967ad347b2daaa44e0d3114726e621292bbdec4d"
        );
        assert_eq!(
            hex(&*k.principale),
            "b3c05069c857e97ef98f392a7f260129ac0daba172a83c27b50be720d4480fb0"
        );
    }

    #[test]
    fn protezione_legata_al_contesto() {
        let k = casuale::<32>();
        let p = proteggi(&k, b"segreto", CONTESTO_NOME_ENTE);
        assert_eq!(&*apri(&k, &p, CONTESTO_NOME_ENTE).unwrap(), b"segreto");
        assert!(apri(&k, &p, CONTESTO_ETICHETTA).is_err());
        assert!(apri(&casuale::<32>(), &p, CONTESTO_NOME_ENTE).is_err());
        let mut alterato = p.clone();
        *alterato.last_mut().unwrap() ^= 1;
        assert!(apri(&k, &alterato, CONTESTO_NOME_ENTE).is_err());
        // due protezioni dello stesso dato sono diverse (nonce casuale)
        assert_ne!(p, proteggi(&k, b"segreto", CONTESTO_NOME_ENTE));
    }

    #[test]
    fn codice_di_recupero() {
        let s = casuale::<32>();
        let codice = codice_recupero(&s);
        assert_eq!(codice.len(), 56 + 13);
        assert_eq!(*leggi_codice_recupero(&codice).unwrap(), *s);
        // spazi, minuscole e lettere ambigue
        let digitato = codice
            .replace('-', " ")
            .to_lowercase()
            .replace('0', "o")
            .replace('1', "l");
        assert_eq!(*leggi_codice_recupero(&digitato).unwrap(), *s);
        // un carattere sbagliato viene riconosciuto dal controllo
        let mut sbagliato: Vec<char> = codice.chars().collect();
        sbagliato[5] = if sbagliato[5] == 'A' { 'B' } else { 'A' };
        assert!(leggi_codice_recupero(&sbagliato.into_iter().collect::<String>()).is_err());
        assert!(leggi_codice_recupero(&codice[..60]).is_err());
        let r = chiavi_recupero(&s);
        assert_ne!(*r.prova, *r.protezione);
    }

    fn prova_pacchetto(n: usize) {
        let d = cartella();
        let (chiaro, pacchetto, uscita) =
            (d.path().join("a"), d.path().join("b"), d.path().join("c"));
        let dati: Vec<u8> = (0..n).map(|i| (i * 31 % 251) as u8).collect();
        std::fs::write(&chiaro, &dati).unwrap();
        let k = casuale::<32>();
        let dim = cifra_pacchetto(&k, "ente_abc", 7, &chiaro, &pacchetto).unwrap();
        assert_eq!(dim, dimensione_pacchetto(n as u64));
        assert_eq!(
            decifra_pacchetto(&k, "ente_abc", 7, &pacchetto, &uscita).unwrap(),
            n as u64
        );
        assert_eq!(std::fs::read(&uscita).unwrap(), dati);
        // altra versione, altro ente, altra chiave
        assert!(decifra_pacchetto(&k, "ente_abc", 6, &pacchetto, &uscita).is_err());
        assert!(decifra_pacchetto(&k, "ente_abd", 7, &pacchetto, &uscita).is_err());
        assert!(decifra_pacchetto(&casuale::<32>(), "ente_abc", 7, &pacchetto, &uscita).is_err());
    }

    #[test]
    fn pacchetti_di_ogni_dimensione() {
        for n in [0, 1, BLOCCO - 1, BLOCCO, BLOCCO + 1, 2 * BLOCCO + 17] {
            prova_pacchetto(n);
        }
    }

    #[test]
    fn pacchetti_troncati_allungati_o_riordinati() {
        let d = cartella();
        let (chiaro, pacchetto, uscita) =
            (d.path().join("a"), d.path().join("b"), d.path().join("c"));
        std::fs::write(&chiaro, vec![5u8; 3 * BLOCCO]).unwrap();
        let k = casuale::<32>();
        cifra_pacchetto(&k, "ente_x", 1, &chiaro, &pacchetto).unwrap();
        let originale = std::fs::read(&pacchetto).unwrap();
        let blocco = BLOCCO + TAG;
        let prova = |byte: Vec<u8>| {
            std::fs::write(&pacchetto, byte).unwrap();
            decifra_pacchetto(&k, "ente_x", 1, &pacchetto, &uscita)
        };
        // troncato a un confine di blocco: l'ultimo blocco rimasto non è marcato «ultimo»
        assert!(prova(originale[..INTESTAZIONE + 2 * blocco].to_vec()).is_err());
        // allungato
        let mut lungo = originale.clone();
        lungo.extend_from_slice(&[0u8; 20]);
        assert!(prova(lungo).is_err());
        // due blocchi scambiati
        let mut scambiato = originale.clone();
        let (a, b) = (INTESTAZIONE, INTESTAZIONE + blocco);
        let primo = scambiato[a..a + blocco].to_vec();
        scambiato.copy_within(b..b + blocco, a);
        scambiato[b..b + blocco].copy_from_slice(&primo);
        assert!(prova(scambiato).is_err());
        // un bit cambiato
        let mut bit = originale.clone();
        bit[INTESTAZIONE + 10] ^= 0x80;
        assert!(prova(bit).is_err());
        assert!(prova(originale).is_ok());
    }
}
