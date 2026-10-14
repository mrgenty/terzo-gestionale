// SPDX-License-Identifier: EUPL-1.2
/**
 * Date come stringhe ISO "aaaa-mm-gg" (date di calendario, senza fuso orario).
 * Il confronto lessicografico tra stringhe ISO coincide con quello cronologico.
 */

export type DataISO = string;

const RE_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDataISO(s: unknown): s is DataISO {
  if (typeof s !== 'string') return false;
  const m = RE_ISO.exec(s);
  if (!m) return false;
  const [a, me, g] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (me < 1 || me > 12 || g < 1) return false;
  return g <= giorniNelMese(a, me);
}

export function giorniNelMese(anno: number, mese: number): number {
  return new Date(Date.UTC(anno, mese, 0)).getUTCDate();
}

export function oggiISO(now: Date = new Date()): DataISO {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** "2026-03-21" → "21/03/2026" */
export function formatData(iso: DataISO | null | undefined): string {
  if (!iso) return '';
  const m = RE_ISO.exec(iso.slice(0, 10));
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

const MESI = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];
export const MESI_BREVI = [
  'gen',
  'feb',
  'mar',
  'apr',
  'mag',
  'giu',
  'lug',
  'ago',
  'set',
  'ott',
  'nov',
  'dic',
];

/** "2026-03-21" → "21 marzo 2026" */
export function formatDataEstesa(iso: DataISO): string {
  const m = RE_ISO.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MESI[Number(m[2]) - 1]} ${m[1]}`;
}

/**
 * Interpreta date scritte da persone o presenti in fogli Excel/CSV:
 * "21/03/2026", "21-3-26", "21.03.2026", "2026-03-21", numero seriale Excel, oggetto Date.
 */
export function parseData(input: unknown): DataISO | null {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    // Le date di ExcelJS sono a mezzanotte UTC
    const y = input.getUTCFullYear();
    const iso = `${y}-${String(input.getUTCMonth() + 1).padStart(2, '0')}-${String(input.getUTCDate()).padStart(2, '0')}`;
    return isDataISO(iso) ? iso : null;
  }
  if (typeof input === 'number') {
    // seriale Excel (giorni dal 30/12/1899)
    if (input < 1 || input > 100000) return null;
    const ms = Date.UTC(1899, 11, 30) + Math.round(input) * 86400000;
    return parseData(new Date(ms));
  }
  const s = String(input).trim();
  if (isDataISO(s.slice(0, 10)) && (s.length === 10 || s[10] === 'T' || s[10] === ' ')) return s.slice(0, 10);
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  let anno = Number(m[3]);
  if (m[3].length === 2) anno += anno < 70 ? 2000 : 1900;
  const iso = `${anno}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return isDataISO(iso) ? iso : null;
}

export function aggiungiGiorni(iso: DataISO, giorni: number): DataISO {
  const [a, m, g] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, g + giorni));
  return d.toISOString().slice(0, 10);
}

/** Aggiunge mesi mantenendo il giorno, troncandolo a fine mese se serve (31/01 + 1 mese = 28/02). */
export function aggiungiMesi(iso: DataISO, mesi: number): DataISO {
  const [a, m, g] = iso.split('-').map(Number);
  const totale = a * 12 + (m - 1) + mesi;
  const na = Math.floor(totale / 12);
  const nm = (totale % 12) + 1;
  const ng = Math.min(g, giorniNelMese(na, nm));
  return `${na}-${String(nm).padStart(2, '0')}-${String(ng).padStart(2, '0')}`;
}

export function differenzaGiorni(da: DataISO, a: DataISO): number {
  const [y1, m1, d1] = da.split('-').map(Number);
  const [y2, m2, d2] = a.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export const compresaTra = (d: DataISO, inizio: DataISO, fine: DataISO) => d >= inizio && d <= fine;

export const anno = (iso: DataISO) => Number(iso.slice(0, 4));
export const mese = (iso: DataISO) => Number(iso.slice(5, 7));
