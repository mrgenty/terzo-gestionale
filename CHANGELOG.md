# Registro delle modifiche

Formato ispirato a [Keep a Changelog](https://keepachangelog.com/it/1.1.0/). Le versioni seguono il
[versionamento semantico](https://semver.org/lang/it/).

## [Non rilasciato]

## [0.5.0] – 2026-12-30 (beta)

Aggiorna lo schema del database: dopo l'aggiornamento gli archivi non si aprono più con le versioni precedenti.
Prima di aggiornarli il programma ne salva una copia.

### Aggiunto

- **Rimborsi e storni**: un movimento può ridurre una categoria del tipo opposto. Per esempio la somma restituita da
  un fornitore diminuisce la spesa a cui si riferisce, invece di aumentare le entrate. Vale per rendiconto, eventi,
  raccolte fondi e grafici; in prima nota c'è il filtro «Storni».
- **Elimina account** in Impostazioni › Cloud: cancella dal cloud l'account, tutti i suoi enti con ogni versione e
  i dispositivi collegati. Le copie sui PC restano e diventano solo locali.
- Link all'informativa privacy nella registrazione al cloud e in Impostazioni › Informazioni.

### Modificato

- Nei rendiconti Mod. D e Mod. E le colonne riportano l'anno dell'esercizio (per esempio «Es. 2026» e «Es. 2025») al
  posto di «Es.t» e «Es.t-1», nell'anteprima, nel PDF e in Excel.
- Impostazioni › Informazioni descrive il cloud facoltativo accanto al funzionamento senza rete.

## [0.4.0] – 2026-12-05 (beta)

Prima versione beta. Non cambia lo schema del database.

### Aggiunto

- **Cloud facoltativo (beta gratuita, su invito)** in Impostazioni › Cloud: copia cifrata end-to-end degli enti
  per lavorare da più PC, uno alla volta, e avere punti di ripristino fuori dal computer. Tutto viene cifrato sul
  PC (Argon2id, XChaCha20-Poly1305): il server non legge né i dati né i nomi degli enti.
  - Account con invito; il nome del PC è visibile solo agli altri tuoi dispositivi.
  - Attivazione per ente con **codice di recupero** da stampare (PDF) se si dimentica la password.
  - Presa in carico all'apertura. Se l'ente è in uso altrove si può lavorare solo in locale o prenderlo in carico.
    Caricamento ogni 10 minuti e alla chiusura, oppure con «Carica adesso».
  - Ultime 10 versioni ripristinabili. Prima di sostituire i dati locali, il programma fa sempre un backup.
  - Se una versione più recente del cloud trova modifiche mai caricate su questo PC, queste vengono salvate come
    ente separato.
  - «Scarica dal cloud» dalla schermata di avvio, elenco dei dispositivi, cambio password, recupero con i codici.
  - Protocollo e server: cloud/README.md.

### Modificato

- Il backup automatico ha fino a un minuto alla chiusura della finestra (prima 8 secondi), così c'è tempo anche
  per l'ultimo caricamento nel cloud.

## [0.3.0] – 2026-12-05 (alpha)

Aggiorna lo schema del database alla versione 4: all'apertura viene fatto prima un backup verificato. È la prima
versione con gli aggiornamenti integrati: va installata a mano, le successive arriveranno dal programma.

### Corretto

- La scheda Informazioni mostra la versione installata (prima indicava sempre 0.1.0).

### Corretto (normativa)

- **Deposito del bilancio al RUNTS entro 180 giorni dalla chiusura dell'esercizio**, non più entro il 30 giugno
  (art. 48 c. 3 CTS come modificato dalla L. 104/2024; Circ. Lavoro 6/2024): 29 giugno per l'esercizio solare,
  28 negli anni bisestili. Aggiornati scadenzario, verbale tipo, ente demo e manuale.
- **Registro dei volontari inalterabile** (DM 6/10/2021, art. 3; art. 2215-bis c.c.): numero di iscrizione
  progressivo e stabile, iscrizioni non più eliminabili (la cancellazione è la data di fine attività), storico in
  sola aggiunta di iscrizioni, modifiche, cancellazioni e riattivazioni con impronte SHA-256 concatenate e
  verifica di integrità. Il PDF riporta numero, esito della verifica, impronta e come ottenere la data certa.
- **Modello D**: in calce l'annotazione dell'art. 13 c. 6 e il riquadro del rendiconto dell'art. 48 c. 3, come
  nel modello ministeriale, con i testi dell'ente (scheda «Note in calce», prima solo per il Mod. E).

### Aggiunto

- **Aggiornamenti integrati** (Impostazioni › Aggiornamenti): il programma scarica la nuova versione, ne verifica
  la firma e, prima di installarla, crea un **punto di ripristino** di tutti gli enti del computer, rilegge le
  copie e ne controlla integrità e impronte; se qualcosa non va non installa nulla. Dai punti di ripristino si
  possono ripristinare gli archivi o tornare alla versione precedente. Controllo automatico all'avvio (al massimo
  una volta al giorno, disattivabile). Configurazione per chi pubblica le versioni: docs/AGGIORNAMENTI.md.
- Test del DM 107/2021 sulle attività diverse (30% delle entrate o 66% dei costi, figurativi compresi) nei
  controlli di chiusura e nelle note in calce, con testo proposto per l'annotazione.
- Riquadro «Deposito al RUNTS» nel rendiconto: scadenza, valore del campo «Totale ricavi/entrate» (intero
  arrotondato all'unità superiore, D.D. Lavoro 249/2026) e indicazioni su PDF/A e firma digitale.
- Scadenza per la pubblicazione dei contributi pubblici da 10.000 € (L. 124/2017, art. 1 c. 125) e avviso
  sull'obbligo dell'art. 14 c. 2 CTS per entrate oltre 100.000 €.
- Metodo di pagamento «PayPal, Satispay o altro pagamento elettronico tracciabile» per le donazioni.
- Ricevute: dicitura di esenzione dall'imposta di bollo (art. 82 c. 5 CTS).

### Modificato

- Informativa privacy: niente più «senza servizi cloud»; spiega il caso della cartella dei backup sincronizzata.
- `SHA256SUMS.txt` usa gli stessi nomi dei file pubblicati su GitHub (con il punto al posto dello spazio), così
  `sha256sum -c` funziona. Editore degli installatori: «Michele Gentilini».
- Dipendenze aggiornate senza vulnerabilità note (`npm audit`: 0): react-router-dom 7.18.7, zod 4.6.7, vite
  7.3.8, vitest 4.1.12, Playwright 1.65.2, typescript-eslint 8.74.0; override di cross-spawn, ws, uuid e tar.

## [0.2.1] – 2026-12-04 (alpha)

Versione di correzione: nessuna modifica allo schema del database. I nuovi backup automatici hanno nel nome
l'identificativo dell'ente; quelli già presenti restano e non vengono più eliminati dalla rotazione.

### Sicurezza

Correzioni dalla revisione di sicurezza del 4 dicembre 2026. Un backup, un foglio di calcolo o un documento
ricevuto da terzi non può più eseguire programmi, cambiare la struttura dell'archivio, cancellare i backup di
un altro ente o bloccare il programma.

- **Apertura dei documenti.** Si aprono con il programma predefinito solo formati passivi (PDF, immagini,
  documenti Office/OpenDocument, testo) il cui contenuto corrisponde davvero all'estensione. Nome e tipo
  memorizzati nell'archivio non sono più considerati affidabili: vengono ricavati di nuovo a ogni apertura.
  Gli allegati del vecchio tipo accettano solo nomi di file semplici, senza percorsi.
- **Ripristino dei backup.** Lo schema del database deve coincidere esattamente con quello delle migrazioni
  per la versione dichiarata (niente trigger, viste, colonne, indici o vincoli in più); si controllano anche
  le chiavi esterne, i documenti archiviati e gli allegati prima di sostituire l'archivio.
- **Rotazione dei backup.** I nomi dei file contengono l'identificativo dell'ente su questo computer e la
  rotazione elimina solo i backup automatici con quell'identificativo, non più quelli con una denominazione
  simile. I backup nel vecchio formato non vengono mai eliminati automaticamente.
- **Limiti sui file.** Dimensione massima controllata prima della lettura (documenti 10 MB, fogli di calcolo
  20 MB, backup 512 MB); per i fogli .xlsx si controlla l'archivio compresso prima di aprirlo, poi righe,
  colonne e lunghezza delle celle.
- **Rilascio.** Le azioni GitHub sono fissate a un commit; la compilazione avviene senza permessi di scrittura e
  la pubblicazione della bozza allega i checksum SHA-256 e un'attestazione di provenienza firmata. La CI
  rifiuta azioni non fissate a un commit.
- **Firma del codice per Windows.** L'eseguibile e gli installatori MSI e NSIS vengono firmati con Azure
  Artifact Signing durante la compilazione (accesso ad Azure con OIDC, senza segreti nel repository); il
  rilascio si ferma se un file non risulta firmato. Configurazione in `docs/FIRMA-WINDOWS.md`.

## [0.2.0] – 2026-12-01 (alpha)

Prima versione pubblica, distribuita come **alpha** dalla pagina Releases di GitHub con installatori per
Windows, macOS e Linux.

Seconda fase: audit dell'affidabilità e moduli di gestione. Lo schema del database passa dalla versione 1 alla 3:
gli archivi esistenti vengono aggiornati automaticamente all'apertura, senza perdita di dati: prima
dell'aggiornamento il programma salva una copia verificata dell'archivio («Prima dell'aggiornamento del
programma», esclusa dalla rotazione) e, se la copia non riesce, non tocca l'archivio; le migrazioni sono
transazionali.

### Corretto

- **Transazioni sull'app desktop.** Con `tauri-plugin-sql`, `BEGIN` / `COMMIT` / `ROLLBACK` potevano finire su
  connessioni diverse del pool: un errore a metà di un'operazione composta poteva lasciare dati parziali.
  Ora le operazioni composte passano da un comando nativo (`esegui_transazione`) che usa una sola transazione
  sqlx con rollback automatico. Verificato nell'eseguibile Windows (rollback, tipi interi, chiavi esterne).
- **Migrazioni atomiche.** La modifica dello schema e l'aggiornamento della versione avvengono nella stessa
  transazione: una migrazione fallita non lascia l'archivio a metà.
- **Soglie del rendiconto senza esercizio precedente chiuso.** Un esercizio precedente aperto e parziale
  prevaleva sul dato dichiarato dall'utente. Ora l'ordine è: esercizio precedente chiuso, valore dichiarato,
  esercizio precedente aperto (provvisorio), primo esercizio dell'ente (stima); l'affidabilità del dato è
  mostrata accanto al modello consigliato.
- **Categorie usate.** Cambiare il tipo (entrata/uscita) di una categoria già usata invertiva in silenzio il
  segno dei movimenti nel rendiconto: ora è impedito. Voce e tipo devono essere coerenti.
- **Import ripetuto.** Reimportare lo stesso file duplicava i movimenti: ora i duplicati sono riconosciuti e
  esclusi per impostazione predefinita.
- **Permessi del file system.** L'app poteva leggere e scrivere in tutta la home dell'utente: ora solo nella
  cartella dati dell'app, nella cartella dei backup e nei file scelti esplicitamente dall'utente.

### Aggiunto

- **Backup prima dell'aggiornamento dello schema** (problema trovato nella verifica nativa: il backup di apertura
  veniva fatto dopo la migrazione, quindi non esisteva una copia della versione precedente).
- **Rendiconto provvisorio / definitivo**: finché l'esercizio è aperto, anteprima, PDF ed Excel riportano
  «PROVVISORIO». Controllo dei movimenti incoerenti (categoria del tipo opposto, data fuori esercizio).
- **Backup cifrati** (AES-256-GCM, chiave da password con PBKDF2-SHA256, 310.000 iterazioni), da portare fuori
  dal computer; ripristino con verifica.
- **Eventi**: date, luogo, responsabile, stato, attività con scadenze, preventivo per categoria e consuntivo,
  movimenti attribuiti, documenti, turni e raccolta fondi collegata.
- **Raccolte fondi** occasionali e abituali: movimenti attribuiti alle voci dello schema ministeriale, beni
  raccolti in natura, relazione illustrativa guidata, **rendiconto della singola raccolta occasionale** secondo
  l'Allegato 1 al DM 9 giugno 2022, in PDF ed Excel; controllo di coerenza con la sezione C del rendiconto.
- **5 per mille** (sezione attivabile nelle Impostazioni): annualità collegata all'incasso, spese attribuite per
  voce, accantonamento, **Mod. A** e **Mod. B** (D.D. 488/2021) in PDF, relazione, elenco dei giustificativi in PDF
  ed Excel, scadenze calcolate dalla data di percezione, regole diverse sopra i 20.000 € (piattaforma
  ministeriale, D.D. 396/2022).
- **Turni dei volontari**: calendario mensile o per evento, disponibilità, assegnazioni, presenze e ore svolte,
  blocco delle sovrapposizioni, ore per volontario esportabili in Excel.
- **Budget**: preventivo annuale per categoria (anche a partire dal consuntivo dell'anno prima), confronto con il
  consuntivo calcolato dalla prima nota, scostamenti, indicatori di gestione.
- **Archivio documenti**: file salvati nel database (quindi inclusi nei backup), impronta SHA-256 contro i
  duplicati e le alterazioni, tipo, numero, data, scadenza, collegamenti a movimenti, persone e fornitori,
  volontari, eventi, raccolte e 5 per mille.
- **Chiusura guidata dell'esercizio**: controlli su registrazioni, quadrature, quote, giustificativi, raccolte
  occasionali, 5 per mille e rendiconto, divisi tra anomalie bloccanti e avvisi; la chiusura è possibile solo
  senza anomalie bloccanti.
- **Attribuzioni**: un movimento resta registrato una volta sola in prima nota e può essere attribuito, anche in
  parte, a eventi, raccolte e 5 per mille; il programma impedisce di attribuire più dell'importo e blocca le
  modifiche al movimento che renderebbero incoerenti le attribuzioni.
- Scadenzario: adempimenti del 5 per mille, scadenze dei documenti e delle attività degli eventi.
- Impostazioni → Moduli: attivazione del 5 per mille e dati del rappresentante legale.
- Test: 141 test unitari e di integrazione (Vitest), 9 test end-to-end (Playwright) più gli screenshot.

### Modificato

- La chiusura dell'esercizio si fa dalla nuova pagina **Chiusura esercizio** (prima era nella scheda
  «Pronto per l'approvazione» dei Rendiconti).
- Gli allegati dei movimenti vanno nell'archivio documenti; gli allegati già presenti restano leggibili.

## [0.1.0]

Prima versione: prima nota, piano dei conti, rendiconti Modello D ed E, libro soci, quote, volontari, donazioni
e ricevute, verbali, scadenze, privacy, backup, import da Excel, app desktop Tauri per Windows.
