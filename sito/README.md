# Sito pubblico – terzogestionale.app

Sito di presentazione di Terzo Gestionale. È statico (HTML, CSS e un piccolo script) e viene pubblicato come
**Worker Cloudflare con soli file statici** (static assets), senza codice lato server.

```
sito/
  wrangler.jsonc       configurazione del Worker (nome segnaposto)
  public/              tutto quello che viene pubblicato
    index.html         pagina iniziale
    privacy.html       privacy del sito (servita come /privacy)
    404.html           pagina per gli indirizzi inesistenti
    _headers           intestazioni HTTP (CSP, cache); non viene pubblicato come file
    assets/            stile.css, sito.js, font Inter (con licenza OFL)
    img/               schermate del programma in WebP (tema chiaro e scuro)
```

Nessuna risorsa esterna: font, immagini e script sono nel sito. La Content-Security-Policy in `_headers`
permette solo risorse dello stesso dominio.

## Anteprima locale

Serve Node.js. Dalla cartella `sito/`:

```powershell
npx wrangler@4 dev
```

Il sito è su <http://localhost:8787>. `wrangler dev` applica anche `_headers`, `/privacy` e la pagina 404 come in
produzione. Per una prova veloce senza Wrangler basta aprire `public/index.html` nel browser, ma i percorsi che
iniziano con `/` (stile, immagini) funzionano solo con un server.

## Pubblicazione

La prima volta (accesso all'account Cloudflare del progetto):

```powershell
npx wrangler@4 login
```

Poi, dalla cartella `sito/`:

```powershell
npx wrangler@4 deploy
```

Il sito viene pubblicato su `terzo-gestionale-sito.<sottodominio>.workers.dev` (non indicizzato dai motori di
ricerca, vedi `_headers`). Per collegare il dominio togli il commento dalla riga `routes` in `wrangler.jsonc`:
al deploy successivo Cloudflare crea il record DNS di `terzogestionale.app` e il certificato.

Il nome `terzo-gestionale-sito` è un segnaposto: cambialo in `wrangler.jsonc` prima del primo deploy se ne
preferisci un altro.

## Effetti di scorrimento

`assets/sito.js` aggiunge la classe `animato` alla pagina e aggiorna la variabile CSS `--p` (avanzamento da 0 a 1)
delle sezioni `.racconto` e `.manifesto`; gli elementi `.rivela` compaiono quando entrano nella finestra. Senza
JavaScript, o con l'impostazione di sistema «riduci movimento», la pagina è completa e statica.

## Aggiornare i contenuti

- Funzioni e istruzioni di installazione vengono da `README.md`, `CHANGELOG.md` e `docs/MANUALE.md`: quando
  cambiano, aggiorna anche `public/index.html`.
- Le schermate sono convertite da `docs/screenshot/{chiaro,scuro}/` (02-home, 05-rendiconti, 12-volontari,
  18-backup) in WebP, larghezza originale, qualità 80.

## Statistiche

Oggi il sito non usa cookie né strumenti di statistica. Se si attiva Cloudflare Web Analytics (non usa cookie),
prima va aggiornata `public/privacy.html` e va permesso lo script nella CSP di `public/_headers`
(`script-src` e `connect-src`).
