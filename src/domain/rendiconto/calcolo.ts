// SPDX-License-Identifier: EUPL-1.2
/**
 * Calcolo dei valori del rendiconto per cassa (Mod. D) e della sua aggregazione (Mod. E).
 * Funzioni pure: ricevono movimenti, categorie e saldi e restituiscono numeri in centesimi.
 */
import {
  SEZIONI_GESTIONE,
  SEZIONE_INVESTIMENTI,
  VOCE_IMPOSTE_GESTIONE,
  VOCE_IMPOSTE_INVESTIMENTI,
  VOCI_D,
  VOCI_D_PER_CODICE,
  codiceVoce,
  type CodiceSezione,
} from '../config/modelloD';
import { RIGHE_GESTIONE_E, RIGA_INVESTIMENTI_E } from '../config/modelloE';
import type { Categoria, Conto, Figurativo, Movimento } from '../types';
import type { Centesimi } from '../money';

export type MovimentoPerCalcolo = Pick<Movimento, 'id' | 'tipo' | 'importo' | 'categoriaId'>;
export type CategoriaPerCalcolo = Pick<Categoria, 'id' | 'voceD'>;

export interface RisultatoAggregazione {
  /** Importo per codice voce del Mod. D. */
  perVoce: Record<string, Centesimi>;
  /** Id dei movimenti che compongono ciascuna voce (per l'anteprima cliccabile). */
  movimentiPerVoce: Record<string, number[]>;
  /** Movimenti di entrata/uscita senza categoria: bloccano la generazione. */
  nonCategorizzati: number[];
  /** Movimenti con categoria inesistente o mappata su una voce sconosciuta. */
  mappaturaNonValida: number[];
}

/**
 * Somma i movimenti per voce del Mod. D. I giroconti sono esclusi: spostano denaro tra conti
 * dell'ente e non sono né entrate né uscite. Un movimento di segno opposto al lato della voce
 * (es. un rimborso ricevuto registrato su una voce di uscita) la riduce.
 */
export function aggregaPerVoce(
  movimenti: readonly MovimentoPerCalcolo[],
  categorie: readonly CategoriaPerCalcolo[],
): RisultatoAggregazione {
  const perVoce: Record<string, Centesimi> = Object.fromEntries(VOCI_D.map((v) => [v.codice, 0]));
  const movimentiPerVoce: Record<string, number[]> = Object.fromEntries(VOCI_D.map((v) => [v.codice, []]));
  const nonCategorizzati: number[] = [];
  const mappaturaNonValida: number[] = [];
  const catById = new Map(categorie.map((c) => [c.id, c]));

  for (const m of movimenti) {
    if (m.tipo === 'giroconto') continue;
    if (m.categoriaId == null) {
      nonCategorizzati.push(m.id);
      continue;
    }
    const cat = catById.get(m.categoriaId);
    const voce = cat ? VOCI_D_PER_CODICE.get(cat.voceD) : undefined;
    if (!voce) {
      mappaturaNonValida.push(m.id);
      continue;
    }
    const concorde = (voce.lato === 'entrate') === (m.tipo === 'entrata');
    perVoce[voce.codice] += concorde ? m.importo : -m.importo;
    movimentiPerVoce[voce.codice].push(m.id);
  }
  return { perVoce, movimentiPerVoce, nonCategorizzati, mappaturaNonValida };
}

export interface TotaliSezione {
  uscite: Centesimi;
  entrate: Centesimi;
  avanzo: Centesimi;
}

export interface ColonnaRendiconto {
  perVoce: Record<string, Centesimi>;
  sezioni: Record<CodiceSezione, TotaliSezione>;
  totaleUsciteGestione: Centesimi;
  totaleEntrateGestione: Centesimi;
  avanzoPrimaImposte: Centesimi;
  imposte: Centesimi;
  avanzoPrimaInvestimenti: Centesimi;
  totaleInvestimenti: Centesimi;
  totaleDisinvestimenti: Centesimi;
  impostePatrimoniali: Centesimi;
  avanzoInvestimenti: Centesimi;
  avanzoComplessivo: Centesimi;
  cassa: Centesimi;
  depositi: Centesimi;
  cassaEBanca: Centesimi;
  figurativi: {
    CF1: Centesimi;
    CF2: Centesimi;
    PF1: Centesimi;
    PF2: Centesimi;
    costi: Centesimi;
    proventi: Centesimi;
  };
}

export interface SaldiFinali {
  cassa: Centesimi;
  depositi: Centesimi;
}

