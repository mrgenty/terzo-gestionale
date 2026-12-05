// SPDX-License-Identifier: EUPL-1.2
/** Enti nel cloud: attivazione, presa in carico, versioni. */
import { etichettaDispositivo, type Sessione } from './account';
import type { Esito } from './ente';
import { limiti, type Env } from './env';
import { firmaTrasferimento, VALIDITA_URL_MS } from './trasferimenti';
import {
  base64,
  ErroreApi,
  impronta,
  intero,
  json,
  leggiJson,
  nuovoId,
  RE_UUID,
  testo,
  uguali,
} from './util';

const NOME = [16, 1024] as const;
const CHIAVE_PROTETTA = [40, 256] as const;

/** Trasforma un esito del Durable Object in risposta (o errore). */
function esito<T>(e: Esito<T>): T {
  if (!e.ok) throw new ErroreApi(e.stato, e.codice, e.messaggio, e.dettagli);
  const { ok: _ok, ...resto } = e as { ok: true } & T;
  return resto as T;
}

const stub = (env: Env, ente: string) => env.ENTE.getByName(ente);

/** Controlla che l'ente esista e appartenga all'account della sessione. */
async function proprio(env: Env, s: Sessione, ente: string) {
  const r = await env.DB.prepare(
    'SELECT id, nome, chiave_principale AS chiavePrincipale, creato FROM enti WHERE id = ? AND account_id = ?',
  )
    .bind(ente, s.account)
    .first<{ id: string; nome: string; chiavePrincipale: string; creato: string }>();
  if (!r) throw new ErroreApi(404, 'ente_non_trovato', 'Ente non trovato.');
  return r;
}

export async function elencoEnti(env: Env, s: Sessione): Promise<Response> {
  const { results } = await env.DB.prepare(
    'SELECT id, nome, chiave_principale AS chiavePrincipale, creato FROM enti WHERE account_id = ? ORDER BY creato',
  )
    .bind(s.account)
    .all();
  return json({ enti: results });
}

const troppiEnti = (max: number) =>
  new ErroreApi(409, 'troppi_enti', `Nella beta al massimo ${max} enti per account.`);

export async function attivaEnte(req: Request, env: Env, s: Sessione): Promise<Response> {
  const d = await leggiJson(req);
  const nome = base64(d, 'nome', ...NOME);
  const chiavePrincipale = base64(d, 'chiavePrincipale', ...CHIAVE_PROTETTA);
  const chiaveRecupero = base64(d, 'chiaveRecupero', ...CHIAVE_PROTETTA);
  const prova = base64(d, 'provaRecupero', 32, 32);
  const max = Number(env.MAX_ENTI_PER_ACCOUNT) || 3;
  const { n } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM enti WHERE account_id = ?')
    .bind(s.account)
    .first<{ n: number }>())!;
  if (n >= max) throw troppiEnti(max);

  const id = nuovoId('ente');
  esito(await stub(env, id).inizializza(id));
  // l'ente nasce solo se la sessione appartiene ancora alla generazione corrente delle chiavi:
  // dopo un cambio password la sua chiavePrincipale sarebbe protetta con la chiave vecchia
  const r = await env.DB.prepare(
    `INSERT INTO enti (id, account_id, nome, chiave_principale, chiave_recupero, impronta_recupero, creato)
     SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
       SELECT 1 FROM sessioni s JOIN account a ON a.id = s.account_id
       WHERE s.impronta = ? AND s.account_id = ? AND s.generazione = a.generazione AND a.eliminazione IS NULL
     ) AND (SELECT COUNT(*) FROM enti WHERE account_id = ?) < ?`,
  )
    .bind(
      id,
      s.account,
      nome,
      chiavePrincipale,
      chiaveRecupero,
      await impronta(prova),
      new Date().toISOString(),
      s.impronta,
      s.account,
      s.account,
      max,
    )
    .run();
  if (!r.meta.changes) {
    await stub(env, id).elimina();
    // il limite si ricontrolla nello stesso INSERT: richieste in parallelo non lo superano
    const { n: dopo } = (await env.DB.prepare('SELECT COUNT(*) AS n FROM enti WHERE account_id = ?')
      .bind(s.account)
      .first<{ n: number }>())!;
    if (dopo >= max) throw troppiEnti(max);
    const inEliminazione = await env.DB.prepare(
      'SELECT 1 FROM account WHERE id = ? AND eliminazione IS NOT NULL',
    )
      .bind(s.account)
      .first();
    if (inEliminazione)
      throw new ErroreApi(409, 'account_in_eliminazione', 'L’account è in corso di eliminazione.');
    throw new ErroreApi(
      409,
      'conflitto_chiavi',
      'Le chiavi dell’account sono cambiate: accedi di nuovo e riprova.',
    );
  }
  return json({ id, quota: limiti(env).quota, maxVersioni: limiti(env).maxVersioni }, 201);
}

