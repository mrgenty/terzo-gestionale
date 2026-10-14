// SPDX-License-Identifier: EUPL-1.2
/** Numerazioni progressive: tessere soci, ricevute (per anno), verbali (per organo). */

/** Prossimo numero libero: massimo esistente + 1 (i numeri non si riusano mai, anche se cancellati). */
export function prossimoNumero(esistenti: Iterable<number | null | undefined>, partenza = 1): number {
  let max = partenza - 1;
  for (const n of esistenti) if (n != null && n > max) max = n;
  return max + 1;
}

/** Verifica che una sequenza sia continua e senza duplicati; restituisce i buchi e i doppioni. */
export function verificaSequenza(numeri: readonly number[]): { mancanti: number[]; duplicati: number[] } {
  const visti = new Set<number>();
  const duplicati = new Set<number>();
  for (const n of numeri) {
    if (visti.has(n)) duplicati.add(n);
    visti.add(n);
  }
  const ord = [...visti].sort((a, b) => a - b);
  const mancanti: number[] = [];
  if (ord.length) for (let i = ord[0]; i <= ord[ord.length - 1]; i++) if (!visti.has(i)) mancanti.push(i);
  return { mancanti, duplicati: [...duplicati].sort((a, b) => a - b) };
}

/** "12/2026" */
export const formatNumeroRicevuta = (numero: number, anno: number) => `${numero}/${anno}`;
