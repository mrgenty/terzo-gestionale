// SPDX-License-Identifier: EUPL-1.2
/**
 * Parametri normativi. Qui e solo qui stanno soglie, date e scelte interpretative,
 * perché la normativa del Terzo settore cambia spesso. Le fonti sono in
 * docs/normativa/ESTRATTO.md e le scelte interpretative in docs/DECISIONI.md.
 */

export type EsercizioRiferimentoSoglia = 'precedente' | 'corrente';

export interface ParametriNormativi {
  /** Soglia art. 13 c. 2 CTS (Mod. D), in centesimi. "non superiori a" → limite incluso. */
  sogliaModelloD: number;
  /** Soglia art. 13 c. 2-bis CTS (Mod. E), in centesimi. "non superiori a" → limite incluso. */
  sogliaModelloE: number;
  /** Data di pubblicazione in G.U. del DM 18/2/2026 (G.U. n. 67 del 21/03/2026). */
  decorrenzaModelloE: string;
  /**
   * Esercizio le cui entrate si usano per verificare le soglie.
   * DM 5/3/2020 All. 1 e Circ. 6/2024: "esercizio precedente". Per il Mod. E le fonti
   * non lo ripetono espressamente (vedi DECISIONI.md, D-03).
   */
  esercizioRiferimentoSoglia: EsercizioRiferimentoSoglia;
  /**
   * DM 5/3/2020 All. 1: per i bilanci di cassa si escludono le entrate da disinvestimenti
   * e da reperimento di fonti finanziarie (voci "Entrate da disinvestimenti..." 1-4).
   */
  escludiDisinvestimentiDaSoglia: boolean;
  /**
   * Enti CON personalità giuridica sotto 60.000 € in esercizi successivi alla decorrenza
   * del Mod. E: la Circ. 6/2026 consente il Mod. D solo per l'esercizio già chiuso al
   * 21/03/2026. Per prudenza (DECISIONI.md, D-04) di default NON lo consideriamo ammesso.
   */
  consentiModelloDPerPersonalitaGiuridicaSottoSogliaE: boolean;
}

export const NORMATIVA_PREDEFINITA: ParametriNormativi = {
  sogliaModelloD: 300_000_00,
  sogliaModelloE: 60_000_00,
  decorrenzaModelloE: '2026-03-21',
  esercizioRiferimentoSoglia: 'precedente',
  escludiDisinvestimentiDaSoglia: true,
  consentiModelloDPerPersonalitaGiuridicaSottoSogliaE: false,
};

/** Riferimenti mostrati nell'interfaccia accanto alle regole. */
export const FONTI = {
  cts13: 'Art. 13 D.Lgs. 117/2017 (Codice del Terzo settore), testo vigente dal 3/8/2024',
  dm2020: 'DM Lavoro 5 marzo 2020 (G.U. n. 102 del 18/04/2020), Allegato 1 – Modelli A, B, C, D',
  dm2026: 'DM Lavoro 18 febbraio 2026 (G.U. n. 67 del 21/03/2026) – Modello E',
  circ6_2026: 'Circolare Ministero del Lavoro n. 6 del 17 aprile 2026',
  circ6_2024: 'Circolare Ministero del Lavoro n. 6 del 9 agosto 2024',
  dataConsultazione: '2026-10-14',
} as const;

/** Scadenza ordinaria per il deposito del bilancio al RUNTS (art. 48 c. 3 CTS). */
export const DEPOSITO_RUNTS = { mese: 6, giorno: 30 } as const;
/** Approvazione del bilancio: entro 4 mesi dalla chiusura dell'esercizio (prassi statutaria, configurabile). */
export const MESI_APPROVAZIONE_BILANCIO = 4;
