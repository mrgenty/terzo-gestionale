// SPDX-License-Identifier: EUPL-1.2
/** Libro soci, quote e morosità. */
import type { DataISO } from './date';
import type { Centesimi } from './money';
import type { PagamentoQuota, Socio, StatoSocio } from './types';

export const ETICHETTE_STATO_SOCIO: Record<StatoSocio, string> = {
  in_attesa: 'In attesa di ammissione',
  attivo: 'Attivo',
  cessato: 'Cessato',
  respinto: 'Domanda respinta',
};

export const CAUSE_CESSAZIONE = [
  { valore: 'recesso', etichetta: 'Recesso (dimissioni)' },
  { valore: 'esclusione', etichetta: 'Esclusione' },
  { valore: 'decesso', etichetta: 'Decesso' },
  { valore: 'decadenza', etichetta: 'Decadenza (mancato pagamento quota)' },
] as const;

/** Stato del socio alla data indicata, ricavato dalle date (fonte di verità: le date). */
export function statoSocioAl(
  s: Pick<Socio, 'dataAmmissione' | 'dataCessazione' | 'stato'>,
  data: DataISO,
): StatoSocio {
  if (s.stato === 'respinto') return 'respinto';
  if (s.dataCessazione && s.dataCessazione <= data) return 'cessato';
  if (s.dataAmmissione && s.dataAmmissione <= data) return 'attivo';
  return 'in_attesa';
}

/** Soci tenuti al pagamento della quota per un esercizio: ammessi entro la fine e non cessati prima dell'inizio. */
export function sociTenutiAllaQuota<
  T extends Pick<Socio, 'id' | 'dataAmmissione' | 'dataCessazione' | 'stato'>,
>(soci: readonly T[], esercizio: { dataInizio: DataISO; dataFine: DataISO }): T[] {
  return soci.filter(
    (s) =>
      s.stato !== 'respinto' &&
      s.dataAmmissione != null &&
      s.dataAmmissione <= esercizio.dataFine &&
      (s.dataCessazione == null || s.dataCessazione >= esercizio.dataInizio),
  );
}

export interface SituazioneQuota {
  socioId: number;
  dovuto: Centesimi;
  pagato: Centesimi;
  residuo: Centesimi;
  stato: 'pagata' | 'parziale' | 'non_pagata';
  scaduta: boolean;
}

export function situazioneQuote(
  soci: readonly Pick<Socio, 'id' | 'dataAmmissione' | 'dataCessazione' | 'stato'>[],
  pagamenti: readonly Pick<PagamentoQuota, 'socioId' | 'esercizioId' | 'importo'>[],
  esercizio: { id: number; dataInizio: DataISO; dataFine: DataISO },
  quota: { importo: Centesimi; scadenza: DataISO } | null,
  oggi: DataISO,
): SituazioneQuota[] {
  const dovuto = quota?.importo ?? 0;
  const pagatoPer = new Map<number, number>();
  for (const p of pagamenti) {
    if (p.esercizioId === esercizio.id) pagatoPer.set(p.socioId, (pagatoPer.get(p.socioId) ?? 0) + p.importo);
  }
  return sociTenutiAllaQuota(soci, esercizio).map((s) => {
    const pagato = pagatoPer.get(s.id) ?? 0;
    const residuo = Math.max(0, dovuto - pagato);
    return {
      socioId: s.id,
      dovuto,
      pagato,
      residuo,
      stato: residuo === 0 ? 'pagata' : pagato > 0 ? 'parziale' : 'non_pagata',
      scaduta: quota != null && oggi > quota.scadenza,
    };
  });
}

/** Morosi: quota non (interamente) pagata e scadenza superata. */
export const morosi = (sit: readonly SituazioneQuota[]) => sit.filter((s) => s.residuo > 0 && s.scaduta);
