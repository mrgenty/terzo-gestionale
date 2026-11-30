// SPDX-License-Identifier: EUPL-1.2
/**
 * Password di apertura dell'ente (blocco all'apertura, NON cifratura del file: per le copie da portare fuori servono i backup cifrati).
 * Hash PBKDF2-SHA256 con sale casuale tramite Web Crypto.
 */
export interface HashPassword {
  sale: string;
  hash: string;
  iterazioni: number;
}

const ITERAZIONI = 210_000;
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const daB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriva(password: string, sale: Uint8Array, iterazioni: number): Promise<string> {
  const chiave = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sale as BufferSource, iterations: iterazioni },
    chiave,
    256,
  );
  return b64(bits);
}

export async function creaHash(password: string): Promise<HashPassword> {
  const sale = crypto.getRandomValues(new Uint8Array(16));
  return { sale: b64(sale), hash: await deriva(password, sale, ITERAZIONI), iterazioni: ITERAZIONI };
}

export async function verificaPassword(password: string, h: HashPassword): Promise<boolean> {
  const calcolato = await deriva(password, daB64(h.sale), h.iterazioni);
  // confronto a tempo costante
  if (calcolato.length !== h.hash.length) return false;
  let diff = 0;
  for (let i = 0; i < calcolato.length; i++) diff |= calcolato.charCodeAt(i) ^ h.hash.charCodeAt(i);
  return diff === 0;
}
