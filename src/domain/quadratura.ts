// SPDX-License-Identifier: EUPL-1.2
/** Saldi per conto e controlli di quadratura: saldo iniziale + entrate − uscite = saldo finale. */
import type { Centesimi } from './money';
import type { Conto, Movimento } from './types';

export type MovimentoPerSaldo = Pick<Movimento, 'tipo' | 'importo' | 'contoId' | 'contoDestinazioneId'>;

export interface SaldoConto {
  contoId: number;
  nome: string;
  saldoIniziale: Centesimi;
  entrate: Centesimi;
  uscite: Centesimi;
  girocontiIn: Centesimi;
  girocontiOut: Centesimi;
  saldoFinale: Centesimi;
  /** Saldo risultante dall'estratto conto, se inserito dall'utente. */
  saldoDichiarato: Centesimi | null;
  /** saldoFinale − saldoDichiarato (0 se quadra o se non dichiarato). */
  differenza: Centesimi;
}

export function calcolaSaldi(
  conti: readonly Pick<Conto, 'id' | 'nome'>[],
  movimenti: readonly MovimentoPerSaldo[],
  saldiIniziali: Map<number, Centesimi>,
  saldiDichiarati: Map<number, Centesimi | null> = new Map(),
): SaldoConto[] {
  return conti.map((c) => {
    let entrate = 0;
    let uscite = 0;
    let girocontiIn = 0;
    let girocontiOut = 0;
    for (const m of movimenti) {
      if (m.tipo === 'giroconto') {
        if (m.contoId === c.id) girocontiOut += m.importo;
        if (m.contoDestinazioneId === c.id) girocontiIn += m.importo;
      } else if (m.contoId === c.id) {
        if (m.tipo === 'entrata') entrate += m.importo;
        else uscite += m.importo;
      }
    }
    const saldoIniziale = saldiIniziali.get(c.id) ?? 0;
    const saldoFinale = saldoIniziale + entrate - uscite + girocontiIn - girocontiOut;
    const saldoDichiarato = saldiDichiarati.get(c.id) ?? null;
    return {
      contoId: c.id,
      nome: c.nome,
      saldoIniziale,
      entrate,
      uscite,
      girocontiIn,
      girocontiOut,
      saldoFinale,
      saldoDichiarato,
      differenza: saldoDichiarato == null ? 0 : saldoFinale - saldoDichiarato,
    };
  });
}

export interface EsitoQuadratura {
  saldi: SaldoConto[];
  totaleIniziale: Centesimi;
  totaleFinale: Centesimi;
  /** I giroconti si compensano: la loro somma netta deve essere zero. */
  girocontiBilanciati: boolean;
  /** Conti per cui il saldo calcolato non coincide con quello dell'estratto conto. */
  contiNonQuadrati: SaldoConto[];
  /** Saldi negativi della cassa contanti (impossibili nella realtà: indicano un errore). */
  cassaNegativa: SaldoConto[];
  /** saldo iniziale totale + avanzo complessivo = saldo finale totale */
  coerenteConAvanzo: boolean;
  differenzaAvanzo: Centesimi;
}

export function verificaQuadratura(
  saldi: SaldoConto[],
  avanzoComplessivo: Centesimi,
  contiCassa: ReadonlySet<number> = new Set(),
): EsitoQuadratura {
  const totaleIniziale = saldi.reduce((t, s) => t + s.saldoIniziale, 0);
  const totaleFinale = saldi.reduce((t, s) => t + s.saldoFinale, 0);
  const netto = saldi.reduce((t, s) => t + s.girocontiIn - s.girocontiOut, 0);
  const differenzaAvanzo = totaleFinale - (totaleIniziale + avanzoComplessivo);
  return {
    saldi,
    totaleIniziale,
    totaleFinale,
    girocontiBilanciati: netto === 0,
    contiNonQuadrati: saldi.filter((s) => s.saldoDichiarato != null && s.differenza !== 0),
    cassaNegativa: saldi.filter((s) => contiCassa.has(s.contoId) && s.saldoFinale < 0),
    coerenteConAvanzo: differenzaAvanzo === 0,
    differenzaAvanzo,
  };
}
