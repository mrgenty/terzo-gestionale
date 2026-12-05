// SPDX-License-Identifier: EUPL-1.2
/** Strumenti comuni: risposte JSON, errori, validazione e crittografia di servizio. */

export class ErroreApi extends Error {
  constructor(
    readonly stato: number,
    readonly codice: string,
    messaggio: string,
    readonly dettagli?: Record<string, unknown>,
  ) {
    super(messaggio);
  }
}

export const nonValida = (messaggio: string) => new ErroreApi(400, 'richiesta_non_valida', messaggio);

export function json(dati: unknown, stato = 200): Response {
  return new Response(JSON.stringify(dati), {
    status: stato,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export function rispostaErrore(e: ErroreApi): Response {
  return json({ errore: e.codice, messaggio: e.message, ...e.dettagli }, e.stato);
}

const MAX_CORPO_JSON = 64 * 1024;

/** Legge un corpo JSON piccolo (le richieste dell'API non trasportano mai dati degli enti). */
export async function leggiJson(req: Request): Promise<Record<string, unknown>> {
  const troppo = () => new ErroreApi(413, 'richiesta_troppo_grande', 'Richiesta troppo grande.');
  const lunghezza = Number(req.headers.get('content-length') ?? '0');
  if (lunghezza > MAX_CORPO_JSON) throw troppo();
  // lettura a pezzi: anche senza Content-Length (es. chunked) non si accumula oltre il limite
  const parti: Uint8Array[] = [];
  let letti = 0;
  if (req.body) {
    const lettore = req.body.getReader();
    for (;;) {
      const { done, value } = await lettore.read();
      if (done) break;
      letti += value.byteLength;
      if (letti > MAX_CORPO_JSON) {
        await lettore.cancel();
        throw troppo();
      }
      parti.push(value);
    }
  }
  const byte = new Uint8Array(letti);
  let pos = 0;
  for (const x of parti) {
    byte.set(x, pos);
    pos += x.byteLength;
  }
  const testo = new TextDecoder().decode(byte);
  if (!testo) return {};
  let dati: unknown;
  try {
    dati = JSON.parse(testo);
  } catch {
    throw nonValida('Il corpo della richiesta non è JSON valido.');
  }
  if (!dati || typeof dati !== 'object' || Array.isArray(dati)) throw nonValida('Atteso un oggetto JSON.');
  return dati as Record<string, unknown>;
}

// ---------- validazione ----------

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Stringa base64 che decodifica in un numero di byte compreso tra min e max. */
export function base64(dati: Record<string, unknown>, campo: string, min: number, max: number): string {
  const v = dati[campo];
  if (typeof v !== 'string' || v.length % 4 !== 0 || !BASE64.test(v))
    throw nonValida(`Il campo ${campo} deve essere in base64.`);
  const byte = (v.length / 4) * 3 - (v.endsWith('==') ? 2 : v.endsWith('=') ? 1 : 0);
  if (byte < min || byte > max) throw nonValida(`Il campo ${campo} ha una lunghezza non valida.`);
  return v;
}

export function email(dati: Record<string, unknown>): string {
  const v = dati.email;
  if (typeof v !== 'string' || v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()))
    throw nonValida('Indirizzo email non valido.');
  return v.trim().toLowerCase();
}

export function intero(
  dati: Record<string, unknown>,
  campo: string,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const v = dati[campo];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw nonValida(`Il campo ${campo} deve essere un numero intero.`);
  return v;
}

export function testo(dati: Record<string, unknown>, campo: string, re: RegExp): string {
  const v = dati[campo];
  if (typeof v !== 'string' || !re.test(v)) throw nonValida(`Il campo ${campo} non è valido.`);
  return v;
}

export const RE_ID = /^[a-z]{2,4}_[A-Za-z0-9_-]{16,43}$/;
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---------- crittografia di servizio (mai sui dati degli enti) ----------

const enc = new TextEncoder();

export function base64url(byte: Uint8Array): string {
  let s = '';
  for (const b of byte) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function daBase64(v: string): Uint8Array {
  const s = atob(v);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function esadecimale(byte: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(byte)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function casuale(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** Identificativo casuale con prefisso, es. `acc_…` (128 bit). */
export function nuovoId(prefisso: string): string {
  return `${prefisso}_${base64url(casuale(16))}`;
}

export async function sha256(dati: string | Uint8Array): Promise<string> {
  return esadecimale(
    await crypto.subtle.digest('SHA-256', typeof dati === 'string' ? enc.encode(dati) : dati),
  );
}

/** Impronta di un segreto ad alta entropia inviato in base64 (chiave di accesso, prova di recupero). */
export const impronta = (b64: string) => sha256(daBase64(b64));

export function uguali(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.byteLength !== y.byteLength) return false;
  return crypto.subtle.timingSafeEqual(x, y);
}

async function chiaveHmac(segreto: string): Promise<CryptoKey> {
  if (!segreto || segreto.length < 32)
    throw new ErroreApi(500, 'configurazione', 'SEGRETO_SERVER mancante o corto.');
  return crypto.subtle.importKey('raw', enc.encode(segreto), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function hmac(segreto: string, messaggio: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await chiaveHmac(segreto), enc.encode(messaggio)));
}

export async function verificaHmac(segreto: string, messaggio: string, firma: Uint8Array): Promise<boolean> {
  return crypto.subtle.verify('HMAC', await chiaveHmac(segreto), firma, enc.encode(messaggio));
}
