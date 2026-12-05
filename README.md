# Terzo Gestionale

Gestionale desktop **gratuito e open source** per gli Enti del Terzo Settore italiani (APS, ODV e altri ETS):
libro soci, quote, prima nota, rendiconto per cassa **Modello D** e **Modello E**, volontari, donazioni e ricevute,
verbali, scadenze, privacy e backup. Funziona **offline**, senza account, senza server e senza telemetria: i dati
restano sul tuo computer. L'unico collegamento a Internet è il controllo degli aggiornamenti (disattivabile), che
installa le nuove versioni solo dopo aver creato un punto di ripristino verificato di tutti gli enti.

![Home](docs/screenshot/chiaro/02-home.png)

> **Versione alpha.** Questa è la prima versione pubblica: è usabile, ma può contenere errori e cambiare anche
> in modo importante. Fai backup frequenti e segnala i problemi nelle
> [issue](https://github.com/mrgenty/terzo-gestionale/issues).
>
> **Avvertenza.** Il software non sostituisce la consulenza di un professionista. Verifica sempre rendiconti e
> documenti prima di approvarli, depositarli o consegnarli.

## Installazione (utenti)

1. Scarica l'installatore dalla pagina [Releases](https://github.com/mrgenty/terzo-gestionale/releases):
   - **Windows**: `Terzo.Gestionale_<versione>_x64-setup.exe` (consigliato) oppure il file `.msi`;
   - **macOS**: `.dmg`; **Linux**: `.AppImage` o `.deb`.
2. Avvia l'installatore e segui i passaggi. Su Windows serve WebView2, già presente su Windows 10/11 aggiornati.
   Dalla versione 0.2.1 gli installatori Windows sono firmati digitalmente (Azure Artifact Signing); finché il
   certificato non ha accumulato reputazione, SmartScreen può comunque mostrare un avviso («Ulteriori informazioni»
   → «Esegui comunque»). L'installatore macOS non è firmato: va aperto con clic destro → «Apri».
3. Apri **Terzo Gestionale**: scegli «Configura la tua associazione» (4 passi, meno di 3 minuti) oppure «Prova con
   dati di esempio» per fare pratica con l'«Associazione Demo APS».
4. Dalla versione 0.3.0 il programma si aggiorna da solo (*Impostazioni › Aggiornamenti*): prima di installare una
   nuova versione crea un punto di ripristino verificato di tutti gli enti.

Il manuale per l'utente è in [docs/MANUALE.md](docs/MANUALE.md).

**Dove sono i dati.** Un file SQLite per ente in `%APPDATA%\it.terzogestionale.app\enti\` (Windows),
`~/Library/Application Support/it.terzogestionale.app/enti/` (macOS), `~/.config/it.terzogestionale.app/enti/`
(Linux). I backup automatici vanno in `Documenti\Terzo Gestionale - Backup` (cartella modificabile).
**Non aprire lo stesso file da più computer tramite cartelle sincronizzate** (Dropbox, OneDrive…).

## Funzionalità

| Modulo              | Cosa fa                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ente e impostazioni | anagrafica, logo, personalità giuridica, RUNTS, inizio esercizio, conti (cassa, banca, posta) con saldi iniziali, più enti nello stesso programma                          |
| Libro soci          | tessera progressiva, domanda, delibera di ammissione, cessazione e causa, storico quote, stampa PDF del libro                                                              |
| Volontari           | registro dei volontari non occasionali, assicurazione, avvisi per chi non è coperto, stampa PDF                                                                            |
| Quote               | quota per esercizio, pagamenti che generano l'entrata in prima nota, morosi, lettere di sollecito PDF                                                                      |
| Prima nota          | entrate, uscite e giroconti in un pannello laterale, suggerimento della categoria, allegati, saldi in tempo reale, chiusura esercizio con riporto saldi e blocco modifiche |
| Piano dei conti     | categorie con icona mappate su una voce del Mod. D (modificabili), piano predefinito per APS/ODV                                                                           |
| Rendiconti          | procedura guidata sui modelli ammessi, Modello D ed E con confronto anno precedente, anteprima con voci cliccabili, PDF ed Excel, quadratura, figurativi, checklist        |
| Donazioni           | erogazioni in denaro e beni, ricevuta numerata per anno (art. 83 CTS), registro delle ricevute                                                                             |
| Verbali             | assemblea e consiglio, modelli precompilati, numerazione progressiva, PDF                                                                                                  |
| Scadenze            | approvazione bilancio, deposito RUNTS, 5 per mille, polizze, cariche sociali, scadenze personali                                                                           |
| Privacy             | consensi con storico, informativa PDF, export dei dati in PDF/JSON, anonimizzazione nel rispetto dei libri obbligatori                                                     |
| Backup              | automatici all'apertura e alla chiusura (ultimi 30), manuali, copie cifrate con password (AES-256-GCM), ripristino con verifica di integrità                               |
| Import              | soci e movimenti da Excel/CSV con abbinamento guidato delle colonne, segnalazione degli errori e dei duplicati                                                             |
| Eventi              | stato, responsabile, attività con scadenze, preventivo e consuntivo, movimenti e documenti collegati, turni, raccolta fondi collegata                                      |
| Raccolte fondi      | occasionali e abituali, beni in natura, relazione guidata, rendiconto della singola raccolta occasionale (Allegato 1 al DM 9/6/2022) in PDF ed Excel                       |
| 5 per mille         | attivabile: annualità, spese per voce, accantonamento, Mod. A e Mod. B (D.D. 488/2021), relazione, elenco giustificativi, scadenze; regole per importi da 20.000 €         |
| Turni volontari     | calendario, disponibilità, assegnazioni, presenze, ore per volontario in Excel                                                                                             |
| Budget              | preventivo annuale per categoria, confronto con il consuntivo dalla prima nota, scostamenti e indicatori                                                                   |
| Documenti           | archivio nel file dell'ente (incluso nei backup), ricerca, tipi, scadenze, collegamenti a movimenti, persone, eventi, raccolte, 5 per mille                                |
| Chiusura esercizio  | verifica guidata con anomalie bloccanti e avvisi prima della chiusura                                                                                                      |

Altre comodità: palette comandi **Ctrl+K**, pulsante **+ Nuovo**, «Annulla» per 5 secondi al posto dei popup di
conferma, tema chiaro/scuro/automatico, zoom con **Ctrl +/−**, tabelle con ricerca, filtri ed export Excel.

Esempi generati con l'ente demo: [docs/esempi/](docs/esempi/) (Modello D ed E in PDF e XLSX, libro soci,
registro volontari, ricevuta, rendiconto di una raccolta fondi occasionale, Mod. A e Mod. B del 5 per mille).
Le modifiche di ogni versione sono nel [CHANGELOG](CHANGELOG.md).

## Sviluppo

Requisiti: Node.js 20+ (testato con 24), Rust stabile (testato con 1.99), su Windows Visual Studio Build Tools
con il carico «Sviluppo di applicazioni desktop C++». Vedi i [prerequisiti di Tauri](https://v2.tauri.app/start/prerequisites/).

```bash
npm install
npm run dev          # frontend nel browser con sql.js (http://localhost:1420)
npm run tauri dev    # app desktop in sviluppo
npm run test         # test unitari e di integrazione (Vitest)
npm run lint         # ESLint + Prettier
npm run typecheck    # TypeScript
npm run screenshots  # test end-to-end Playwright + screenshot in docs/screenshot
npm run tauri build  # installatori (Windows: .msi e .exe NSIS)
```

Per i test Playwright serve una volta `npx playwright install chromium`.

### Struttura del progetto

```
src/
  domain/          logica pura e testata (nessuna dipendenza dalla UI)
    config/        normativa.ts (soglie e date), modelloD.ts, modelloE.ts, pianoDeiConti.ts, modelliVerbali.ts
    rendiconto/    calcolo.ts (Mod. D e aggregazione Mod. E), documento.ts (impaginazione comune)
    ammissibilita.ts, quadratura.ts, esercizi.ts, soci.ts, volontari.ts, scadenze.ts, privacy.ts,
    importazione.ts, ricevute.ts, numerazione.ts, backup.ts, money.ts, date.ts, demo.ts,
    eventi.ts, raccolte.ts, cinquePerMille.ts, attribuzioni.ts, budget.ts, turni.ts
  data/            interfaccia Db, adapter tauri-plugin-sql e sql.js, migrazioni, repository
  platform/        servizi del sistema (desktop Tauri / browser IndexedDB)
  lib/             PDF (pdfmake), Excel (ExcelJS), password, cifratura dei backup
  ui/              componenti (shadcn/ui personalizzati), tabella, glossario dei termini
  app/             avvio, layout, palette, pannelli laterali
  pages/           una pagina per modulo
src-tauri/         shell nativa Tauri 2 (comando esegui_transazione per le transazioni)
e2e/               test Playwright e screenshot
docs/              manuale, screenshot, esempi
```

### Architettura in breve

- **Un file SQLite per ente**, aperto con `tauri-plugin-sql`; nel browser (sviluppo e test) lo stesso codice usa
  `sql.js` in memoria. I repository in `src/data/repo` dipendono solo dall'interfaccia `Db`.
- **Importi in centesimi interi** e **date ISO** (`aaaa-mm-gg`), senza fusi orari.
- **Operazioni atomiche**: le operazioni composte passano dal comando nativo `esegui_transazione` (una sola
  transazione sqlx con rollback automatico); le migrazioni dello schema sono transazionali e precedute da una
  copia verificata dell'archivio.
- **La normativa è un dato**: soglie, date e scelte interpretative stanno in `src/domain/config/normativa.ts`;
  gli schemi dei Modelli D ed E in `src/domain/config/`. Cambiano senza toccare interfaccia e prima nota.

## Fonti normative (consultate il 4/12/2026)

- D.Lgs. 117/2017 (Codice del Terzo settore), art. 13, testo vigente – normattiva.it;
- DM Ministero del Lavoro 5 marzo 2020, G.U. n. 102 del 18/04/2020, Allegato 1 (Modelli A, B, C, D) – gazzettaufficiale.it e lavoro.gov.it;
- DM Ministero del Lavoro 18 febbraio 2026, G.U. n. 67 del 21/03/2026, Modello E – gazzettaufficiale.it;
- Circolare Ministero del Lavoro n. 6 del 17 aprile 2026 – lavoro.gov.it;
- Circolare n. 6 del 9 agosto 2024 e Nota n. 10358 del 14 luglio 2022 – lavoro.gov.it.

Per 5 per mille e raccolte fondi:

- D.Lgs. 111/2017, artt. 3 e 8; DPCM 23 luglio 2020 (G.U. n. 231 del 17/09/2020), artt. 16 e 17;
- Ministero del Lavoro: D.D. 488 del 22/09/2021 (Mod. A e B), D.D. 396 del 13/12/2022 (piattaforma da 20.000 €),
  Linee guida 2021 e 2022, format dell'elenco dei giustificativi, manuale della piattaforma (2/3/2026);
- D.Lgs. 117/2017, artt. 7, 48, 79, 86, 87 e 104; DM 9 giugno 2022 (G.U. n. 170 del 22/07/2022), Allegato 1;
- Agenzia delle Entrate, circolare 1/E del 19/02/2026.

Le diciture dei Modelli D ed E sono state verificate riga per riga anche sul rendering grafico dei PDF ufficiali.

## Parti DA VERIFICARE

- **Corrispondenza Modello E → Modello D**: dedotta dalla Circ. 6/2026 (ogni riga = totale della sezione), non
  pubblicata come tabella ufficiale.
- **Esercizio di riferimento per la soglia dei 60.000 €**: le fonti lo indicano espressamente solo per la scelta
  tra cassa e competenza (esercizio precedente); applicato anche al Mod. E, configurabile.
- **Enti con personalità giuridica sotto 60.000 €** dopo il 21/03/2026: per prudenza il Mod. D non è indicato
  come ammesso (configurabile).
- **Termine di approvazione del bilancio** (4 mesi, configurabile): dipende dallo statuto.
- Le note ministeriali del 2026 diverse dalla Circ. 6/2026 sono state valutate solo dal titolo.
- **5 per mille sotto i 20.000 €**: la pubblicazione sul sito non è proposta come scadenza (il Ministero la
  limita ai contributi da 20.000 €, la legge non pone soglie). Le scadenze partono dalla data di percezione
  indicata dall'utente: le fonti parlano di «ricezione», «percezione» o «accredito» senza definirle.
- **Rendiconto della singola raccolta occasionale per ETS commerciali e imprese sociali**: l'art. 87 c. 6 lo
  richiede ai non commerciali, le Linee guida a tutti; il programma lo prepara per ogni raccolta occasionale.
- **«Occasionale» e «abituale»**: nessuna fonte consultata dà una definizione numerica; la scelta è dell'ente.

Se conosci la risposta a uno di questi punti, con la fonte, apri una [issue](https://github.com/mrgenty/terzo-gestionale/issues).

## Limiti noti

- Non genera i Modelli A, B, C (bilancio per competenza), il bilancio sociale, la fatturazione elettronica.
- **Fiscalità fuori perimetro.** Dal periodo d'imposta 2026 si applica il Titolo X del CTS (regime forfetario
  dell'art. 86 per ODV e APS fino a 85.000 € di ricavi commerciali, D.Lgs. 186/2025); il passaggio delle
  associazioni dal regime IVA di esclusione a quello di esenzione è rinviato al 1/1/2036. Il programma non
  distingue le attività commerciali da quelle non commerciali (art. 79), non tiene la contabilità separata
  dell'art. 87 c. 4, non gestisce IVA, fatture elettroniche, corrispettivi telematici e dichiarazioni fiscali:
  per questo serve un consulente.
- Non calcola i limiti dei rimborsi autocertificati ai volontari (10 € al giorno e 150 € al mese, art. 17 c. 4
  CTS), non gestisce i volontari occasionali, il libro dell'organo di controllo né le soglie degli artt. 30-31.
- I PDF non sono in formato PDF/A: per il deposito al RUNTS vanno convertiti e firmati digitalmente.
- 5 per mille da 20.000 €: il rendiconto si compila sulla piattaforma ministeriale; il programma prepara i dati,
  non trasmette nulla.
- I documenti archiviati hanno un limite di 10 MB ciascuno; restano nel file dell'ente, che quindi cresce.
- Nessuna sincronizzazione cloud né uso contemporaneo da più computer.
- La password dell'ente blocca l'apertura dal programma ma **non cifra il file**: per le copie
  da portare fuori usa i backup cifrati.
- I PDF usano il font Roboto incluso in pdfmake; l'interfaccia usa Inter.
- Installatori macOS e Linux: compilati automaticamente, ma finora l'app è stata provata a fondo solo su Windows.
- Installatore macOS non firmato (vedi «Installazione»).

## Roadmap

- Modelli A, B e C (bilancio per competenza) e bilancio sociale.
- Aggiornamenti automatici dell'app.
- Funzioni cloud **facoltative** e cifrate end-to-end (backup remoti, uso da più computer), in valutazione:
  l'uso offline resterà sempre possibile e gratuito.

## Contribuire

Segnalazioni, correzioni normative e pull request sono benvenute: vedi [CONTRIBUTING.md](CONTRIBUTING.md).
Per le vulnerabilità di sicurezza segui [SECURITY.md](SECURITY.md).

## Licenza

[EUPL-1.2](LICENSE). Copyright dei contributori di Terzo Gestionale.
