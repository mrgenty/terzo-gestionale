// SPDX-License-Identifier: EUPL-1.2
/** Scadenzario completo: scadenze calcolate dai dati + scadenze inserite dall'utente. */
import { scadenzeAutomatiche, type ScadenzaCalcolata } from '@/domain/scadenze';
import type { DataISO } from '@/domain/date';
import type { Scadenza } from '@/domain/types';
import type { Db } from '../db';
import { elencoEsercizi, leggiImpostazione } from './ente';
import { elencoScadenzeUtente, scadenzeCompletate } from './registri';

export type VoceScadenzario =
  | (Scadenza & { automatica: false })
  | (ScadenzaCalcolata & { id?: undefined; completata: boolean });

export async function scadenzario(db: Db): Promise<VoceScadenzario[]> {
  const [esercizi, utente, completate, cariche, incassi, polizze, quote, mesi] = await Promise.all([
    elencoEsercizi(db),
    elencoScadenzeUtente(db),
    scadenzeCompletate(db),
    leggiImpostazione<DataISO | null>(db, 'scadenzaCariche', null),
    db.select<{ data: string; importo: number }>(
      "SELECT m.data, m.importo FROM movimenti m JOIN categorie c ON c.id = m.categoriaId WHERE c.voceD = 'EA5' AND m.tipo = 'entrata'",
    ),
    db.select<{ data: string; compagnia: string | null }>(
      "SELECT DISTINCT assicurazioneScadenza AS data, assicurazioneCompagnia AS compagnia FROM volontari WHERE assicurazioneScadenza IS NOT NULL AND (dataFine IS NULL OR dataFine >= date('now'))",
    ),
    db.select<{ esercizio: string; scadenza: string }>(
      'SELECT e.nome AS esercizio, q.scadenza FROM quote q JOIN esercizi e ON e.id = q.esercizioId',
    ),
    leggiImpostazione<number>(db, 'mesiApprovazione', 4),
  ]);
  const auto = scadenzeAutomatiche({
    esercizi,
    scadenzaCariche: cariche,
    incassi5xMille: incassi,
    scadenzePolizze: polizze,
    quote,
    mesiApprovazione: mesi,
  });
  return [
    ...auto.map((a) => ({ ...a, completata: completate.has(a.chiave) })),
    ...utente.map((u) => ({ ...u, automatica: false as const })),
  ].sort((a, b) => a.data.localeCompare(b.data));
}
