// SPDX-License-Identifier: EUPL-1.2
/** Turni dei volontari: disponibilità, assegnazioni, presenze e ore svolte. */
import type { DataISO } from './date';

export type StatoPartecipazione = 'disponibile' | 'assegnato' | 'presente' | 'assente';

export const ETICHETTE_PARTECIPAZIONE: Record<StatoPartecipazione, string> = {
  disponibile: 'Disponibile',
  assegnato: 'Assegnato',
  presente: 'Presente',
  assente: 'Assente',
};

export interface Turno {
  id: number;
  titolo: string;
  data: DataISO;
  oraInizio: string;
  oraFine: string;
  luogo: string;
  attivita: string;
  eventoId: number | null;
  postiRichiesti: number;
  note: string | null;
}

export interface Partecipazione {
  turnoId: number;
  volontarioId: number;
  stato: StatoPartecipazione;
  /** Minuti effettivamente svolti (se diversi dalla durata del turno). */
  minuti: number | null;
  note: string | null;
}

const RE_ORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const oraValida = (s: string) => RE_ORA.test(s);
const minutiDa = (ora: string) => Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3, 5));

export function durataMinuti(t: Pick<Turno, 'oraInizio' | 'oraFine'>): number {
  return Math.max(0, minutiDa(t.oraFine) - minutiDa(t.oraInizio));
}

/** Minuti riconosciuti: solo per le presenze; se non indicati, la durata del turno. */
export function minutiSvolti(
  t: Pick<Turno, 'oraInizio' | 'oraFine'>,
  p: Pick<Partecipazione, 'stato' | 'minuti'>,
): number {
  if (p.stato !== 'presente') return 0;
  return p.minuti ?? durataMinuti(t);
}

export const formatOre = (minuti: number) => {
  const h = Math.floor(minuti / 60);
  const m = minuti % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')} min` : `${h} h`;
};

/** Copertura del turno: posti occupati (assegnati o presenti) rispetto ai richiesti. */
export function copertura(
  t: Pick<Turno, 'postiRichiesti'>,
  partecipazioni: readonly Pick<Partecipazione, 'stato'>[],
) {
  const occupati = partecipazioni.filter((p) => p.stato === 'assegnato' || p.stato === 'presente').length;
  return {
    occupati,
    mancanti: Math.max(0, t.postiRichiesti - occupati),
    completo: occupati >= t.postiRichiesti,
  };
}

/** Un volontario non può essere assegnato a due turni che si sovrappongono nello stesso giorno. */
export function sovrapposizioni(
  turno: Pick<Turno, 'id' | 'data' | 'oraInizio' | 'oraFine'>,
  altriTurniDelVolontario: readonly Pick<Turno, 'id' | 'data' | 'oraInizio' | 'oraFine' | 'titolo'>[],
) {
  return altriTurniDelVolontario.filter(
    (a) =>
      a.id !== turno.id &&
      a.data === turno.data &&
      minutiDa(a.oraInizio) < minutiDa(turno.oraFine) &&
      minutiDa(turno.oraInizio) < minutiDa(a.oraFine),
  );
}

/** Ore per volontario in un periodo (storico delle partecipazioni). */
export function orePerVolontario(
  turni: readonly Pick<Turno, 'id' | 'data' | 'oraInizio' | 'oraFine'>[],
  partecipazioni: readonly Partecipazione[],
  dal: DataISO,
  al: DataISO,
): Map<number, { minuti: number; presenze: number; assenze: number }> {
  const perId = new Map(turni.map((t) => [t.id, t]));
  const out = new Map<number, { minuti: number; presenze: number; assenze: number }>();
  for (const p of partecipazioni) {
    const t = perId.get(p.turnoId);
    if (!t || t.data < dal || t.data > al) continue;
    const r = out.get(p.volontarioId) ?? { minuti: 0, presenze: 0, assenze: 0 };
    r.minuti += minutiSvolti(t, p);
    if (p.stato === 'presente') r.presenze++;
    if (p.stato === 'assente') r.assenze++;
    out.set(p.volontarioId, r);
  }
  return out;
}
