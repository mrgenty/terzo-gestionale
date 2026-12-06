// SPDX-License-Identifier: EUPL-1.2
/**
 * Account, accesso, dispositivi e recupero.
 *
 * La password non arriva mai al server: il programma ne ricava con Argon2id una *chiave di accesso*
 * (inviata qui, conservata come SHA-256) e una *chiave principale* (che resta sul PC).
 */
import { oggettoEnte, type Env } from './env';
import {
  base64,
  casuale,
  email as leggiEmail,
  ErroreApi,
  hmac,
  impronta,
  json,
  leggiJson,
  nonValida,
  nuovoId,
  RE_ID,
  sha256,
  testo,
  base64url,
  uguali,
} from './util';

const DURATA_SESSIONE_MS = 30 * 24 * 3600_000;
const MAX_DISPOSITIVI = 10;
const ETICHETTA = [16, 512] as const;

const troppiDispositivi = () =>
  new ErroreApi(409, 'troppi_dispositivi', `Al massimo ${MAX_DISPOSITIVI} dispositivi: rimuovine uno.`);
const CHIAVE_PROTETTA = [40, 256] as const;

export interface Sessione {
  account: string;
  dispositivo: string;
  impronta: string;
}

const ora = () => new Date().toISOString();

async function limita(req: Request, env: Env, ambito: string) {
  if (!env.LIMITE_ACCESSI) return;
  const ip = req.headers.get('cf-connecting-ip') ?? 'locale';
  const { success } = await env.LIMITE_ACCESSI.limit({ key: `${ambito}:${ip}` });
  if (!success) throw new ErroreApi(429, 'troppe_richieste', 'Troppi tentativi: riprova tra un minuto.');
}

export async function autentica(req: Request, env: Env): Promise<Sessione> {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization') ?? '');
  const negato = new ErroreApi(401, 'non_autenticato', 'Accesso necessario.');
  if (!m) throw negato;
  const imp = await sha256(m[1]);
  const s = await env.DB.prepare(
    'SELECT account_id AS account, dispositivo_id AS dispositivo FROM sessioni WHERE impronta = ? AND scade > ?',
  )
    .bind(imp, ora())
    .first<{ account: string; dispositivo: string }>();
  if (!s) throw negato;
  return { ...s, impronta: imp };
}

/** Credenziali verificate: la sessione nasce solo se sono ancora quelle dell'account. */
export interface Verificate {
  generazione: number;
  impronta: string;
}

const credenzialiCambiate = () =>
  new ErroreApi(
    401,
    'credenziali_errate',
    'Credenziali appena cambiate o account in eliminazione: accedi di nuovo.',
  );

export async function nuovaSessione(env: Env, account: string, dispositivo: string, v: Verificate) {
  const token = base64url(casuale(32));
  const scade = new Date(Date.now() + DURATA_SESSIONE_MS).toISOString();
  const [creata] = await env.DB.batch([
    // la sessione nasce con la generazione delle chiavi verificata, e solo se nel frattempo
    // nessun cambio password o recupero l'ha superata
    env.DB.prepare(
      `INSERT INTO sessioni (impronta, account_id, dispositivo_id, scade, generazione)
       SELECT ?, ?, ?, ?, generazione FROM account
       WHERE id = ? AND generazione = ? AND impronta_accesso = ? AND eliminazione IS NULL`,
    ).bind(await sha256(token), account, dispositivo, scade, account, v.generazione, v.impronta),
    env.DB.prepare('UPDATE dispositivi SET ultimo_uso = ? WHERE id = ?').bind(ora(), dispositivo),
    env.DB.prepare('DELETE FROM sessioni WHERE account_id = ? AND scade <= ?').bind(account, ora()),
  ]);
  if (!creata.meta.changes) throw credenzialiCambiate();
  return { account, dispositivo, token, scade };
}

/** Verifica la chiave di accesso di un account (per le operazioni distruttive). */
async function controllaChiave(env: Env, account: string, chiave: string): Promise<number> {
  // impronta e generazione lette insieme: la generazione è quella delle credenziali verificate
  const r = await env.DB.prepare('SELECT impronta_accesso AS i, generazione AS g FROM account WHERE id = ?')
    .bind(account)
    .first<{ i: string; g: number }>();
  if (!r || !uguali(r.i, await impronta(chiave)))
    throw new ErroreApi(403, 'credenziali_errate', 'Chiave di accesso errata.');
  return r.g;
}

