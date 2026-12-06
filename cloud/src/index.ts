// SPDX-License-Identifier: EUPL-1.2
/**
 * API del cloud di Terzo Gestionale (api.terzogestionale.app). Il protocollo è descritto in
 * cloud/README.md. Il Worker non vede mai dati in chiaro degli enti.
 */
import * as account from './account';
import * as enti from './enti';
import { limiti, oggettoEnte, type Env } from './env';
import { enteDellaChiave, verificaTrasferimento } from './trasferimenti';
import { ErroreApi, json, rispostaErrore } from './util';

export { EnteUe } from './ente';

const VERSIONE_PROTOCOLLO = 1;

type Gestore = (req: Request, env: Env, parti: string[], url: URL) => Promise<Response>;

/** Rotte con sessione: il gestore riceve anche la sessione. */
const conSessione =
  (
    f: (req: Request, env: Env, s: account.Sessione, parti: string[], url: URL) => Promise<Response>,
  ): Gestore =>
  async (req, env, parti, url) =>
    f(req, env, await account.autentica(req, env), parti, url);

const origine = (env: Env, u: URL) => env.ORIGINE_PUBBLICA || u.origin;

const ENTE = '(ente_[A-Za-z0-9_-]{16,43})';

const ROTTE: [string, RegExp, Gestore][] = [
  [
    'GET',
    /^\/v1\/stato$/,
    async (_r, env) =>
      json({ protocollo: VERSIONE_PROTOCOLLO, ...limiti(env), trasferimento: env.TRASFERIMENTO }),
  ],
  ['POST', /^\/v1\/registrazione$/, (r, env) => account.registrazione(r, env)],
  ['POST', /^\/v1\/accesso\/sale$/, (r, env) => account.sale(r, env)],
  ['POST', /^\/v1\/accesso$/, (r, env) => account.accesso(r, env)],
  ['POST', /^\/v1\/recupero\/chiave$/, (r, env) => account.chiaveRecupero(r, env)],
  ['POST', /^\/v1\/recupero\/reimposta$/, (r, env) => account.reimposta(r, env)],
  ['POST', /^\/v1\/uscita$/, conSessione((_r, env, s) => account.uscita(env, s))],
  ['GET', /^\/v1\/account$/, conSessione((_r, env, s) => account.leggiAccount(env, s))],
  ['DELETE', /^\/v1\/account$/, conSessione((r, env, s) => account.eliminaAccount(r, env, s))],
  ['POST', /^\/v1\/account\/password$/, conSessione((r, env, s) => account.cambiaPassword(r, env, s))],
  ['GET', /^\/v1\/dispositivi$/, conSessione((_r, env, s) => account.elencoDispositivi(env, s))],
  [
    'DELETE',
    /^\/v1\/dispositivi\/(dis_[A-Za-z0-9_-]{16,43})$/,
    conSessione((_r, env, s, p) => account.rimuoviDispositivo(env, s, p[0])),
  ],
  ['GET', /^\/v1\/enti$/, conSessione((_r, env, s) => enti.elencoEnti(env, s))],
  ['POST', /^\/v1\/enti$/, conSessione((r, env, s) => enti.attivaEnte(r, env, s))],
  ['GET', new RegExp(`^/v1/enti/${ENTE}$`), conSessione((_r, env, s, p) => enti.leggiEnte(env, s, p[0]))],
  [
    'DELETE',
    new RegExp(`^/v1/enti/${ENTE}$`),
    conSessione((r, env, s, p) => enti.eliminaEnte(r, env, s, p[0])),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/acquisisci$`),
    conSessione((_r, env, s, p) => enti.acquisisci(env, s, p[0], false)),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/forza$`),
    conSessione((_r, env, s, p) => enti.acquisisci(env, s, p[0], true)),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/segnale$`),
    conSessione((r, env, s, p) => enti.segnale(r, env, s, p[0])),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/rilascia$`),
    conSessione((r, env, s, p) => enti.rilascia(r, env, s, p[0])),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/prepara$`),
    conSessione((r, env, s, p, u) => enti.prepara(r, env, s, p[0], origine(env, u))),
  ],
  [
    'POST',
    new RegExp(`^/v1/enti/${ENTE}/conferma$`),
    conSessione((r, env, s, p) => enti.conferma(r, env, s, p[0])),
  ],
  [
    'GET',
    new RegExp(`^/v1/enti/${ENTE}/versioni$`),
    conSessione((_r, env, s, p) => enti.versioni(env, s, p[0])),
  ],
  [
    'GET',
    new RegExp(`^/v1/enti/${ENTE}/versioni/([1-9][0-9]{0,9})$`),
    conSessione((_r, env, s, p, u) => enti.scarica(env, s, p[0], Number(p[1]), origine(env, u))),
  ],
  ['PUT', /^\/v1\/trasferimenti$/, caricaPacchetto],
  ['GET', /^\/v1\/trasferimenti$/, scaricaPacchetto],
];

/** Modalità `worker`: caricamento di un pacchetto cifrato con un indirizzo firmato. */
async function caricaPacchetto(req: Request, env: Env, _p: string[], url: URL): Promise<Response> {
  const r = await verificaTrasferimento(env, url, 'PUT');
  if (Number(req.headers.get('content-length')) !== r.dimensione || !req.body)
    throw new ErroreApi(
      400,
      'dimensione_errata',
      'La dimensione del pacchetto non corrisponde a quella dichiarata.',
    );
  // dopo l'annullamento o la scadenza l'indirizzo non vale più
  if (!(await oggettoEnte(env, enteDellaChiave(r.chiave)).caricamentoAtteso(r.chiave, r.dimensione!)))
    throw new ErroreApi(409, 'caricamento_sconosciuto', 'Caricamento non preparato, annullato o scaduto.');
  // scrittura solo-creazione e atomica: un secondo caricamento con lo stesso indirizzo (anche in
  // contemporanea, o dopo la conferma) non può sostituire il pacchetto già scritto
  const scritto = await env.ARCHIVIO.put(r.chiave, req.body, {
    onlyIf: new Headers({ 'if-none-match': '*' }),
    httpMetadata: { contentType: 'application/octet-stream' },
  });
  if (!scritto)
    throw new ErroreApi(
      409,
      'gia_caricato',
      'Pacchetto già caricato: per cambiarlo serve un nuovo caricamento.',
    );
  return json({ ok: true });
}

async function scaricaPacchetto(_req: Request, env: Env, _p: string[], url: URL): Promise<Response> {
  const r = await verificaTrasferimento(env, url, 'GET');
  const o = await env.ARCHIVIO.get(r.chiave);
  if (!o) throw new ErroreApi(404, 'versione_non_trovata', 'Pacchetto non più presente.');
  return new Response(o.body, {
    headers: {
      'content-type': 'application/octet-stream',
      'content-length': String(o.size),
      'cache-control': 'no-store',
    },
  });
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    try {
      let trovata = false;
      for (const [metodo, re, gestore] of ROTTE) {
        const m = re.exec(url.pathname);
        if (!m) continue;
        trovata = true;
        if (metodo === req.method) return await gestore(req, env, m.slice(1), url);
      }
      if (trovata) throw new ErroreApi(405, 'metodo_non_consentito', 'Metodo non consentito.');
      throw new ErroreApi(404, 'non_trovato', 'Indirizzo sconosciuto.');
    } catch (e) {
      if (e instanceof ErroreApi) return rispostaErrore(e);
      console.error(e);
      return rispostaErrore(new ErroreApi(500, 'errore_interno', 'Errore interno del server.'));
    }
  },
} satisfies ExportedHandler<Env>;
