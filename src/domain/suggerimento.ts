// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggerimento automatico della categoria in base alla descrizione:
 * 1) movimenti passati con descrizione simile (stesso tipo), 2) parole chiave della categoria.
 */
import type { Categoria, Movimento, TipoMovimento } from './types';

const STOP = new Set([
  'di',
  'del',
  'della',
  'dei',
  'per',
  'il',
  'la',
  'le',
  'lo',
  'gli',
  'e',
  'a',
  'da',
  'in',
  'con',
  'su',
  'un',
  'una',
  'al',
  'alla',
  'n',
  'nr',
]);

export function normalizza(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const parole = (s: string) =>
  normalizza(s)
    .split(' ')
    .filter((p) => p.length > 1 && !STOP.has(p) && !/^\d+$/.test(p));

export function suggerisciCategoria(
  descrizione: string,
  tipo: Exclude<TipoMovimento, 'giroconto'>,
  categorie: readonly Pick<Categoria, 'id' | 'tipo' | 'paroleChiave' | 'attiva' | 'nome'>[],
  storico: readonly Pick<Movimento, 'descrizione' | 'tipo' | 'categoriaId'>[],
): number | null {
  const p = parole(descrizione);
  if (!p.length) return null;
  const valide = new Map(categorie.filter((c) => c.attiva && c.tipo === tipo).map((c) => [c.id, c]));
  const punteggi = new Map<number, number>();
  const aggiungi = (id: number, v: number) => punteggi.set(id, (punteggi.get(id) ?? 0) + v);
  const testo = normalizza(descrizione);

  // 1) storico: parole in comune con movimenti già categorizzati (i più recenti pesano di più)
  const n = storico.length;
  storico.forEach((m, i) => {
    if (m.tipo !== tipo || m.categoriaId == null || !valide.has(m.categoriaId)) return;
    const pm = new Set(parole(m.descrizione));
    let comuni = 0;
    for (const w of p) if (pm.has(w)) comuni++;
    if (comuni) aggiungi(m.categoriaId, (comuni / Math.max(p.length, pm.size)) * (2 + i / Math.max(n, 1)));
    if (normalizza(m.descrizione) === testo) aggiungi(m.categoriaId, 3);
  });

  // 2) parole chiave e nome della categoria
  const conSpazi = ` ${testo} `;
  for (const c of valide.values()) {
    const chiavi = c.paroleChiave.split(',').map(normalizza).filter(Boolean);
    for (const k of chiavi) {
      if (conSpazi.includes(` ${k} `) || (k.length >= 5 && testo.includes(k))) aggiungi(c.id, 1.5);
    }
    for (const w of parole(c.nome)) if (w.length >= 4 && p.includes(w)) aggiungi(c.id, 0.5);
  }

  let migliore: number | null = null;
  let max = 0;
  for (const [id, v] of punteggi) {
    if (v > max) {
      migliore = id;
      max = v;
    }
  }
  return max >= 0.5 ? migliore : null;
}