// ---------- registrazione e accesso ----------

export async function registrazione(req: Request, env: Env): Promise<Response> {
  await limita(req, env, 'registrazione');
  const d = await leggiJson(req);
  const invito = testo(d, 'invito', /^[A-Za-z0-9-]{16,64}$/);
  const mail = leggiEmail(d);
  const sale = base64(d, 'sale', 16, 64);
  const chiave = base64(d, 'chiaveAccesso', 32, 32);
  const etichetta = base64(d, 'etichettaDispositivo', ...ETICHETTA);

  const account = nuovoId('acc');
  const dispositivo = nuovoId('dis');
  const adesso = ora();
  const impInvito = await sha256(invito);
  const impAccesso = await impronta(chiave);
  let risultati: D1Result[];
  try {
    risultati = await env.DB.batch([
      // l'account nasce solo se l'invito è valido; invito e account cambiano insieme
      env.DB.prepare(
        `INSERT INTO account (id, email, sale, impronta_accesso, creato)
         SELECT ?, ?, ?, ?, ? WHERE EXISTS (
           SELECT 1 FROM inviti WHERE impronta = ? AND usato_il IS NULL AND scade > ? AND (email IS NULL OR email = ?)
         )`,
      ).bind(account, mail, sale, impAccesso, adesso, impInvito, adesso, mail),
      env.DB.prepare(
        'UPDATE inviti SET usato_da = ?, usato_il = ? WHERE impronta = ? AND usato_il IS NULL AND EXISTS (SELECT 1 FROM account WHERE id = ?)',
      ).bind(account, adesso, impInvito, account),
      env.DB.prepare(
        'INSERT INTO dispositivi (id, account_id, etichetta, creato, ultimo_uso) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM account WHERE id = ?)',
      ).bind(dispositivo, account, etichetta, adesso, adesso, account),
    ]);
  } catch (e) {
    // stessa risposta dell'invito non valido: la registrazione non rivela quali email hanno un account
    if (String(e).includes('UNIQUE')) throw registrazioneNegata();
    throw e;
  }
  if (!risultati[0].meta.changes) throw registrazioneNegata();
  return json(await nuovaSessione(env, account, dispositivo, { generazione: 0, impronta: impAccesso }), 201);
}

const registrazioneNegata = () =>
  new ErroreApi(
    403,
    'invito_non_valido',
    'Codice di invito non valido, già usato o scaduto, oppure indirizzo email non utilizzabile.',
  );

/** Sale dell'account; per gli indirizzi sconosciuti un sale stabile ma finto (niente enumerazione). */
export async function sale(req: Request, env: Env): Promise<Response> {
  await limita(req, env, 'accesso');
  const mail = leggiEmail(await leggiJson(req));
  const r = await env.DB.prepare('SELECT sale FROM account WHERE email = ?')
    .bind(mail)
    .first<{ sale: string }>();
  if (r) return json({ sale: r.sale });
  const finto = (await hmac(env.SEGRETO_SERVER, `sale\n${mail}`)).slice(0, 16);
  return json({ sale: btoa(String.fromCharCode(...finto)) });
}

export async function accesso(req: Request, env: Env): Promise<Response> {
  await limita(req, env, 'accesso');
  const d = await leggiJson(req);
  const mail = leggiEmail(d);
  const chiave = base64(d, 'chiaveAccesso', 32, 32);
  const a = await env.DB.prepare(
    'SELECT id, impronta_accesso AS i, generazione AS g FROM account WHERE email = ?',
  )
    .bind(mail)
    .first<{ id: string; i: string; g: number }>();
  const imp = await impronta(chiave);
  if (!a || !uguali(a.i, imp)) throw new ErroreApi(401, 'credenziali_errate', 'Email o password errate.');

  let dispositivo: string;
  if (d.dispositivo != null) {
    dispositivo = testo(d, 'dispositivo', RE_ID);
    const esiste = await env.DB.prepare('SELECT 1 FROM dispositivi WHERE id = ? AND account_id = ?')
      .bind(dispositivo, a.id)
      .first();
    if (!esiste)
      throw new ErroreApi(404, 'dispositivo_sconosciuto', 'Dispositivo rimosso: va registrato di nuovo.');
  } else {
    const etichetta = base64(d, 'etichettaDispositivo', ...ETICHETTA);
    const { n } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM dispositivi WHERE account_id = ?')
      .bind(a.id)
      .first<{ n: number }>())!;
    if (n >= MAX_DISPOSITIVI) throw troppiDispositivi();
    dispositivo = nuovoId('dis');
    // il limite si ricontrolla nello stesso INSERT: accessi in parallelo non lo superano
    const inserito = await env.DB.prepare(
      `INSERT INTO dispositivi (id, account_id, etichetta, creato, ultimo_uso)
       SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM dispositivi WHERE account_id = ?) < ?`,
    )
      .bind(dispositivo, a.id, etichetta, ora(), ora(), a.id, MAX_DISPOSITIVI)
      .run();
    if (!inserito.meta.changes) throw troppiDispositivi();
  }
  return json(await nuovaSessione(env, a.id, dispositivo, { generazione: a.g, impronta: imp }));
}

