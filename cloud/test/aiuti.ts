// SPDX-License-Identifier: EUPL-1.2
import { env, exports } from 'cloudflare:workers';

export const ORIGINE = 'https://api.terzogestionale.app';

export function b64(n: number, riempi?: number): string {
  const byte = riempi == null ? crypto.getRandomValues(new Uint8Array(n)) : new Uint8Array(n).fill(riempi);
  return btoa(String.fromCharCode(...byte));
}

export async function sha256(testo: string | Uint8Array) {
  const d = typeof testo === 'string' ? new TextEncoder().encode(testo) : testo;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', d))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface Risposta<T = Record<string, unknown>> {
  stato: number;
  dati: T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(
  metodo: string,
  percorso: string,
  corpo?: unknown,
  token?: string,
  ip = `10.0.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`,
): Promise<Risposta<T>> {
  const headers: Record<string, string> = { 'cf-connecting-ip': ip };
  if (corpo !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await exports.default.fetch(
    new Request(new URL(percorso, ORIGINE), {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    }),
  );
  const testo = await r.text();
  return { stato: r.status, dati: testo ? JSON.parse(testo) : {} };
}

/** Trasferimento con un indirizzo firmato (PUT o GET). */
export async function trasferisci(
  t: { metodo: string; url: string; intestazioni: Record<string, string> },
  corpo?: Uint8Array,
) {
  return exports.default.fetch(
    new Request(t.url, {
      method: t.metodo,
      headers: { ...t.intestazioni, ...(corpo ? { 'content-length': String(corpo.byteLength) } : {}) },
      body: corpo,
    }),
  );
}

let contatore = 0;

export async function invito(opzioni: { email?: string; scade?: string } = {}) {
  const codice = `invito-di-prova-${++contatore}-${crypto.randomUUID()}`;
  await env.DB.prepare('INSERT INTO inviti (impronta, email, scade) VALUES (?, ?, ?)')
    .bind(await sha256(codice), opzioni.email ?? null, opzioni.scade ?? '2999-01-01T00:00:00.000Z')
    .run();
  return codice;
}

export interface Utente {
  email: string;
  chiaveAccesso: string;
  token: string;
  dispositivo: string;
  account: string;
}

export async function registra(email = `utente${++contatore}@example.org`): Promise<Utente> {
  const chiaveAccesso = b64(32);
  const r = await api('POST', '/v1/registrazione', {
    invito: await invito(),
    email,
    sale: b64(16),
    chiaveAccesso,
    etichettaDispositivo: b64(40),
  });
  if (r.stato !== 201) throw new Error(JSON.stringify(r));
  return { email, chiaveAccesso, ...r.dati };
}

/** Accesso da un nuovo dispositivo dello stesso account. */
export async function altroDispositivo(u: Utente): Promise<Utente> {
  const r = await api('POST', '/v1/accesso', {
    email: u.email,
    chiaveAccesso: u.chiaveAccesso,
    etichettaDispositivo: b64(40),
  });
  if (r.stato !== 200) throw new Error(JSON.stringify(r));
  return { ...u, ...r.dati };
}

export async function nuovoEnte(u: Utente, provaRecupero = b64(32)) {
  const r = await api(
    'POST',
    '/v1/enti',
    { nome: b64(48), chiavePrincipale: b64(72), chiaveRecupero: b64(72), provaRecupero },
    u.token,
  );
  if (r.stato !== 201) throw new Error(JSON.stringify(r));
  return r.dati.id as string;
}

export const pacchetto = (n: number, valore = 7) => new Uint8Array(n).fill(valore);

/** Carica una nuova versione: prepara, PUT, conferma. Restituisce la risposta della conferma. */
export async function caricaVersione(
  u: Utente,
  ente: string,
  epoca: number,
  versioneBase: number,
  dati: Uint8Array,
) {
  const p = await api(
    'POST',
    `/v1/enti/${ente}/prepara`,
    { epoca, versioneBase, dimensione: dati.byteLength },
    u.token,
  );
  if (p.stato !== 200) return p;
  const put = await trasferisci(p.dati.trasferimento, dati);
  if (put.status !== 200) throw new Error(`PUT ${put.status}: ${await put.text()}`);
  return api(
    'POST',
    `/v1/enti/${ente}/conferma`,
    { epoca, versioneBase, caricamento: p.dati.caricamento },
    u.token,
  );
}
