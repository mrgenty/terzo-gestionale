// SPDX-License-Identifier: EUPL-1.2
/** Importi sempre in centesimi interi. Mai float per i calcoli. */

export type Centesimi = number;

const fmtEuro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const fmtNumero = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function assertIntero(c: number) {
  if (!Number.isSafeInteger(c)) throw new Error(`Importo non intero in centesimi: ${c}`);
}

/** 123456 → "1.234,56 €" */
export function formatEuro(c: Centesimi): string {
  assertIntero(c);
  // Intl usa il raggruppamento solo da 5 cifre in it-IT ("1234,56 €"): lo forziamo a mano.
  return fmtEuro.format(c / 100).replace(/^(-?)(\d{4})(,)/, (_m, s, d, v) => `${s}${d[0]}.${d.slice(1)}${v}`);
}

/** 123456 → "1.234,56" (senza simbolo, per tabelle e rendiconti) */
export function formatImporto(c: Centesimi): string {
  assertIntero(c);
  return fmtNumero
    .format(c / 100)
    .replace(/^(-?)(\d{4})(,)/, (_m, s, d, v) => `${s}${d[0]}.${d.slice(1)}${v}`);
}

/**
 * Converte un testo scritto da una persona in centesimi.
 * Accetta "1.234,56", "1234,5", "1234.56", "€ 12", "12,00 €", "-5". Restituisce null se non valido.
 */
export function parseEuro(input: string | number | null | undefined): Centesimi | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  let s = input
    .trim()
    .replace(/€|eur|euro/gi, '')
    .replace(/\s/g, '');
  if (!s) return null;
  let segno = 1;
  if (s.startsWith('-')) {
    segno = -1;
    s = s.slice(1);
  } else if (s.startsWith('(') && s.endsWith(')')) {
    segno = -1;
    s = s.slice(1, -1);
  }
  const ultimaVirgola = s.lastIndexOf(',');
  const ultimoPunto = s.lastIndexOf('.');
  let intera: string;
  let decimali = '';
  if (ultimaVirgola >= 0 && ultimaVirgola > ultimoPunto) {
    // formato italiano: punto = migliaia, virgola = decimali
    intera = s.slice(0, ultimaVirgola).replace(/\./g, '');
    decimali = s.slice(ultimaVirgola + 1);
  } else if (ultimoPunto >= 0) {
    const dopo = s.slice(ultimoPunto + 1);
    const puntiMultipli = s.indexOf('.') !== ultimoPunto;
    // "1.234" o "1.234.567": in italiano il punto separa le migliaia
    if (ultimaVirgola < 0 && (puntiMultipli || dopo.length === 3)) {
      intera = s.replace(/\./g, '');
    } else {
      // formato inglese "1,234.56" o "12.5"
      intera = s.slice(0, ultimoPunto).replace(/,/g, '');
      decimali = dopo;
    }
  } else {
    intera = s;
  }
  if (!/^\d*$/.test(intera) || !/^\d*$/.test(decimali) || (intera === '' && decimali === '')) return null;
  if (decimali.length > 2) {
    // arrotondamento commerciale sul terzo decimale
    const terzo = Number(decimali[2]);
    decimali = decimali.slice(0, 2);
    const base = Number(intera || '0') * 100 + Number(decimali.padEnd(2, '0'));
    return segno * (base + (terzo >= 5 ? 1 : 0));
  }
  const c = Number(intera || '0') * 100 + Number(decimali.padEnd(2, '0'));
  if (!Number.isSafeInteger(c)) return null;
  return segno * c;
}

export const somma = (valori: Iterable<Centesimi>): Centesimi => {
  let t = 0;
  for (const v of valori) t += v;
  return t;
};

/** Importo in lettere (per le ricevute): 1234,50 → "milleduecentotrentaquattro/50" */
export function importoInLettere(c: Centesimi): string {
  assertIntero(c);
  const euro = Math.floor(Math.abs(c) / 100);
  const cent = Math.abs(c) % 100;
  return `${numeroInLettere(euro)}/${String(cent).padStart(2, '0')}`;
}

const UNITA = [
  'zero',
  'uno',
  'due',
  'tre',
  'quattro',
  'cinque',
  'sei',
  'sette',
  'otto',
  'nove',
  'dieci',
  'undici',
  'dodici',
  'tredici',
  'quattordici',
  'quindici',
  'sedici',
  'diciassette',
  'diciotto',
  'diciannove',
];
const DECINE = [
  '',
  '',
  'venti',
  'trenta',
  'quaranta',
  'cinquanta',
  'sessanta',
  'settanta',
  'ottanta',
  'novanta',
];

function sotto1000(n: number): string {
  if (n < 20) return UNITA[n];
  if (n < 100) {
    const d = Math.floor(n / 10);
    const u = n % 10;
    let base = DECINE[d];
    if (u === 1 || u === 8) base = base.slice(0, -1);
    return u === 0 ? base : base + UNITA[u];
  }
  const c = Math.floor(n / 100);
  const r = n % 100;
  const cento = c === 1 ? 'cento' : UNITA[c] + 'cento';
  if (r === 0) return cento;
  // "centottanta": si elide la o davanti a "ottanta"
  const resto = sotto1000(r);
  return (Math.floor(r / 10) === 8 ? cento.slice(0, -1) : cento) + resto;
}

export function numeroInLettere(n: number): string {
  if (n === 0) return 'zero';
  const parti: string[] = [];
  const miliardi = Math.floor(n / 1_000_000_000);
  const milioni = Math.floor((n % 1_000_000_000) / 1_000_000);
  const migliaia = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  if (miliardi) parti.push(miliardi === 1 ? 'unmiliardo' : sotto1000(miliardi) + 'miliardi');
  if (milioni) parti.push(milioni === 1 ? 'unmilione' : sotto1000(milioni) + 'milioni');
  if (migliaia) parti.push(migliaia === 1 ? 'mille' : sotto1000(migliaia) + 'mila');
  if (resto) parti.push(sotto1000(resto));
  return parti.join('');
}
