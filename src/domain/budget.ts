// SPDX-License-Identifier: EUPL-1.2
/**
 * Budget e controllo di gestione: preventivo per categoria confrontato con il consuntivo, che è
 * sempre calcolato dai movimenti di prima nota (annuale) o dalle attribuzioni all'evento.
 */
import type { Centesimi } from './money';
import type { TipoCategoria } from './types';

export interface RigaPreventivo {
  categoriaId: number;
  importo: Centesimi;
}

export interface RigaConsuntivo {
  categoriaId: number;
  importo: Centesimi;
}

export interface RigaConfronto {
  categoriaId: number;
  nome: string;
  tipo: TipoCategoria;
  voceD: string;
  preventivo: Centesimi;
  consuntivo: Centesimi;
  /** consuntivo − preventivo */
  scostamento: Centesimi;
  /** consuntivo / preventivo in percentuale (null se manca il preventivo). */
  realizzazione: number | null;
  /** Uscita oltre il preventivo, oppure entrata sotto il preventivo. */
  critica: boolean;
}

export interface ConfrontoBudget {
  righe: RigaConfronto[];
  entrate: { preventivo: Centesimi; consuntivo: Centesimi };
  uscite: { preventivo: Centesimi; consuntivo: Centesimi };
  risultato: { preventivo: Centesimi; consuntivo: Centesimi };
}

/** Soglia oltre la quale uno scostamento è segnalato (10%). */
export const SOGLIA_SCOSTAMENTO = 0.1;

export function confrontaBudget(
  categorie: readonly { id: number; nome: string; tipo: TipoCategoria; voceD: string }[],
  preventivo: readonly RigaPreventivo[],
  consuntivo: readonly RigaConsuntivo[],
  /** Categorie da mostrare anche se ancora senza importi (appena aggiunte al preventivo). */
  sempre: readonly number[] = [],
): ConfrontoBudget {
  const prev = new Map<number, Centesimi>();
  for (const p of preventivo) prev.set(p.categoriaId, (prev.get(p.categoriaId) ?? 0) + p.importo);
  const cons = new Map<number, Centesimi>();
  for (const c of consuntivo) cons.set(c.categoriaId, (cons.get(c.categoriaId) ?? 0) + c.importo);
  const righe: RigaConfronto[] = [];
  for (const c of categorie) {
    const p = prev.get(c.id) ?? 0;
    const k = cons.get(c.id) ?? 0;
    if (!p && !k && !sempre.includes(c.id)) continue;
    const realizzazione = p ? Math.round((k / p) * 1000) / 10 : null;
    const critica =
      p > 0 && (c.tipo === 'uscita' ? k > p * (1 + SOGLIA_SCOSTAMENTO) : k < p * (1 - SOGLIA_SCOSTAMENTO));
    righe.push({
      categoriaId: c.id,
      nome: c.nome,
      tipo: c.tipo,
      voceD: c.voceD,
      preventivo: p,
      consuntivo: k,
      scostamento: k - p,
      realizzazione,
      critica,
    });
  }
  const somma = (tipo: TipoCategoria, campo: 'preventivo' | 'consuntivo') =>
    righe.filter((r) => r.tipo === tipo).reduce((t, r) => t + r[campo], 0);
  const entrate = { preventivo: somma('entrata', 'preventivo'), consuntivo: somma('entrata', 'consuntivo') };
  const uscite = { preventivo: somma('uscita', 'preventivo'), consuntivo: somma('uscita', 'consuntivo') };
  return {
    righe,
    entrate,
    uscite,
    risultato: {
      preventivo: entrate.preventivo - uscite.preventivo,
      consuntivo: entrate.consuntivo - uscite.consuntivo,
    },
  };
}

export interface Indicatori {
  /** Quote e raccolte fondi sul totale delle entrate della gestione (capacità di autofinanziamento). */
  autofinanziamento: number | null;
  /** Contributi pubblici (A.8, A.9, B.4, B.5) sul totale delle entrate: dipendenza dal pubblico. */
  dipendenzaPubblica: number | null;
  /** Uscite di supporto generale (sezione E) sul totale delle uscite della gestione. */
  incidenzaSupportoGenerale: number | null;
  /** Uscite per le attività di interesse generale (sezione A) sul totale delle uscite. */
  quotaAttivitaIstituzionali: number | null;
  /** Efficienza delle raccolte fondi: oneri C su proventi C. */
  costoRaccolta: number | null;
}

const perc = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);

/** Indicatori calcolati dalle voci del rendiconto (Mod. D) dell'esercizio. */
export function indicatori(perVoce: Record<string, Centesimi>): Indicatori {
  const v = (c: string) => perVoce[c] ?? 0;
  const somma = (prefisso: string) =>
    Object.entries(perVoce)
      .filter(([k]) => k.startsWith(prefisso))
      .reduce((t, [, x]) => t + x, 0);
  const entrate = ['EA', 'EB', 'EC', 'ED', 'EE'].reduce((t, p) => t + somma(p), 0);
  const uscite = ['UA', 'UB', 'UC', 'UD', 'UE'].reduce((t, p) => t + somma(p), 0);
  return {
    autofinanziamento: perc(v('EA1') + somma('EC'), entrate),
    dipendenzaPubblica: perc(v('EA8') + v('EA9') + v('EB4') + v('EB5'), entrate),
    incidenzaSupportoGenerale: perc(somma('UE'), uscite),
    quotaAttivitaIstituzionali: perc(somma('UA'), uscite),
    costoRaccolta: perc(somma('UC'), somma('EC')),
  };
}
