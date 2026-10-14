// SPDX-License-Identifier: EUPL-1.2
/** Esercizi sociali: date, nomi, chiusura con riporto dei saldi, blocco delle modifiche. */
import { aggiungiGiorni, aggiungiMesi, type DataISO } from './date';
import type { Centesimi } from './money';
import type { Esercizio } from './types';

/** Date di un esercizio che inizia nel giorno "mm-gg" dell'anno indicato. */
export function dateEsercizio(
  inizioMmGg: string,
  annoInizio: number,
): { dataInizio: DataISO; dataFine: DataISO } {
  if (!/^\d{2}-\d{2}$/.test(inizioMmGg)) throw new Error('Inizio esercizio non valido (atteso mm-gg)');
  const dataInizio = `${annoInizio}-${inizioMmGg}`;
  const dataFine = aggiungiGiorni(aggiungiMesi(dataInizio, 12), -1);
  return { dataInizio, dataFine };
}

/** "2026" per esercizio solare, "2025/2026" per esercizio a cavallo d'anno. */
export function nomeEsercizio(dataInizio: DataISO, dataFine: DataISO): string {
  const a1 = dataInizio.slice(0, 4);
  const a2 = dataFine.slice(0, 4);
  return a1 === a2 ? a1 : `${a1}/${a2}`;
}

/** Esercizio che contiene la data indicata (anno di inizio calcolato dal giorno "mm-gg"). */
export function esercizioPerData(inizioMmGg: string, data: DataISO) {
  const anno = Number(data.slice(0, 4));
  const inizioStessoAnno = `${anno}-${inizioMmGg}`;
  const annoInizio = data >= inizioStessoAnno ? anno : anno - 1;
  const d = dateEsercizio(inizioMmGg, annoInizio);
  return { ...d, nome: nomeEsercizio(d.dataInizio, d.dataFine) };
}

export function trovaEsercizio<T extends Pick<Esercizio, 'dataInizio' | 'dataFine'>>(
  esercizi: readonly T[],
  data: DataISO,
): T | undefined {
  return esercizi.find((e) => data >= e.dataInizio && data <= e.dataFine);
}

export function precedente<T extends Pick<Esercizio, 'dataInizio' | 'dataFine'>>(
  esercizi: readonly T[],
  es: T,
): T | undefined {
  const giornoPrima = aggiungiGiorni(es.dataInizio, -1);
  return trovaEsercizio(esercizi, giornoPrima);
}

export class EsercizioChiusoError extends Error {
  constructor(nome: string) {
    super(`L'esercizio ${nome} è chiuso: per modificarlo devi prima riaprirlo.`);
    this.name = 'EsercizioChiusoError';
  }
}

/** Lancia un errore se si tenta di modificare dati di un esercizio chiuso. */
export function assicuraModificabile(es: Pick<Esercizio, 'stato' | 'nome'> | undefined) {
  if (es && es.stato === 'chiuso') throw new EsercizioChiusoError(es.nome);
}

export interface PianoChiusura {
  esercizioDaChiudere: Pick<Esercizio, 'id' | 'nome' | 'dataInizio' | 'dataFine'>;
  nuovoEsercizio: { nome: string; dataInizio: DataISO; dataFine: DataISO };
  /** Saldi iniziali del nuovo esercizio = saldi finali di quello chiuso. */
  saldiRiportati: { contoId: number; importo: Centesimi }[];
  problemi: string[];
}

/**
 * Prepara la chiusura: verifica i requisiti e calcola i saldi da riportare.
 * I problemi bloccanti (movimenti senza categoria) impediscono la chiusura.
 */
export function pianificaChiusura(
  es: Pick<Esercizio, 'id' | 'nome' | 'dataInizio' | 'dataFine' | 'stato'>,
  saldiFinali: { contoId: number; saldoFinale: Centesimi }[],
  nonCategorizzati: number,
  oggi: DataISO,
): PianoChiusura {
  const problemi: string[] = [];
  if (es.stato === 'chiuso') problemi.push('Questo esercizio è già chiuso.');
  if (nonCategorizzati > 0) problemi.push(`Ci sono ${nonCategorizzati} movimenti senza categoria.`);
  if (oggi <= es.dataFine)
    problemi.push(
      `L'esercizio non è ancora terminato (fine: ${es.dataFine.split('-').reverse().join('/')}).`,
    );
  const dataInizio = aggiungiGiorni(es.dataFine, 1);
  const dataFine = aggiungiGiorni(aggiungiMesi(dataInizio, 12), -1);
  return {
    esercizioDaChiudere: es,
    nuovoEsercizio: { nome: nomeEsercizio(dataInizio, dataFine), dataInizio, dataFine },
    saldiRiportati: saldiFinali.map((s) => ({ contoId: s.contoId, importo: s.saldoFinale })),
    problemi,
  };
}

/** I problemi "esercizio non terminato" non bloccano (chiusura anticipata confermata), gli altri sì. */
export const problemiBloccanti = (p: PianoChiusura) =>
  p.problemi.filter((x) => !x.startsWith("L'esercizio non è ancora terminato"));