async function conEtichetta<T extends { stato: { titolare: string | null } }>(env: Env, r: T) {
  return {
    ...r,
    stato: { ...r.stato, etichettaTitolare: await etichettaDispositivo(env, r.stato.titolare) },
  };
}

export async function leggiEnte(env: Env, s: Sessione, ente: string): Promise<Response> {
  const e = await proprio(env, s, ente);
  return json({ ...e, ...(await conEtichetta(env, esito(await stub(env, ente).stato()))) });
}

export async function eliminaEnte(req: Request, env: Env, s: Sessione, ente: string): Promise<Response> {
  const d = await leggiJson(req);
  const chiave = base64(d, 'chiaveAccesso', 32, 32);
  const a = await env.DB.prepare('SELECT impronta_accesso AS i FROM account WHERE id = ?')
    .bind(s.account)
    .first<{ i: string }>();
  if (!a || !uguali(a.i, await impronta(chiave)))
    throw new ErroreApi(403, 'credenziali_errate', 'Chiave di accesso errata.');
  await proprio(env, s, ente);
  const r = esito(await stub(env, ente).elimina());
  await env.DB.prepare('DELETE FROM enti WHERE id = ?').bind(ente).run();
  return json({ ok: true, oggetti: r.oggetti });
}

// ---------- presa in carico ----------

export async function acquisisci(env: Env, s: Sessione, ente: string, forzata: boolean): Promise<Response> {
  await proprio(env, s, ente);
  const o = stub(env, ente);
  const r = (forzata ? await o.forza(s.dispositivo) : await o.acquisisci(s.dispositivo)) as Esito<{
    stato: { titolare: string | null };
    precedente?: string | null;
  }>;
  if (!r.ok && r.codice === 'in_uso')
    r.dettagli = {
      ...r.dettagli,
      etichettaTitolare: await etichettaDispositivo(env, r.dettagli?.titolare as string),
    };
  const v = esito(r);
  const risposta: Record<string, unknown> = await conEtichetta(env, v);
  if (forzata) risposta.etichettaPrecedente = await etichettaDispositivo(env, v.precedente ?? null);
  return json(risposta);
}

export async function segnale(req: Request, env: Env, s: Sessione, ente: string): Promise<Response> {
  const d = await leggiJson(req);
  await proprio(env, s, ente);
  return json(esito(await stub(env, ente).segnale(s.dispositivo, intero(d, 'epoca'))));
}

export async function rilascia(req: Request, env: Env, s: Sessione, ente: string): Promise<Response> {
  const d = await leggiJson(req);
  await proprio(env, s, ente);
  return json(esito(await stub(env, ente).rilascia(s.dispositivo, intero(d, 'epoca'))));
}

// ---------- versioni ----------

export async function prepara(
  req: Request,
  env: Env,
  s: Sessione,
  ente: string,
  origine: string,
): Promise<Response> {
  const d = await leggiJson(req);
  await proprio(env, s, ente);
  const r = esito(
    await stub(env, ente).prepara(
      s.dispositivo,
      intero(d, 'epoca'),
      intero(d, 'versioneBase'),
      intero(d, 'dimensione', 1),
    ),
  );
  const trasferimento = await firmaTrasferimento(env, origine, {
    metodo: 'PUT',
    chiave: r.chiave,
    dimensione: r.dimensione,
    scade: Math.min(r.scade, Date.now() + VALIDITA_URL_MS),
  });
  return json({ caricamento: r.caricamento, versione: r.versione, trasferimento });
}

export async function conferma(req: Request, env: Env, s: Sessione, ente: string): Promise<Response> {
  const d = await leggiJson(req);
  await proprio(env, s, ente);
  return json(
    esito(
      await stub(env, ente).conferma(
        s.dispositivo,
        intero(d, 'epoca'),
        intero(d, 'versioneBase'),
        testo(d, 'caricamento', RE_UUID),
      ),
    ),
  );
}

export async function versioni(env: Env, s: Sessione, ente: string): Promise<Response> {
  await proprio(env, s, ente);
  return json(esito(await stub(env, ente).versioni()));
}

/** Indirizzo firmato per scaricare una versione (anche senza presa in carico: sola lettura). */
export async function scarica(
  env: Env,
  s: Sessione,
  ente: string,
  n: number,
  origine: string,
): Promise<Response> {
  await proprio(env, s, ente);
  const v = esito(await stub(env, ente).versione(n));
  const trasferimento = await firmaTrasferimento(env, origine, {
    metodo: 'GET',
    chiave: v.chiave,
    scade: Date.now() + VALIDITA_URL_MS,
  });
  return json({ versione: v.info, trasferimento });
}
