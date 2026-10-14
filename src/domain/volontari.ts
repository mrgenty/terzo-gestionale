// SPDX-License-Identifier: EUPL-1.2
/** Registro dei volontari non occasionali (art. 17 CTS) e copertura assicurativa (art. 18 CTS). */
import type { DataISO } from './date';
import type { Volontario } from './types';

export const volontarioAttivo = (v: Pick<Volontario, 'dataInizio' | 'dataFine'>, data: DataISO) =>
  v.dataInizio <= data && (v.dataFine == null || v.dataFine >= data);

export type ProblemaAssicurazione = 'mancante' | 'scaduta' | 'in_scadenza';

export const ETICHETTE_PROBLEMA: Record<ProblemaAssicurazione, string> = {
  mancante: 'Nessuna assicurazione registrata',
  scaduta: 'Assicurazione scaduta',
  in_scadenza: 'Assicurazione in scadenza',
};

type VolontarioAss = Pick<
  Volontario,
  | 'id'
  | 'dataInizio'
  | 'dataFine'
  | 'assicurazionePolizza'
  | 'assicurazioneCompagnia'
  | 'assicurazioneScadenza'
>;

/** Volontari attivi senza copertura registrata, con polizza scaduta o in scadenza entro `limitePreavviso`. */
export function verificaAssicurazioni<T extends VolontarioAss>(
  volontari: readonly T[],
  oggi: DataISO,
  limitePreavviso: DataISO,
): { volontario: T; problema: ProblemaAssicurazione }[] {
  const out: { volontario: T; problema: ProblemaAssicurazione }[] = [];
  for (const v of volontari) {
    if (!volontarioAttivo(v, oggi)) continue;
    if (!v.assicurazionePolizza && !v.assicurazioneCompagnia)
      out.push({ volontario: v, problema: 'mancante' });
    else if (v.assicurazioneScadenza && v.assicurazioneScadenza < oggi)
      out.push({ volontario: v, problema: 'scaduta' });
    else if (v.assicurazioneScadenza && v.assicurazioneScadenza <= limitePreavviso)
      out.push({ volontario: v, problema: 'in_scadenza' });
  }
  return out;
}
