# Cloud di Terzo Gestionale: server

Server del cloud facoltativo di Terzo Gestionale: un Worker Cloudflare con D1, un Durable Object per ente e R2.
Conserva **copie cifrate** degli archivi degli enti e gestisce la **presa in carico**: più dispositivi, uno alla
volta.

Il server non vede mai dati in chiaro. Cifratura e decifratura avvengono nel programma. Al server arrivano:
- pacchetti cifrati;
- nomi ed etichette cifrati;
- chiavi degli enti protette;
- impronte SHA-256 dei segreti di accesso.

Il programma resta completamente utilizzabile senza cloud.

Questo documento descrive il protocollo (versione 1), così che chiunque possa verificarlo o ospitare il proprio
server.

## Architettura

| Componente | Contenuto |
| --- | --- |
| Worker (`src/index.ts`) | API HTTP senza stato, `api.terzogestionale.app` |
| D1 (`migrations/`, giurisdizione UE) | account, inviti, dispositivi, sessioni, enti e chiavi degli enti protette |
| Durable Object `EnteUe` (`src/ente.ts`, giurisdizione UE) | uno per ente: presa in carico, epoca, versione corrente, elenco versioni, caricamenti in attesa, spazio usato |
| R2 (giurisdizione UE) | un oggetto per versione: `enti/<ente>/db/<versione>-<caricamento>.bin` |

Il Durable Object esegue le richieste di un ente una alla volta. Per questo la presa in carico non può finire a
due dispositivi e una nuova versione si accetta solo se parte da quella corrente.

## Crittografia (lato programma)

Il server non controlla la crittografia, ma il protocollo la presuppone:

1. **Password → due chiavi.** Argon2id(password, `sale`) produce 64 byte, che HKDF divide in:
   - **chiave di accesso** (32 byte): inviata al server, che ne conserva solo lo SHA-256;
   - **chiave principale**: non lascia mai il PC.
2. **Chiave dell'ente.** 32 byte casuali. Il server ne conserva due copie protette con XChaCha20-Poly1305:
   - `chiavePrincipale`, protetta con la chiave principale;
   - `chiaveRecupero`, protetta con la chiave di recupero.
3. **Chiave di recupero.** 32 byte casuali, mostrati una sola volta come codice da stampare. Il programma ne
   ricava una **prova di recupero** (32 byte, es. con HKDF) che il server conserva come SHA-256.
4. **Pacchetti.** La copia del database è cifrata a blocchi con XChaCha20-Poly1305. I dati associati di ogni
   blocco includono ente, numero di versione e posizione del blocco. Così il server non può riordinare, troncare o
   spacciare una versione vecchia per nuova. Il programma rifiuta numeri di versione più bassi dell'ultimo visto.

Il client del programma è in `src-tauri/src/cloud/`: crittografia, rete e stato locale in Rust, così chiavi e
richieste non passano dalla pagina. La logica di apertura e di sincronizzazione è in `src/app/cloud.ts`. In
dettaglio:
- Argon2id con 64 MiB, 3 passaggi e parallelismo 1; HKDF-SHA256 con etichette `terzo-gestionale/cloud/v1/...`;
- pacchetti a blocchi da 1 MiB con intestazione `TGCLOUD1`;
- codice di recupero di 32 byte più 3 di controllo, in base32 Crockford.

La prova completa contro un server locale:

```sh
TG_CLOUD_SERVER=http://127.0.0.1:8787 TG_CLOUD_INVITI=<invito1> cargo test --manifest-path src-tauri/Cargo.toml flusso_completo
```

Il server conserva l'impronta dei segreti con un hash veloce. Basta perché sono segreti ad alta entropia:
indovinare la password richiede comunque Argon2id per ogni tentativo.

## Protocollo (v1)

Tutte le richieste e le risposte sono JSON. I campi binari sono in base64 standard. Le rotte autenticate vogliono
`Authorization: Bearer <token>`. Gli errori hanno la forma:

```json
{ "errore": "codice", "messaggio": "Testo in italiano.", "...": "dettagli" }
```

