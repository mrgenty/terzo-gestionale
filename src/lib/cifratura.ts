// SPDX-License-Identifier: EUPL-1.2
/**
 * Cifratura dei backup esportati (AES-256-GCM, chiave PBKDF2-SHA256 da password), con Web Crypto.
 * Formato del file: "TGENC1" (6 byte) | sale (16) | iv (12) | dati cifrati con tag GCM.
 */

const MAGIC = new TextEncoder().encode('TGENC1');
const ITERAZIONI = 310_000;

export const ESTENSIONE_CIFRATA = '.tgbak.enc';

export function eCifrato(bytes: Uint8Array): boolean {
  return bytes.length > MAGIC.length + 28 && MAGIC.every((b, i) => bytes[i] === b);
}

async function chiave(password: string, sale: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sale as BufferSource, iterations: ITERAZIONI },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function cifra(dati: Uint8Array, password: string): Promise<Uint8Array> {
  if (password.length < 8) throw new Error('La password deve avere almeno 8 caratteri.');
  const sale = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await chiave(password, sale);
  const cifrati = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, k, dati as BufferSource),
  );
  const out = new Uint8Array(MAGIC.length + 16 + 12 + cifrati.length);
  out.set(MAGIC, 0);
  out.set(sale, MAGIC.length);
  out.set(iv, MAGIC.length + 16);
  out.set(cifrati, MAGIC.length + 28);
  return out;
}

export async function decifra(file: Uint8Array, password: string): Promise<Uint8Array> {
  if (!eCifrato(file)) throw new Error('Il file non è un backup cifrato di Terzo Gestionale.');
  const sale = file.slice(MAGIC.length, MAGIC.length + 16);
  const iv = file.slice(MAGIC.length + 16, MAGIC.length + 28);
  const k = await chiave(password, sale);
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        k,
        file.slice(MAGIC.length + 28) as BufferSource,
      ),
    );
  } catch {
    throw new Error('Password errata oppure file danneggiato.');
  }
}
