// SPDX-License-Identifier: EUPL-1.2
/** Validazioni di dati italiani: codice fiscale, partita IVA, IBAN, CAP, email. */

const DISPARI: Record<string, number> = {
  '0': 1,
  '1': 0,
  '2': 5,
  '3': 7,
  '4': 9,
  '5': 13,
  '6': 15,
  '7': 17,
  '8': 19,
  '9': 21,
  A: 1,
  B: 0,
  C: 5,
  D: 7,
  E: 9,
  F: 13,
  G: 15,
  H: 17,
  I: 19,
  J: 21,
  K: 2,
  L: 4,
  M: 18,
  N: 20,
  O: 11,
  P: 3,
  Q: 6,
  R: 8,
  S: 12,
  T: 14,
  U: 16,
  V: 10,
  W: 22,
  X: 25,
  Y: 24,
  Z: 23,
};

function valorePari(c: string): number {
  return /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
}

/** Codice fiscale di persona fisica (16 caratteri, con carattere di controllo; omocodie ammesse). */
export function codiceFiscalePersonaValido(cf: string): boolean {
  const s = cf.toUpperCase().trim();
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(s))
    return false;
  let somma = 0;
  for (let i = 0; i < 15; i++) somma += i % 2 === 0 ? DISPARI[s[i]] : valorePari(s[i]);
  return String.fromCharCode(65 + (somma % 26)) === s[15];
}

/** Partita IVA o codice fiscale numerico di ente (11 cifre, algoritmo di Luhn). */
export function partitaIvaValida(piva: string): boolean {
  const s = piva.trim();
  if (!/^\d{11}$/.test(s)) return false;
  let somma = 0;
  for (let i = 0; i < 11; i++) {
    let n = Number(s[i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    somma += n;
  }
  return somma % 10 === 0;
}

/** Codice fiscale di persona fisica o di ente. */
export const codiceFiscaleValido = (cf: string) => codiceFiscalePersonaValido(cf) || partitaIvaValida(cf);

export function ibanValido(iban: string): boolean {
  const s = iban.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith('IT') && s.length !== 27) return false;
  const riordinato = s.slice(4) + s.slice(0, 4);
  let resto = 0;
  for (const ch of riordinato) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of v) resto = (resto * 10 + Number(d)) % 97;
  }
  return resto === 1;
}

export const capValido = (cap: string) => /^\d{5}$/.test(cap.trim());
export const emailValida = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
export const provinciaValida = (p: string) => /^[A-Za-z]{2}$/.test(p.trim());