### Account e accesso

| Rotta | Corpo | Risposta |
| --- | --- | --- |
| `GET /v1/stato` | — | `protocollo`, `quota`, `maxVersioni`, `presaMs`, `trasferimento` |
| `POST /v1/registrazione` | `invito`, `email`, `sale` (16–64 B), `chiaveAccesso` (32 B), `etichettaDispositivo` (cifrata) | 201: `account`, `dispositivo`, `token`, `scade` |
| `POST /v1/accesso/sale` | `email` | `sale` (per un indirizzo sconosciuto, un sale finto ma stabile) |
| `POST /v1/accesso` | `email`, `chiaveAccesso` e `dispositivo` (già registrato) oppure `etichettaDispositivo` (nuovo) | `account`, `dispositivo`, `token`, `scade` (30 giorni) |
| `POST /v1/uscita` 🔒 | — | chiude la sessione |
| `GET /v1/account` 🔒 | — | `id`, `email`, `sale`, `creato`, `dispositivo` |
| `DELETE /v1/account` 🔒 | `chiaveAccesso` | elimina account, enti, pacchetti e dispositivi; da quando inizia, nessun accesso né attivazione di enti |
| `POST /v1/account/password` 🔒 | `chiaveAccesso`, `nuovaSale`, `nuovaChiaveAccesso`, `enti: [{ente, chiavePrincipale}]` (tutti) | chiude le altre sessioni |
| `GET /v1/dispositivi` 🔒 | — | `dispositivi: [{id, etichetta, creato, ultimoUso, questo}]` |
| `DELETE /v1/dispositivi/:id` 🔒 | — | rimuove il dispositivo e le sue sessioni |

Account e dispositivo nascono solo con un invito valido, non scaduto e non usato. Se l'invito indica un indirizzo,
vale solo per quello. Invito e account cambiano nella stessa transazione; l'invito resta consumato anche se l'account viene eliminato.
Un indirizzo già registrato riceve la stessa risposta di un invito non valido (403 `invito_non_valido`): la
registrazione non rivela chi ha un account.

### Recupero