export async function uscita(env: Env, s: Sessione): Promise<Response> {
  await env.DB.prepare('DELETE FROM sessioni WHERE impronta = ?').bind(s.impronta).run();
  return json({ ok: true });
}

// ---------- account ----------

export async function leggiAccount(env: Env, s: Sessione): Promise<Response> {
  const a = await env.DB.prepare('SELECT id, email, sale, creato FROM account WHERE id = ?')
    .bind(s.account)
    .first();
  return json({ ...a, dispositivo: s.dispositivo });
}

/** Elimina account, enti (con tutti i pacchetti nel cloud) e dispositivi. */
export async function eliminaAccount(req: Request, env: Env, s: Sessione): Promise<Response> {
  const d = await leggiJson(req);
  await controllaChiave(env, s.account, base64(d, 'chiaveAccesso', 32, 32));
  // prima si segna l'account come in eliminazione: da qui nessun accesso nuovo e nessuna nuova
  // attivazione di enti, quindi l'elenco letto sotto è completo (e la richiesta si può ripetere)
  await env.DB.prepare('UPDATE account SET eliminazione = COALESCE(eliminazione, ?) WHERE id = ?')
    .bind(ora(), s.account)
    .run();
  const { results } = await env.DB.prepare('SELECT id FROM enti WHERE account_id = ?')
    .bind(s.account)
    .all<{ id: string }>();
  for (const e of results) await oggettoEnte(env, e.id).elimina();
  await env.DB.prepare('DELETE FROM account WHERE id = ?').bind(s.account).run();
  return json({ ok: true, enti: results.length });
}

/**
 * Nuove chiavi per tutti gli enti dell'account: la chiave principale cambia, quindi ogni chiave
 * dell'ente protetta con quella vecchia va sostituita. Si accetta solo l'elenco completo.
 */
/** Tetto all'elenco, indipendente dall'account (il limite reale di enti è più basso). */
const MAX_ENTI_ELENCO = 100;

type ChiaviEnti = Map<string, { chiavePrincipale: string; prova?: string }>;

/** Solo il formato: non dipende dall'account, quindi non rivela nulla su di esso. */
function leggiChiaviEnti(d: Record<string, unknown>, campo: string, conProva: boolean): ChiaviEnti {
  const v = d[campo];
  if (!Array.isArray(v) || v.length > MAX_ENTI_ELENCO)
    throw nonValida(`Il campo ${campo} deve essere un elenco di enti.`);
  const visti: ChiaviEnti = new Map();
  for (const x of v) {
    if (!x || typeof x !== 'object') throw nonValida(`Elemento di ${campo} non valido.`);
    const o = x as Record<string, unknown>;
    const ente = testo(o, 'ente', RE_ID);
    if (visti.has(ente)) throw nonValida(`Il campo ${campo} elenca due volte lo stesso ente.`);
    visti.set(ente, {
      chiavePrincipale: base64(o, 'chiavePrincipale', ...CHIAVE_PROTETTA),
      prova: conProva ? base64(o, 'prova', 32, 32) : undefined,
    });
  }
  return visti;
}

function controllaCompleto(visti: ChiaviEnti, enti: string[], campo: string) {
  if (visti.size !== enti.length || enti.some((e) => !visti.has(e)))
    throw nonValida(`Il campo ${campo} deve elencare tutti gli enti dell’account.`);
}

