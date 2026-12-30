// SPDX-License-Identifier: EUPL-1.2
/** Eventi e manifestazioni: stato organizzativo, attività, risultato economico dalle attribuzioni. */
import type { DataISO } from './date';
import type { Centesimi } from './money';
import { effettoSullaVoce, latoMovimento } from './storni';

export type StatoEvento = 'idea' | 'in_preparazione' | 'confermato' | 'concluso' | 'annullato';

export const STATI_EVENTO: { valore: StatoEvento; etichetta: string }[] = [
  { valore: 'idea', etichetta: 'Idea' },
  { valore: 'in_preparazione', etichetta: 'In preparazione' },
  { valore: 'confermato', etichetta: 'Confermato' },
  { valore: 'concluso', etichetta: 'Concluso' },
  { valore: 'annullato', etichetta: 'Annullato' },
];

export interface Evento {
  id: number;
  nome: string;
  descrizione: string;
  dataInizio: DataISO;
  dataFine: DataISO | null;
  luogo: string;
  responsabile: string;
  stato: StatoEvento;
  note: string | null;
}

export interface AttivitaEvento {
  id: number;
  eventoId: number;
  titolo: string;
  responsabile: string;
  scadenza: DataISO | null;
  fatta: boolean;
}

export interface RisultatoEvento {
  entrate: Centesimi;
  uscite: Centesimi;
  risultato: Centesimi;
}

export function risultatoEvento(
  righe: readonly { tipo: 'entrata' | 'uscita' | 'giroconto'; importo: Centesimi; storno?: boolean }[],
): RisultatoEvento {
  let entrate = 0;
  let uscite = 0;
  for (const r of righe) {
    const lato = latoMovimento(r);
    if (lato === 'entrata') entrate += effettoSullaVoce(r);
    else if (lato === 'uscita') uscite += effettoSullaVoce(r);
  }
  return { entrate, uscite, risultato: entrate - uscite };
}

/** Avanzamento organizzativo: attività fatte e attività scadute non fatte. */
export function avanzamentoEvento(
  attivita: readonly Pick<AttivitaEvento, 'fatta' | 'scadenza'>[],
  oggi: DataISO,
) {
  const fatte = attivita.filter((a) => a.fatta).length;
  const scadute = attivita.filter((a) => !a.fatta && a.scadenza != null && a.scadenza < oggi).length;
  return {
    totali: attivita.length,
    fatte,
    scadute,
    percentuale: attivita.length ? Math.round((fatte / attivita.length) * 100) : 0,
  };
}