| Rotta | Corpo | Risposta |
| --- | --- | --- |
| `POST /v1/recupero/chiave` | `email`, `ente`, `prova` | `chiaveRecupero` (la chiave dell'ente protetta col codice di recupero) |
| `POST /v1/recupero/reimposta` | `email`, `nuovaSale`, `nuovaChiaveAccesso`, `enti: [{ente, prova, chiavePrincipale}]` (tutti) | chiude tutte le sessioni |

Cambio password e reimpostazione chiedono le nuove `chiavePrincipale` di **tutti** gli enti dell'account. Cambiare
la chiave principale renderebbe inutilizzabili quelle vecchie.

Nella reimpostazione il server verifica prima le prove ricevute e solo dopo controlla che l'elenco sia completo.
Finché non c'è almeno una prova valida risponde sempre 403 `recupero_negato`: non rivela se l'indirizzo ha un
account né quanti enti ha.

Le chiavi dell'account hanno una **generazione**, che cambia a ogni rotazione:
- la rotazione riesce solo se gli enti dell'account sono ancora quelli elencati, altrimenti risponde 409
  `conflitto_chiavi` e non cambia nulla;
- un ente si attiva solo da una sessione della generazione corrente, così nessun ente resta protetto con una
  chiave principale già sostituita.

### Enti

| Rotta | Corpo | Risposta |
| --- | --- | --- |
| `GET /v1/enti` 🔒 | — | `enti: [{id, nome, chiavePrincipale, creato}]` |
| `POST /v1/enti` 🔒 | `nome` (cifrato), `chiavePrincipale`, `chiaveRecupero`, `provaRecupero` (32 B) | 201: `id`, `quota`, `maxVersioni` |
| `GET /v1/enti/:id` 🔒 | — | dati dell'ente e `stato` (presa in carico, versione corrente, spazio usato) |
| `DELETE /v1/enti/:id` 🔒 | `chiaveAccesso` | elimina l'ente e tutti i suoi pacchetti |

### Presa in carico

| Rotta | Corpo | Risposta / errori |
| --- | --- | --- |
| `POST /v1/enti/:id/acquisisci` 🔒 | — | `stato` (`epoca`, `titolare`, `scade`, `corrente`…) e `versione` corrente; 409 `in_uso` con `titolare`, `etichettaTitolare`, `dal`, `scade` |
| `POST /v1/enti/:id/forza` 🔒 | — | come sopra, più `precedente` ed `etichettaPrecedente` |
| `POST /v1/enti/:id/segnale` 🔒 | `epoca` | `scade`; 409 `presa_persa` |
| `POST /v1/enti/:id/rilascia` 🔒 | `epoca` | `rilasciata` |

Regole:
- La presa in carico ha un **titolare** (dispositivo) e un'**epoca**.
- L'epoca cambia ogni volta che la presa passa a un altro dispositivo, o viene forzata. Da quel momento il
  dispositivo precedente non può più segnalare, preparare o confermare versioni (`presa_persa`).
- Le modifiche che ha fatto dopo restano come copia separata sul suo PC.
- La presa **scade** dopo 15 minuti senza segnali. Il programma ne manda uno ogni 5 minuti. La scadenza serve solo
  a permettere agli altri di prenderla senza forzare: finché nessuno la prende, il titolare può continuare.
- Senza presa si può sempre scaricare una versione (sola lettura).

### Versioni

| Rotta | Corpo | Risposta / errori |
| --- | --- | --- |
| `POST /v1/enti/:id/prepara` 🔒 | `epoca`, `versioneBase`, `dimensione` | `caricamento`, `versione`, `trasferimento`; 409 `versione_superata` (con `corrente`), 413 `quota_superata` |
| `POST /v1/enti/:id/conferma` 🔒 | `epoca`, `versioneBase`, `caricamento` | `versione`, `eliminate`; 409 `presa_persa`, `versione_superata`, `caricamento_sconosciuto`, `oggetto_mancante`, `dimensione_errata`; 413 `quota_superata` |
| `GET /v1/enti/:id/versioni` 🔒 | — | `corrente`, `versioni: [{versione, dimensione, creata, dispositivo}]` |
| `GET /v1/enti/:id/versioni/:n` 🔒 | — | `versione`, `trasferimento` per scaricarla |

Caricamento di una nuova versione:
1. `prepara` restituisce un **trasferimento**: `{ metodo, url, scade, intestazioni }`, valido al massimo 5 minuti.
2. Il programma invia il pacchetto con `PUT url`, insieme alle `intestazioni` e a `Content-Length`.
3. `conferma` accetta la versione solo se tutte queste condizioni sono vere:
   - la presa è ancora del dispositivo, con la stessa epoca;
   - `versioneBase` è la versione corrente (scrittura condizionale);
   - il pacchetto c'è e ha la dimensione dichiarata;
   - lo spazio basta.

Si conservano le ultime `maxVersioni` versioni (10), che fanno anche da punti di ripristino nel cloud. Le più
vecchie si eliminano da R2.

Altre regole:
- **Quota:** 500 MB per ente, contando le versioni che restano dopo la rotazione.
- **Un solo caricamento in attesa per ente:** un nuovo `prepara` annulla il precedente.
- I caricamenti non confermati entro 15 minuti si eliminano.
- Gli oggetti annullati, ruotati o di un ente eliminato si cancellano subito. Una pulizia finale avviene quando
  ogni indirizzo di caricamento che poteva ricrearli è scaduto.
- Ogni giorno il prefisso R2 dell'ente si riconcilia: si elimina ogni oggetto che non è una versione conservata né
  un caricamento atteso (es. un PUT lento finito dopo la scadenza). Dopo l'eliminazione dell'ente il prefisso si
  svuota ancora ogni giorno per 7 giorni.

### Trasferimenti

| Modalità (`TRASFERIMENTO`) | Come funziona |
| --- | --- |
| `worker` (predefinita) | `url` punta a `/v1/trasferimenti` del Worker, firmato con HMAC-SHA-256 su metodo, chiave dell'oggetto, dimensione e scadenza. Il Worker scrive o legge R2 tramite il binding |
| `diretto` | `url` è un URL firmato S3 di R2: il pacchetto non passa dal Worker. Servono credenziali S3 di R2 limitate al bucket |

In entrambe le modalità il caricamento è **solo creazione** (`If-None-Match: *`, compresa tra le intestazioni
firmate): un pacchetto già scritto non si può sostituire con lo stesso indirizzo, né prima né dopo la conferma,
neppure con richieste contemporanee. Un secondo tentativo riceve 409 `gia_caricato` (in modalità `diretto`, 412
da R2): per cambiare il pacchetto serve un nuovo `prepara`.

## Messa in servizio

Richiede un account Cloudflare e `npx wrangler login`. I nomi sono quelli di `wrangler.jsonc`.

```sh
cd cloud
npm ci
npx wrangler d1 create terzo-gestionale-cloud-eu --jurisdiction eu   # copia database_id in wrangler.jsonc
npx wrangler r2 bucket create terzo-gestionale-enti --jurisdiction eu
npx wrangler d1 migrations apply DB --remote
npx wrangler secret put SEGRETO_SERVER                   # almeno 32 caratteri casuali
npx wrangler deploy
```

- **Dominio.** Il dominio (`api.terzogestionale.app`) deve essere una zona dello stesso account. `custom_domain`
  crea da solo il record DNS e il certificato.
- **Inviti della beta.** Si creano con `node scripts/invito.mjs [email] [--giorni 30] --remoto`. Lo script stampa
  il codice una sola volta; nel database finisce solo la sua impronta.
- **Modalità `diretto`.** Crea un token API R2 con permesso di lettura e scrittura sul solo bucket, poi imposta:
  - `TRASFERIMENTO=diretto`;
  - `R2_ENDPOINT=https://<account-id>.eu.r2.cloudflarestorage.com`;
  - i segreti `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`.
- **Self-hosting.** Cambia `name`, `routes`, `ORIGINE_PUBBLICA`, i nomi delle risorse e i limiti in `vars`.

Variabili (`vars`):

| Nome | Predefinito | Significato |
| --- | --- | --- |
| `ORIGINE_PUBBLICA` | `https://api.terzogestionale.app` | indirizzo pubblico del Worker, usato negli URL firmati |
| `TRASFERIMENTO` | `worker` | `worker` o `diretto` |
| `QUOTA_BYTE` | `524288000` | spazio per ente (500 MB) |
| `MAX_VERSIONI` | `10` | versioni conservate per ente |
| `PRESA_MINUTI` | `15` | scadenza della presa in carico senza segnali |
| `MAX_ENTI_PER_ACCOUNT` | `3` | limite della beta |

Il binding `LIMITE_ACCESSI` limita a 10 al minuto, per indirizzo IP, i tentativi di registrazione, accesso e
recupero.

## Sviluppo e test

```sh
cd cloud
npm ci
npm test                 # test nel runtime Workers (@cloudflare/vitest-plugin, Miniflare)
npm run typecheck
cp .dev.vars.esempio .dev.vars
npx wrangler d1 migrations apply DB --local
node scripts/invito.mjs  # invito per il database locale
npm run dev              # http://localhost:8787
```

I test coprono:
- registrazione con invito;
- accesso, dispositivi, sessioni e limite di frequenza;
- presa in carico, anche contemporanea, forzata e scaduta;
- epoca superata e versione base vecchia;
- caricamenti annullati e scaduti;
- quota e rotazione delle versioni;
- firme alterate;
- cambio password e recupero;
- eliminazione di enti e account.

## Limiti noti della fase 1

- Un ente appartiene a un solo account. Gli inviti di altre persone (con coppie di chiavi X25519) arriveranno in
  una fase successiva.
- Gli allegati sono dentro il database, quindi ogni versione li ricarica tutti.
- Il server non invia email. Inviti e recupero non dipendono dall'indirizzo email.
