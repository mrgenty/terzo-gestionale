// SPDX-License-Identifier: EUPL-1.2
/**
 * Raccolte fondi (art. 7 CTS; DM Lavoro 9/6/2022 "Linee guida sulla raccolta fondi", G.U. n. 170 del 22/07/2022).
 * Schema ufficiale del rendiconto della singola raccolta occasionale: Allegato 1 alle Linee guida
 * (art. 87 c. 6 e art. 79 c. 4 lett. a) CTS). Testi in docs/normativa/ESTRATTO-5x1000-raccolte.md.
 */

export const TITOLO_RENDICONTO_RACCOLTA =
  "RENDICONTO DELLA SINGOLA RACCOLTA PUBBLICA DI FONDI OCCASIONALE REDATTO AI SENSI DELL'ARTICOLO 87, COMMA 6 E DELL' ARTICOLO 79, COMMA 4, LETTERA A), DEL D.LGS. 3 AGOSTO 2017 N. 117";

export const SOTTOTITOLO_RENDICONTO_RACCOLTA = 'RENDICONTO DELLA SINGOLA RACCOLTA FONDI OCCASIONALE';

/** Voci della sezione a) Proventi / entrate (la seconda viene dai beni ricevuti, non dalla cassa). */
export const VOCI_PROVENTI_RACCOLTA = [
  { codice: 'liberalita', etichetta: 'liberalità monetarie' },
  { codice: 'nonMonetarie', etichetta: 'valore di mercato liberalità non monetarie' },
  { codice: 'altriProventi', etichetta: 'altri proventi' },
] as const;

/** Voci della sezione b) Oneri / uscite. */
export const VOCI_ONERI_RACCOLTA = [
  { codice: 'beni', etichetta: 'oneri per acquisto beni' },
  { codice: 'servizi', etichetta: 'oneri per acquisto servizi' },
  { codice: 'noleggi', etichetta: 'oneri per noleggi, affitti o utilizzo attrezzature' },
  { codice: 'promozionali', etichetta: 'oneri promozionali per la raccolta' },
  { codice: 'lavoro', etichetta: 'oneri per lavoro dipendente o autonomo' },
  { codice: 'rimborsi', etichetta: 'oneri per rimborsi a volontari' },
  { codice: 'altriOneri', etichetta: 'altri oneri' },
] as const;

export type VoceProventoRaccolta = (typeof VOCI_PROVENTI_RACCOLTA)[number]['codice'];
export type VoceOnereRaccolta = (typeof VOCI_ONERI_RACCOLTA)[number]['codice'];

export const ETICHETTE_RACCOLTA = {
  sezioneA: 'a) Proventi / entrate della raccolta fondi occasionale',
  totaleA: 'Totale a)',
  sezioneB: 'b) Oneri / uscite per la raccolta fondi occasionale',
  totaleB: 'Totale b)',
  risultato: 'Risultato della singola raccolta (a-b)',
  descrizione: 'Descrizione della celebrazione, ricorrenza o campagna di sensibilizzazione',
  denominazioneEvento: "Eventuale denominazione dell'evento",
  durata: 'Durata della raccolta fondi',
  titoloRelazione: 'RELAZIONE ILLUSTRATIVA DELLA SINGOLA INIZIATIVA DI RACCOLTA FONDI OCCASIONALE',
  notaAttivita: "*Utilizzare la nomenclatura contenuta nell'articolo 5 del CTS",
} as const;

/**
 * Voci del Mod. D coerenti con il tipo di raccolta: occasionale → C.2, abituale → C.1;
 * C.3 (altre entrate/uscite) è ammessa per entrambe.
 */
export const VOCI_D_PER_TIPO_RACCOLTA = {
  occasionale: ['EC2', 'UC2', 'EC3', 'UC3'],
  abituale: ['EC1', 'UC1', 'EC3', 'UC3'],
} as const;

/** Voce proposta in base al nome della categoria del movimento (modificabile dall'utente). */
export function voceRaccoltaPredefinita(tipo: 'entrata' | 'uscita', nomeCategoria: string | null): string {
  if (tipo === 'entrata') return 'liberalita';
  const n = (nomeCategoria ?? '').toLowerCase();
  if (/rimbors/.test(n)) return 'rimborsi';
  if (/noleg|affitt|attrezz/.test(n)) return 'noleggi';
  if (/promoz|pubblicit|stampa|volantin/.test(n)) return 'promozionali';
  if (/compens|personal|lavoro/.test(n)) return 'lavoro';
  if (/servizi|siae|consulen/.test(n)) return 'servizi';
  if (/acquist|materia|beni|cibo|spesa/.test(n)) return 'beni';
  return 'altriOneri';
}
