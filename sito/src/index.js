// Sito pubblico di Terzo Gestionale. Le pagine sono file statici (cartella public/); il Worker gestisce
// solo l'invio del modulo di richiesta di accesso anticipato al cloud (POST /accesso-anticipato), che
// arriva come email al progetto. Nessun dato del modulo viene salvato.

const PERCORSO_MODULO = '/accesso-anticipato';
const PAGINA_INVIATA = '/richiesta-inviata';
const PAGINA_NON_INVIATA = '/richiesta-non-inviata';

const MITTENTE = { email: 'richieste@app.terzogestionale.app', name: 'Terzo Gestionale – sito' };
const DESTINATARIO = 'dev@terzogestionale.app';

const MAX_CORPO = 8 * 1024;

const TIPI = {
  aps: 'APS – Associazione di promozione sociale',
  odv: 'ODV – Organizzazione di volontariato',
  ets: 'Altro ente del Terzo settore',
  altro: 'Altro',
};
const SOCI = {
  'fino-50': 'fino a 50',
  '51-200': 'da 51 a 200',
  '201-1000': 'da 201 a 1.000',
  'oltre-1000': 'oltre 1.000',
};
const COMPUTER = {
  '1': '1',
  '2-3': '2 o 3',
  'oltre-3': 'più di 3',
};

const EMAIL_VALIDA = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== PERCORSO_MODULO) return env.ASSETS.fetch(request);
    if (request.method !== 'POST') {
      return new Response('Metodo non consentito', { status: 405, headers: { Allow: 'POST' } });
    }
    return gestisciModulo(request, env, url);
  },
};

async function gestisciModulo(request, env, url) {
  const vai = (percorso) => Response.redirect(new URL(percorso, url.origin).toString(), 303);

  // Solo invii dal modulo del sito stesso.
  if (request.headers.get('Origin') !== url.origin) return vai(PAGINA_NON_INVIATA);
  const tipoContenuto = request.headers.get('Content-Type') ?? '';
  if (!tipoContenuto.startsWith('application/x-www-form-urlencoded')) return vai(PAGINA_NON_INVIATA);
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_CORPO) return vai(PAGINA_NON_INVIATA);

  if (env.LIMITE_RICHIESTE) {
    const chiave = request.headers.get('CF-Connecting-IP') ?? 'sconosciuto';
    const { success } = await env.LIMITE_RICHIESTE.limit({ key: chiave });
    if (!success) return vai(PAGINA_NON_INVIATA);
  }

  const testo = await request.text();
  if (testo.length > MAX_CORPO) return vai(PAGINA_NON_INVIATA);
  const campi = new URLSearchParams(testo);

  // Campo nascosto: se è compilato l'invio viene da un programma automatico. Si risponde come se fosse
  // andato a buon fine, senza inviare nulla.
  if ((campi.get('sito') ?? '') !== '') return vai(PAGINA_INVIATA);

  const richiesta = leggiRichiesta(campi);
  if (!richiesta) return vai(PAGINA_NON_INVIATA);

  try {
    await env.EMAIL.send({
      from: MITTENTE,
      to: DESTINATARIO,
      replyTo: richiesta.email,
      subject: `Richiesta di accesso anticipato al cloud – ${richiesta.associazione}`,
      text: componiTesto(richiesta),
    });
  } catch (errore) {
    console.error('Invio della richiesta non riuscito', errore?.code ?? '', errore?.message ?? errore);
    return vai(PAGINA_NON_INVIATA);
  }
  return vai(PAGINA_INVIATA);
}

// Restituisce i campi puliti e controllati, oppure null se la richiesta non è valida.
function leggiRichiesta(campi) {
  const riga = (nome, min, max) => {
    const valore = (campi.get(nome) ?? '').trim();
    if (valore.length < min || valore.length > max) return null;
    if (/[\u0000-\u001f\u007f]/.test(valore)) return null;
    return valore;
  };
  const scelta = (nome, valori, obbligatoria) => {
    const valore = campi.get(nome) ?? '';
    if (valore === '') return obbligatoria ? null : '';
    return Object.hasOwn(valori, valore) ? valori[valore] : null;
  };

  const associazione = riga('associazione', 2, 120);
  const tipo = scelta('tipo', TIPI, true);
  const comune = riga('comune', 2, 80);
  const soci = scelta('soci', SOCI, true);
  const computer = scelta('computer', COMPUTER, false);
  const nome = riga('nome', 2, 80);
  const email = riga('email', 6, 254);
  const ruolo = riga('ruolo', 0, 80);

  const note = (campi.get('note') ?? '').replace(/\r\n?/g, '\n').trim();
  const noteValide = note.length <= 1500 && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(note);

  if (campi.get('consenso') !== 'si') return null;
  if (associazione === null || tipo === null || comune === null || soci === null || computer === null) return null;
  if (nome === null || email === null || ruolo === null || !noteValide) return null;
  if (!EMAIL_VALIDA.test(email)) return null;

  return { associazione, tipo, comune, soci, computer, nome, ruolo, email, note };
}

function componiTesto(r) {
  const righe = [
    'Nuova richiesta di accesso anticipato al cloud dal sito terzogestionale.app.',
    '',
    'ASSOCIAZIONE',
    `Nome: ${r.associazione}`,
    `Tipo: ${r.tipo}`,
    `Comune e provincia: ${r.comune}`,
    `Soci: ${r.soci}`,
    `Computer su cui userebbe il programma: ${r.computer || 'non indicato'}`,
    '',
    'REFERENTE',
    `Nome: ${r.nome}`,
    `Ruolo: ${r.ruolo || 'non indicato'}`,
    `Email: ${r.email}`,
    '',
    'NOTE',
    r.note || '(nessuna)',
    '',
    'Chi ha inviato la richiesta ha dichiarato di aver preso visione dell\'informativa privacy',
    '(https://terzogestionale.app/privacy#modulo) e chiede di essere ricontattato sulla beta del cloud.',
    'Rispondi a questa email per scrivere direttamente al referente.',
  ];
  return righe.join('\n');
}
