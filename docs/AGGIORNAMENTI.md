# Aggiornamenti integrati: configurazione e rilascio

Dalla versione 0.3.0 il programma si aggiorna da solo (Impostazioni › Aggiornamenti) con
[tauri-plugin-updater](https://v2.tauri.app/plugin/updater/). Prima di installare crea un **punto di ripristino
verificato** di tutti gli enti del computer.

## Come funziona la sicurezza

- Ogni pacchetto di aggiornamento è firmato con una **chiave privata minisign** che esiste solo nei secret di
  GitHub. Il programma contiene la **chiave pubblica** (`plugins.updater.pubkey` in `src-tauri/tauri.conf.json`)
  e rifiuta qualunque pacchetto con una firma diversa, anche se arriva dall'indirizzo giusto.
- Questa firma si aggiunge alla firma Authenticode degli installatori Windows: la prima protegge il canale di
  aggiornamento, la seconda l'installatore scaricato a mano.
- **Se la chiave privata va persa** non si possono più pubblicare aggiornamenti per le versioni già installate:
  gli utenti dovranno reinstallare a mano una versione con la nuova chiave pubblica. Conservane una copia
  cifrata offline (per esempio nel gestore di password).

## Configurazione (una volta sola)

Chiave in uso dal 5 dicembre 2026: minisign `87DE3957146C5A70` (già inserita in `tauri.conf.json`; restano da
impostare i secret del punto 3).

1. Genera la coppia di chiavi sul tuo computer (ti chiede una password: sceglila tu):

   ```powershell
   npx tauri signer generate -w "$env:USERPROFILE\.tauri\terzo-gestionale.key"
   ```

2. Copia il contenuto di `terzo-gestionale.key.pub` in `plugins.updater.pubkey` di `src-tauri/tauri.conf.json`,
   al posto del testo `DA_IMPOSTARE…`, e fai il commit. La chiave pubblica non è un segreto.
3. Su GitHub, *Settings › Environments › release › Environment secrets*, aggiungi:
   - `TAURI_SIGNING_PRIVATE_KEY`: il contenuto di `terzo-gestionale.key`;
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: la password scelta al punto 1.

   Tutti i job di build ora girano nell'ambiente `release`, quindi le regole di protezione dell'ambiente (revisori,
   tag ammessi) valgono anche per questa chiave.

Senza questi passi la build di rilascio si ferma al controllo «Updater configuration»
(`scripts/verifica-config-aggiornamenti.mjs`). Le build locali non ne hanno bisogno: senza chiave pubblica il
programma mostra solo il link alla pagina dei rilasci.

## Pubblicare una versione

1. Aggiorna la versione in `package.json`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json`, poi crea il tag
   `vX.Y.Z`: il workflow *Release* prepara la bozza con installatori, pacchetti firmati (`.sig`), `latest.json`,
   `SHA256SUMS.txt` e l'attestazione di provenienza.
2. Controlla la bozza e pubblicala.
3. **Il programma propone l'aggiornamento solo se la release è pubblicata come «Latest»**, non come
   *pre-release*: l'indirizzo letto è `releases/latest/download/latest.json`, e GitHub esclude le pre-release da
   `latest`. Per un rilascio di prova lascia la spunta *pre-release*: chi vuole lo installa a mano.

## Indirizzo degli aggiornamenti e dominio

Oggi l'unico indirizzo è quello di GitHub. Con il dominio `terzogestionale.app` si potrà aggiungere in testa a
`plugins.updater.endpoints` un indirizzo come `https://aggiornamenti.terzogestionale.app/latest.json` (per esempio
un Worker Cloudflare che legge le release di GitHub): permette di scegliere canali diversi (stabile, beta) e di
spostare i file senza toccare le versioni già installate. Resta sicuro anche se quell'indirizzo venisse
compromesso, perché i pacchetti sono comunque verificati con la chiave pubblica.

## Tornare a una versione precedente

Da Impostazioni › Aggiornamenti › Punti di ripristino, **Torna alla versione X**: il programma verifica il punto,
salva lo stato attuale in un nuovo punto, rimette gli archivi com'erano prima dell'aggiornamento, si chiude e apre
la pagina della versione da reinstallare. Gli archivi del punto sono nello schema della versione precedente, che
quindi li apre senza problemi.

I punti di ripristino stanno nella cartella dati del programma (`punti-ripristino`), separati dai backup; se ne
conservano tre. Ogni copia ha nome e formato di un normale backup (`…_prima-aggiornamento.tgbak.sqlite`), quindi si
può ripristinare anche a mano dalla pagina Backup.