export function calcolaColonna(
  perVoce: Record<string, Centesimi>,
  saldi: SaldiFinali,
  figurativi: readonly Pick<Figurativo, 'voce' | 'importo'>[] = [],
): ColonnaRendiconto {
  const v = (codice: string) => perVoce[codice] ?? 0;
  const sezioni = {} as Record<CodiceSezione, TotaliSezione>;
  for (const s of [...SEZIONI_GESTIONE, SEZIONE_INVESTIMENTI]) {
    const uscite = s.uscite.reduce((t, _e, i) => t + v(codiceVoce('uscite', s.codice, i + 1)), 0);
    const entrate = s.entrate.reduce((t, _e, i) => t + v(codiceVoce('entrate', s.codice, i + 1)), 0);
    sezioni[s.codice] = { uscite, entrate, avanzo: entrate - uscite };
  }
  const gestione = SEZIONI_GESTIONE.map((s) => sezioni[s.codice]);
  const totaleUsciteGestione = gestione.reduce((t, s) => t + s.uscite, 0);
  const totaleEntrateGestione = gestione.reduce((t, s) => t + s.entrate, 0);
  const avanzoPrimaImposte = totaleEntrateGestione - totaleUsciteGestione;
  const imposte = v(VOCE_IMPOSTE_GESTIONE);
  const avanzoPrimaInvestimenti = avanzoPrimaImposte - imposte;
  const totaleInvestimenti = sezioni.INV.uscite;
  const totaleDisinvestimenti = sezioni.INV.entrate;
  const impostePatrimoniali = v(VOCE_IMPOSTE_INVESTIMENTI);
  const avanzoInvestimenti = totaleDisinvestimenti - totaleInvestimenti - impostePatrimoniali;
  const fig = (voce: string) => figurativi.filter((f) => f.voce === voce).reduce((t, f) => t + f.importo, 0);
  const CF1 = fig('CF1');
  const CF2 = fig('CF2');
  const PF1 = fig('PF1');
  const PF2 = fig('PF2');
  return {
    perVoce: { ...perVoce },
    sezioni,
    totaleUsciteGestione,
    totaleEntrateGestione,
    avanzoPrimaImposte,
    imposte,
    avanzoPrimaInvestimenti,
    totaleInvestimenti,
    totaleDisinvestimenti,
    impostePatrimoniali,
    avanzoInvestimenti,
    avanzoComplessivo: avanzoPrimaInvestimenti + avanzoInvestimenti,
    cassa: saldi.cassa,
    depositi: saldi.depositi,
    cassaEBanca: saldi.cassa + saldi.depositi,
    figurativi: { CF1, CF2, PF1, PF2, costi: CF1 + CF2, proventi: PF1 + PF2 },
  };
}

/** Valori del Mod. E: per ogni riga, il totale della sezione corrispondente del Mod. D. */
export interface ColonnaModelloE {
  righe: { sezioneD: CodiceSezione; uscite: Centesimi; entrate: Centesimi; avanzo: Centesimi }[];
  investimenti: { uscite: Centesimi; entrate: Centesimi };
  totaleUsciteGestione: Centesimi;
  totaleEntrateGestione: Centesimi;
  avanzoPrimaImposte: Centesimi;
  imposte: Centesimi;
  avanzoPrimaInvestimenti: Centesimi;
  impostePatrimoniali: Centesimi;
  avanzoInvestimenti: Centesimi;
  avanzoComplessivo: Centesimi;
  cassa: Centesimi;
  depositi: Centesimi;
  cassaEBanca: Centesimi;
  figurativi: ColonnaRendiconto['figurativi'];
}

/**
 * Aggregazione del Mod. D nel Mod. E. Le righe sono ricavate SOLO dalle voci del Mod. D,
 * sommando le voci della sezione indicata nella configurazione (config/modelloE.ts).
 */
export function aggregaModelloE(d: ColonnaRendiconto): ColonnaModelloE {
  const sommaSezione = (sezione: CodiceSezione, lato: 'uscite' | 'entrate') =>
    VOCI_D.filter((v) => v.sezione === sezione && v.lato === lato).reduce(
      (t, v) => t + (d.perVoce[v.codice] ?? 0),
      0,
    );
  const righe = RIGHE_GESTIONE_E.map((r) => {
    const uscite = sommaSezione(r.sezioneD, 'uscite');
    const entrate = sommaSezione(r.sezioneD, 'entrate');
    return { sezioneD: r.sezioneD, uscite, entrate, avanzo: entrate - uscite };
  });
  const totaleUsciteGestione = righe.reduce((t, r) => t + r.uscite, 0);
  const totaleEntrateGestione = righe.reduce((t, r) => t + r.entrate, 0);
  const avanzoPrimaImposte = totaleEntrateGestione - totaleUsciteGestione;
  const investimenti = {
    uscite: sommaSezione(RIGA_INVESTIMENTI_E.sezioneD, 'uscite'),
    entrate: sommaSezione(RIGA_INVESTIMENTI_E.sezioneD, 'entrate'),
  };
  const imposte = d.perVoce[VOCE_IMPOSTE_GESTIONE] ?? 0;
  const impostePatrimoniali = d.perVoce[VOCE_IMPOSTE_INVESTIMENTI] ?? 0;
  const avanzoPrimaInvestimenti = avanzoPrimaImposte - imposte;
  const avanzoInvestimenti = investimenti.entrate - investimenti.uscite - impostePatrimoniali;
  return {
    righe,
    investimenti,
    totaleUsciteGestione,
    totaleEntrateGestione,
    avanzoPrimaImposte,
    imposte,
    avanzoPrimaInvestimenti,
    impostePatrimoniali,
    avanzoInvestimenti,
    avanzoComplessivo: avanzoPrimaInvestimenti + avanzoInvestimenti,
    cassa: d.cassa,
    depositi: d.depositi,
    cassaEBanca: d.cassaEBanca,
    figurativi: d.figurativi,
  };
}

/** Classifica i conti nelle due righe "Cassa" e "Depositi bancari e postali". */
export function saldiPerTipo(
  conti: readonly Pick<Conto, 'id' | 'tipo'>[],
  saldoPerConto: Map<number, Centesimi>,
): SaldiFinali {
  let cassa = 0;
  let depositi = 0;
  for (const c of conti) {
    const s = saldoPerConto.get(c.id) ?? 0;
    if (c.tipo === 'cassa') cassa += s;
    else depositi += s;
  }
  return { cassa, depositi };
}
