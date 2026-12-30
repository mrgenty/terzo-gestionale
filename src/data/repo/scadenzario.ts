// SPDX-License-Identifier: EUPL-1.2
/** Scadenzario completo: scadenze calcolate dai dati + scadenze inserite dall'utente. */
import { scadenzeAutomatiche, type ScadenzaCalcolata } from '@/domain/scadenze';
import type { DataISO } from '@/domain/date';
import type { Scadenza } from '@/domain/types';
import type { Db } from '../db';
import { elencoEsercizi, leggiImpostazione } from './ente';
import { elencoScadenzeUtente, scadenzeCompletate } from './registri';
import { elencoCinquePerMille } from './gestione';
import { adempimenti5x1000 } from '@/domain/cinquePerMille';

export type VoceScadenzario =
  | (Scadenza & { automatica: false })
  | (ScadenzaCalcolata & { id?: undefined; completata: boolean });

export async function scadenzario(db: Db): Promise<VoceScadenzario[]> {
  const [esercizi, utente, completate, cariche, incassi, polizze, quote, mesi] = await Promise.all([
    elencoEsercizi(db),
    elencoScadenzeUtente(db),
    scadenzeCompletate(db),
    leggiImpostazione<DataISO | null>(db, 'scadenzaCariche', null),
    // incassi del 5 per mille non ancora gestiti come annualità (quelle gestite hanno scadenze proprie)
    db.select<{ data: string; importo: number }>(
      "SELECT m.data, m.importo FROM movimenti m JOIN categorie c ON c.id = m.categoriaId WHERE c.voceD = 'EA5' AND m.tipo = 'entrata' AND NOT EXISTS (SELECT 1 FROM cinquePerMille p WHERE p.movimentoId = m.id)",
    ),
    db.select<{ data: string; compagnia: string | null }>(
      "SELECT DISTINCT assicurazioneScadenza AS data, assicurazioneCompagnia AS compagnia FROM volontari WHERE assicurazioneScadenza IS NOT NULL AND (dataFine IS NULL OR dataFine >= date('now'))",
    ),
    db.select<{ esercizio: string; scadenza: string }>(
      'SELECT e.nome AS esercizio, q.scadenza FROM quote q JOIN esercizi e ON e.id = q.esercizioId',
    ),
    leggiImpostazione<number>(db, 'mesiApprovazione', 4),
  ]);
  const contributi = await db.select<{ esercizio: string; dataFine: string; importo: number }>(
    `SELECT e.nome AS esercizio, e.dataFine, COALESCE(SUM(CASE WHEN m.storno = 1 THEN -m.importo ELSE m.importo END), 0) AS importo
       FROM esercizi e
       JOIN movimenti m ON m.data BETWEEN e.dataInizio AND e.dataFine
       JOIN categorie c ON c.id = m.categoriaId AND c.voceD IN ('EA8', 'EB4')
      GROUP BY e.id`,
  );
  const auto = scadenzeAutomatiche({
    esercizi,
    scadenzaCariche: cariche,
    incassi5xMille: incassi,
    scadenzePolizze: polizze,
    quote,
    mesiApprovazione: mesi,
    contributiPubblici: contributi.map((c) => ({ ...c, importo: Number(c.importo) })),
  });
  const [annualita, documenti, attivita] = await Promise.all([
    elencoCinquePerMille(db),
    db.select<{ id: number; titolo: string; scadenza: string; classe: string }>(
      'SELECT id, titolo, scadenza, classe FROM documenti WHERE scadenza IS NOT NULL',
    ),
    db.select<{ id: number; titolo: string; scadenza: string; fatta: number; evento: string }>(
      "SELECT a.id, a.titolo, a.scadenza, a.fatta, e.nome AS evento FROM eventiAttivita a JOIN eventi e ON e.id = a.eventoId WHERE a.scadenza IS NOT NULL AND e.stato <> 'annullato'",
    ),
  ]);
  const altre: ScadenzaCalcolata[] = [
    ...annualita.flatMap((a) =>
      adempimenti5x1000(a).map((x) => ({
        chiave: x.chiave,
        titolo: x.titolo,
        descrizione: x.descrizione,
        data: x.data,
        ricorrenza: 'nessuna' as const,
        categoria: 'fiscale' as const,
        automatica: true as const,
        fattoDaDati: x.fatto,
      })),
    ),
    ...documenti.map((d) => ({
      chiave: `documento-${d.id}-${d.scadenza}`,
      titolo: `Scadenza: ${d.titolo}`,
      descrizione: 'Documento in archivio con data di scadenza (rinnovo o sostituzione).',
      data: d.scadenza,
      ricorrenza: 'nessuna' as const,
      categoria: (d.classe === 'polizza' ? 'assicurazione' : 'altro') as 'assicurazione' | 'altro',
      automatica: true as const,
    })),
    ...attivita.map((x) => ({
      chiave: `attivita-${x.id}`,
      titolo: `${x.evento}: ${x.titolo}`,
      descrizione: "Attività organizzativa dell'evento.",
      data: x.scadenza,
      ricorrenza: 'nessuna' as const,
      categoria: 'altro' as const,
      automatica: true as const,
      fattoDaDati: !!x.fatta,
    })),
  ];
  return [
    ...auto.map((a) => ({ ...a, completata: completate.has(a.chiave) })),
    ...altre.map(({ fattoDaDati, ...a }: ScadenzaCalcolata & { fattoDaDati?: boolean }) => ({
      ...a,
      completata: !!fattoDaDati || completate.has(a.chiave),
    })),
    ...utente.map((u) => ({ ...u, automatica: false as const })),
  ].sort((a, b) => a.data.localeCompare(b.data));
}