function chiaviPerEnte(d: Record<string, unknown>, campo: string, enti: string[], conProva: boolean) {
  const visti = leggiChiaviEnti(d, campo, conProva);
  controllaCompleto(visti, enti, campo);
  return visti;
}

export async function cambiaPassword(req: Request, env: Env, s: Sessione): Promise<Response> {
  const d = await leggiJson(req);
  const generazione = await controllaChiave(env, s.account, base64(d, 'chiaveAccesso', 32, 32));
  const nuovaSale = base64(d, 'nuovaSale', 16, 64);
  const nuovaChiave = base64(d, 'nuovaChiaveAccesso', 32, 32);
  // la rotazione parte dalla generazione delle credenziali verificate, non da una letta dopo
  const attesa = { ...(await statoChiavi(env, s.account)), generazione };
  const chiavi = chiaviPerEnte(d, 'enti', attesa.enti, false);
  const ok = await ruotaChiavi(env, {
    account: s.account,
    attesa,
    nuovaSale,
    nuovaImpronta: await impronta(nuovaChiave),
    chiavi,
    sessioneDaTenere: s.impronta,
  });
  if (!ok) throw conflittoChiavi();
  return json({ ok: true });
}

// ---------- recupero con il codice di recupero ----------

const negatoRecupero = () => new ErroreApi(403, 'recupero_negato', 'Dati di recupero non validi.');

async function enteConProva(env: Env, mail: string, ente: string, prova: string) {
  const r = await env.DB.prepare(
    `SELECT e.account_id AS account, e.chiave_recupero AS chiaveRecupero, e.impronta_recupero AS i
     FROM enti e JOIN account a ON a.id = e.account_id WHERE e.id = ? AND a.email = ?`,
  )
    .bind(ente, mail)
    .first<{ account: string; chiaveRecupero: string; i: string }>();
  const imp = await impronta(prova);
  if (!r || !uguali(r.i, imp)) throw negatoRecupero();
  return r;
}

/** Restituisce la chiave dell'ente protetta con la chiave di recupero, a chi dimostra di averla. */
export async function chiaveRecupero(req: Request, env: Env): Promise<Response> {
  await limita(req, env, 'recupero');
  const d = await leggiJson(req);
  const r = await enteConProva(env, leggiEmail(d), testo(d, 'ente', RE_ID), base64(d, 'prova', 32, 32));
  return json({ chiaveRecupero: r.chiaveRecupero });
}

/** Nuova password dopo il recupero: serve la prova di recupero di ogni ente dell'account. */
export async function reimposta(req: Request, env: Env): Promise<Response> {
  await limita(req, env, 'recupero');
  const d = await leggiJson(req);
  const mail = leggiEmail(d);
  const nuovaSale = base64(d, 'nuovaSale', 16, 64);
  const nuovaChiave = base64(d, 'nuovaChiaveAccesso', 32, 32);
  // prima le prove, poi il confronto con gli enti dell'account: finché non è verificata almeno una
  // prova la risposta è sempre la stessa, così il recupero non rivela chi ha un account né quanti enti
  const chiavi = leggiChiaviEnti(d, 'enti', true);
  if (!chiavi.size) throw negatoRecupero();
  const a = await env.DB.prepare('SELECT id FROM account WHERE email = ?').bind(mail).first<{ id: string }>();
  if (!a) throw negatoRecupero();
  for (const [ente, c] of chiavi) await enteConProva(env, mail, ente, c.prova!);
  const attesa = await statoChiavi(env, a.id);
  controllaCompleto(chiavi, attesa.enti, 'enti');
  const ok = await ruotaChiavi(env, {
    account: a.id,
    attesa,
    nuovaSale,
    nuovaImpronta: await impronta(nuovaChiave),
    chiavi,
    sessioneDaTenere: null,
  });
  if (!ok) throw conflittoChiavi();
  return json({ ok: true });
}

// ---------- rotazione delle chiavi ----------

/**
 * Le chiavi dell'account hanno una *generazione*, che cambia a ogni cambio password o recupero.
 * Ogni sessione ricorda la generazione con cui è nata e può attivare enti solo se è ancora quella
 * corrente; la rotazione riesce solo se l'insieme degli enti non è cambiato nel frattempo. Così
 * nessun ente resta protetto con una chiave principale ormai sostituita.
 */
