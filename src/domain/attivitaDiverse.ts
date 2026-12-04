// SPDX-License-Identifier: EUPL-1.2
/**
 * Carattere secondario delle attività diverse (art. 6 CTS, DM 19/5/2021 n. 107, art. 3).
 * Le attività diverse sono secondarie se, in ciascun esercizio, i loro ricavi non superano:
 *  a) il 30% delle entrate complessive dell'ente, oppure
 *  b) il 66% dei costi complessivi dell'ente (compresi i costi figurativi, come i volontari).
 * Basta uno dei due criteri. Calcolo indicativo sul rendiconto per cassa: le entrate complessive
 * sono quelle della gestione (sezioni A-E, senza disinvestimenti), i costi complessivi le uscite della
 * gestione più i costi figurativi. L'ente resta responsabile della documentazione (art. 13 c. 6).
 */
import type { Centesimi } from './money';
import type { ColonnaRendiconto } from './rendiconto/calcolo';

export const LIMITE_ENTRATE = 0.3;
export const LIMITE_COSTI = 0.66;

export interface EsitoAttivitaDiverse {
  ricavi: Centesimi;
  entrateComplessive: Centesimi;
  costiComplessivi: Centesimi;
  /** Quota dei ricavi delle attività diverse sulle entrate complessive (0-1), null se non calcolabile. */
  quotaEntrate: number | null;
  quotaCosti: number | null;
  rispettaEntrate: boolean;
  rispettaCosti: boolean;
  secondarie: boolean;
}

export function verificaAttivitaDiverse(c: ColonnaRendiconto): EsitoAttivitaDiverse | null {
  const ricavi = c.sezioni.B.entrate;
  if (!ricavi) return null;
  const entrateComplessive = c.totaleEntrateGestione;
  const costiComplessivi = c.totaleUsciteGestione + c.figurativi.costi;
  // confronto in interi: ricavi ≤ 30% di X ⇔ 100·ricavi ≤ 30·X
  const rispettaEntrate = entrateComplessive > 0 && ricavi * 100 <= entrateComplessive * 30;
  const rispettaCosti = costiComplessivi > 0 && ricavi * 100 <= costiComplessivi * 66;
  return {
    ricavi,
    entrateComplessive,
    costiComplessivi,
    quotaEntrate: entrateComplessive > 0 ? ricavi / entrateComplessive : null,
    quotaCosti: costiComplessivi > 0 ? ricavi / costiComplessivi : null,
    rispettaEntrate,
    rispettaCosti,
    secondarie: rispettaEntrate || rispettaCosti,
  };
}

const pct = (q: number | null) =>
  q == null ? '—' : `${(q * 100).toLocaleString('it-IT', { maximumFractionDigits: 1 })}%`;

/** Testo proposto per l'annotazione in calce al rendiconto (modificabile dall'utente). */
export function testoAnnotazioneAttivitaDiverse(
  e: EsitoAttivitaDiverse,
  euro: (c: Centesimi) => string,
): string {
  const criterio = e.rispettaEntrate
    ? `non superano il 30% delle entrate complessive (${pct(e.quotaEntrate)} di ${euro(e.entrateComplessive)})`
    : e.rispettaCosti
      ? `non superano il 66% dei costi complessivi, figurativi compresi (${pct(e.quotaCosti)} di ${euro(e.costiComplessivi)})`
      : `superano sia il 30% delle entrate complessive (${pct(e.quotaEntrate)}) sia il 66% dei costi complessivi (${pct(e.quotaCosti)})`;
  return `I ricavi delle attività diverse (${euro(e.ricavi)}) ${criterio}${
    e.secondarie
      ? ': le attività diverse hanno carattere secondario ai sensi dell’art. 3 del DM 107/2021.'
      : '.'
  } [Descrivi le attività diverse e la loro strumentalità rispetto alle attività di interesse generale.]`;
}

export const formatQuota = pct;
