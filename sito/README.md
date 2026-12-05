# Sito pubblico – terzogestionale.app

Sito di presentazione di Terzo Gestionale. Le pagine sono statiche (HTML, CSS e un piccolo script) e vengono
pubblicate come **Worker Cloudflare con file statici** (static assets). L'unico codice lato server è
`src/index.js`, che riceve il modulo di richiesta di accesso anticipato al cloud e lo inoltra per email con
Cloudflare Email Service; i dati del modulo non vengono salvati.

```
sito/
  wrangler.jsonc       configurazione del Worker
  src/index.js         invio del modulo di accesso anticipato (POST /accesso-anticipato)
  public/              tutto quello che viene pubblicato
    index.html         pagina iniziale
    privacy.html       privacy del sito (servita come /privacy)
    404.html           pagina per gli indirizzi inesistenti
    richiesta-*.html   esito dell'invio del modulo
    _headers           intestazioni HTTP (CSP, cache); non viene pubblicato come file
    assets/            stile.css, script (sito.js, menu.js, modulo.js), font Inter (con licenza OFL)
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
produzione; l'invio del modulo viene simulato e l'email non parte. Per una prova veloce senza Wrangler basta aprire `public/index.html` nel browser, ma i percorsi che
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