export interface StatoChiavi {
  generazione: number;
  enti: string[];
}

export async function statoChiavi(env: Env, account: string): Promise<StatoChiavi> {
  const [a, e] = await env.DB.batch([
    env.DB.prepare('SELECT generazione FROM account WHERE id = ?').bind(account),
    env.DB.prepare('SELECT id FROM enti WHERE account_id = ?').bind(account),
  ]);
  const generazione = (a.results[0] as { generazione: number } | undefined)?.generazione ?? -1;
  return { generazione, enti: (e.results as { id: string }[]).map((r) => r.id) };
}

const conflittoChiavi = () =>
  new ErroreApi(
    409,
    'conflitto_chiavi',
    'Gli enti o le chiavi dell’account sono cambiati nel frattempo: riprova.',
  );

/** Applica la rotazione in un'unica transazione; `false` se nel frattempo è cambiato qualcosa. */
export async function ruotaChiavi(
  env: Env,
  r: {
    account: string;
    attesa: StatoChiavi;
    nuovaSale: string;
    nuovaImpronta: string;
    chiavi: Map<string, { chiavePrincipale: string }>;
    sessioneDaTenere: string | null;
  },
): Promise<boolean> {
  const nuova = r.attesa.generazione + 1;
  // le istruzioni successive valgono solo se la prima ha ruotato davvero le chiavi
  const ruotata = 'EXISTS (SELECT 1 FROM account WHERE id = ? AND generazione = ? AND impronta_accesso = ?)';
  const g = [r.account, nuova, r.nuovaImpronta];
  const risultati = await env.DB.batch([
    env.DB.prepare(
      `UPDATE account SET sale = ?, impronta_accesso = ?, generazione = ?
       WHERE id = ? AND generazione = ?
         AND (SELECT COUNT(*) FROM enti WHERE account_id = ?) = ?
         AND (SELECT COUNT(*) FROM enti WHERE account_id = ? AND id IN (SELECT value FROM json_each(?))) = ?`,
    ).bind(
      r.nuovaSale,
      r.nuovaImpronta,
      nuova,
      r.account,
      r.attesa.generazione,
      r.account,
      r.attesa.enti.length,
      r.account,
      JSON.stringify(r.attesa.enti),
      r.attesa.enti.length,
    ),
    ...[...r.chiavi].map(([ente, c]) =>
      env.DB.prepare(
        `UPDATE enti SET chiave_principale = ? WHERE id = ? AND account_id = ? AND ${ruotata}`,
      ).bind(c.chiavePrincipale, ente, r.account, ...g),
    ),
    env.DB.prepare(`UPDATE sessioni SET generazione = ? WHERE impronta = ? AND ${ruotata}`).bind(
      nuova,
      r.sessioneDaTenere ?? '',
      ...g,
    ),
    env.DB.prepare(`DELETE FROM sessioni WHERE account_id = ? AND impronta <> ? AND ${ruotata}`).bind(
      r.account,
      r.sessioneDaTenere ?? '',
      ...g,
    ),
  ]);
  return risultati[0].meta.changes === 1;
}

// ---------- dispositivi ----------

export async function elencoDispositivi(env: Env, s: Sessione): Promise<Response> {
  const { results } = await env.DB.prepare(
    'SELECT id, etichetta, creato, ultimo_uso AS ultimoUso FROM dispositivi WHERE account_id = ? ORDER BY creato',
  )
    .bind(s.account)
    .all();
  return json({ dispositivi: results.map((r) => ({ ...r, questo: r.id === s.dispositivo })) });
}

export async function rimuoviDispositivo(env: Env, s: Sessione, id: string): Promise<Response> {
  const r = await env.DB.prepare('DELETE FROM dispositivi WHERE id = ? AND account_id = ?')
    .bind(id, s.account)
    .run();
  if (!r.meta.changes) throw new ErroreApi(404, 'dispositivo_sconosciuto', 'Dispositivo non trovato.');
  return json({ ok: true });
}

export async function etichettaDispositivo(env: Env, id: string | null): Promise<string | null> {
  if (!id) return null;
  const r = await env.DB.prepare('SELECT etichetta FROM dispositivi WHERE id = ?')
    .bind(id)
    .first<{ etichetta: string }>();
  return r?.etichetta ?? null;
}
