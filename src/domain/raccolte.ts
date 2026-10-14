// SPDX-License-Identifier: EUPL-1.2
/**
 * Rendiconto della singola raccolta fondi occasionale (Allegato 1 al DM 9/6/2022) e controlli di
 * coerenza con la prima nota. I numeri vengono dai movimenti attribuiti alla raccolta, mai reinseriti.
 */
import { VOCI_ONERI_RACCOLTA, VOCI_PROVENTI_RACCOLTA } from './config/raccolteFondi';
import type { DataISO } from './date';
import type { Centesimi } from './money';
import type { TipoConto } from './types';

export type TipoRaccolta = 'occasionale' | 'abituale';

export interface RelazioneRaccolta {
  /** Elargizioni in danaro ricevute con altre modalità (descrizione). */
  altreModalita?: string;
  dettaglioCosti?: string;
  /** Attività di interesse generale (art. 5 CTS) e finalità a cui sono destinati i fondi netti. */
  impiego?: string;
  /** Solo se gli oneri superano i proventi. */
  motivazioniDisavanzo?: string;
  /** Integrazioni libere. */
  note?: string;
}

export interface RaccoltaFondi {
  id: number;
  nome: string;
  tipo: TipoRaccolta;
  dataInizio: DataISO;
  dataFine: DataISO | null;
  /** Celebrazione, ricorrenza o campagna di sensibilizzazione. */
  occasione: string;
  finalita: string;
  responsabili: string;
  eventoId: number | null;
  relazione: RelazioneRaccolta;
  stato: 'aperta' | 'conclusa';
}

export interface RigaRaccolta {
  tipo: 'entrata' | 'uscita';
  importo: Centesimi;
  voce: string | null;
  tipoConto: TipoConto;
}

export interface RendicontoRaccolta {
  proventi: Record<string, Centesimi>;
  oneri: Record<string, Centesimi>;
  totaleA: Centesimi;
  totaleB: Centesimi;
  risultato: Centesimi;
  /** Totale delle entrate in danaro, e loro ripartizione per modalità (per la relazione). */
  danaro: Centesimi;
  contanti: Centesimi;
  bancario: Centesimi;
  beniValore: Centesimi;
}

export function rendicontoRaccolta(
  righe: readonly RigaRaccolta[],
  beni: readonly { valore: Centesimi }[],
): RendicontoRaccolta {
  const proventi = Object.fromEntries(VOCI_PROVENTI_RACCOLTA.map((v) => [v.codice, 0])) as Record<
    string,
    Centesimi
  >;
  const oneri = Object.fromEntries(VOCI_ONERI_RACCOLTA.map((v) => [v.codice, 0])) as Record<
    string,
    Centesimi
  >;
  let contanti = 0;
  let bancario = 0;
  for (const r of righe) {
    if (r.tipo === 'entrata') {
      const v = r.voce && r.voce in proventi && r.voce !== 'nonMonetarie' ? r.voce : 'altriProventi';
      proventi[v] += r.importo;
      if (r.tipoConto === 'cassa') contanti += r.importo;
      else bancario += r.importo;
    } else {
      const v = r.voce && r.voce in oneri ? r.voce : 'altriOneri';
      oneri[v] += r.importo;
    }
  }
  const beniValore = beni.reduce((t, b) => t + b.valore, 0);
  proventi.nonMonetarie = beniValore;
  const totaleA = Object.values(proventi).reduce((t, x) => t + x, 0);
  const totaleB = Object.values(oneri).reduce((t, x) => t + x, 0);
  return {
    proventi,
    oneri,
    totaleA,
    totaleB,
    risultato: totaleA - totaleB,
    danaro: proventi.liberalita + proventi.altriProventi,
    contanti,
    bancario,
    beniValore,
  };
}

export interface ControlloRaccolte {
  gravita: 'bloccante' | 'avviso';
  messaggio: string;
  raccoltaId?: number;
}

/**
 * Controlli per un esercizio:
 * - movimenti di raccolta occasionale (C.2) non attribuiti a nessuna raccolta: manca il rendiconto specifico;
 * - raccolte occasionali senza movimenti, o con relazione incompleta, o in disavanzo senza motivazioni.
 */
export function controlliRaccolte(args: {
  raccolte: readonly (RaccoltaFondi & { rendiconto: RendicontoRaccolta; movimenti: number })[];
  /** Movimenti dell'esercizio nelle voci C.2 con la parte non attribuita a raccolte. */
  occasionaliNonAttribuiti: readonly { id: number; descrizione: string; residuo: Centesimi }[];
}): ControlloRaccolte[] {
  const out: ControlloRaccolte[] = [];
  const n = args.occasionaliNonAttribuiti.length;
  if (n) {
    const totale = args.occasionaliNonAttribuiti.reduce((t, m) => t + m.residuo, 0);
    out.push({
      gravita: 'avviso',
      messaggio: `${n} movimenti di raccolta fondi occasionale (voce C.2) per ${(totale / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })} non sono attribuiti a nessuna raccolta: per ciascuna raccolta occasionale serve il rendiconto specifico (art. 87 c. 6 CTS).`,
    });
  }
  for (const r of args.raccolte) {
    if (r.tipo !== 'occasionale') continue;
    if (r.movimenti === 0 && r.rendiconto.beniValore === 0) {
      out.push({
        gravita: 'avviso',
        raccoltaId: r.id,
        messaggio: `«${r.nome}»: nessun movimento attribuito alla raccolta.`,
      });
    }
    if (!r.occasione.trim()) {
      out.push({
        gravita: 'avviso',
        raccoltaId: r.id,
        messaggio: `«${r.nome}»: manca la descrizione della celebrazione, ricorrenza o campagna di sensibilizzazione.`,
      });
    }
    if (!r.relazione.impiego?.trim()) {
      out.push({
        gravita: 'avviso',
        raccoltaId: r.id,
        messaggio: `«${r.nome}»: nella relazione illustrativa manca l'impiego dei fondi raccolti.`,
      });
    }
    if (r.rendiconto.risultato < 0 && !r.relazione.motivazioniDisavanzo?.trim()) {
      out.push({
        gravita: 'avviso',
        raccoltaId: r.id,
        messaggio: `«${r.nome}»: gli oneri superano i proventi, la relazione deve spiegarne le motivazioni.`,
      });
    }
  }
  return out;
}
