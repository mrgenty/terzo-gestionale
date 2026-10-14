// SPDX-License-Identifier: EUPL-1.2
/**
 * Schema del Mod. E – Rendiconto per cassa in forma aggregata
 * (DM 18/2/2026, Allegato, G.U. n. 67 del 21/03/2026 pagg. 26-27). Diciture verificate sul PDF ufficiale.
 *
 * Il Mod. E è un'aggregazione del Mod. D (Circ. 6/2026): ogni riga corrisponde al "Totale" di una
 * sezione del Mod. D. La corrispondenza è dichiarata qui come dato, non nel codice di calcolo.
 */
import type { CodiceSezione } from './modelloD';

export interface RigaE {
  /** Sezione del Mod. D di cui la riga riporta il totale. */
  sezioneD: CodiceSezione;
  uscite: string;
  entrate: string;
  avanzo?: string;
}

export const RIGHE_GESTIONE_E: RigaE[] = [
  {
    sezioneD: 'A',
    uscite: 'A) Uscite da attività di interesse generale',
    entrate: 'A) Entrate da attività di interesse generale',
    avanzo: 'Avanzo/disavanzo attività di interesse generale',
  },
  {
    sezioneD: 'B',
    uscite: 'B) Uscite da attività diverse',
    entrate: 'B) Entrate da attività diverse',
    avanzo: 'Avanzo/disavanzo attività diverse',
  },
  {
    sezioneD: 'C',
    uscite: 'C) Uscite da attività di raccolta fondi',
    entrate: 'C) Entrate da attività di raccolta fondi',
    avanzo: 'Avanzo/disavanzo attività di raccolta fondi',
  },
  {
    sezioneD: 'D',
    uscite: 'D) Uscite da attività finanziarie e patrimoniali',
    entrate: 'D) Entrate da attività finanziarie e patrimoniali',
    avanzo: 'Avanzo/disavanzo attività finanziarie e patrimoniali',
  },
  { sezioneD: 'E', uscite: 'E) Uscite di supporto generale', entrate: 'E) Entrate di supporto generale' },
];

export const RIGA_INVESTIMENTI_E: RigaE = {
  sezioneD: 'INV',
  uscite: 'Uscite da investimenti in immobilizzazioni o da deflussi di capitale di terzi',
  entrate: 'Entrate da disinvestimenti in immobilizzazioni o da flussi di capitale di terzi',
};

export const ETICHETTE_E = {
  intestazione: 'MOD. E',
  allegato: 'ALLEGATO',
  titolo: 'RENDICONTO PER CASSA IN FORMA AGGREGATA',
  sottotitolo:
    'Il rendiconto per cassa in forma aggregata deve essere redatto in conformità al seguente schema',
  totaleUsciteGestione: 'Totale uscite della gestione',
  totaleEntrateGestione: 'Totale entrate della gestione',
  avanzoPrimaImposte: "Avanzo/disavanzo d'esercizio prima delle imposte",
  imposte: 'Imposte',
  avanzoPrimaInvestimenti:
    "Avanzo/disavanzo d'esercizio prima di investimenti e disinvestimenti patrimoniali e finanziamenti",
  avanzoInvestimenti:
    'Avanzo/disavanzo da entrate e uscite per investimenti e disinvestimenti patrimoniali e finanziamenti',
  avanzoComplessivo: 'Avanzo/disavanzo complessivo',
  cassaEBanca: 'Cassa e banca',
  cassa: 'Cassa',
  depositi: 'Depositi bancari e postali',
  figurativiTitolo: 'Costi e proventi figurativi',
  costiFigurativi: 'Costi figurativi',
  proventiFigurativi: 'Proventi figurativi',
  figurativiVoci: ['1) da attività di interesse generale', '2) da attività diverse'],
  notaFigurativi:
    'Costi e proventi figurativi: inserimento facoltativo. Quanto esposto nel presente prospetto non deve essere stato inserito nel rendiconto per cassa in forma aggregata.',
  annotazione13Titolo: "ANNOTAZIONE PREVISTA DALL'ARTICOLO 13, COMMA 6 DEL D.LGS. 117/2017 E S.M.I.",
  annotazione13Testo:
    "L'ente deve documentare il carattere secondario e strumentale delle attività di cui all'articolo 6 del d.lgs 117/2017 e s.m.i.",
  rendiconto48Titolo: "RENDICONTO PREVISTO DALL'ARTICOLO 48, COMMA 3 DEL D.LGS. 117/2017 E S.M.I.",
  rendiconto48Testo:
    "L'ente deve inserire un rendiconto specifico, dal quale devono risultare, anche a mezzo di una relazione illustrativa, in modo chiaro e trasparente, anche le entrate e le spese relative a ciascuna delle celebrazioni, ricorrenze o campagne di sensibilizzazione effettuate occasionalmente di cui all'articolo 79, comma 4, lettera a) del d.lgs. 117/2017 e s.m.i., ai sensi dell'art. 87, comma 6 dello stesso.",
  colonnaCorrente: 'Es.t',
  colonnaPrecedente: 'Es.t-1',
} as const;
