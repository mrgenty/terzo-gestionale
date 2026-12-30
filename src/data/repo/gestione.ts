// SPDX-License-Identifier: EUPL-1.2
/**
 * Eventi, raccolte fondi, 5 per mille, attribuzioni dei movimenti, budget e turni.
 * Nessuna contabilità parallela: gli importi vengono sempre dai movimenti di prima nota.
 */
import {
  validaImputazione,
  type Ambito,
  type ContestoAttribuzione,
  type Imputazione,
} from '@/domain/attribuzioni';
import { voceRaccoltaPredefinita } from '@/domain/config/raccolteFondi';
import { rendicontoRaccolta, type RaccoltaFondi, type RendicontoRaccolta } from '@/domain/raccolte';
import { situazione5x1000, type AnnualitaCinquePerMille, type SpesaImputata } from '@/domain/cinquePerMille';
import { assicuraModificabile } from '@/domain/esercizi';
import type { AttivitaEvento, Evento } from '@/domain/eventi';
import type { Partecipazione, StatoPartecipazione, Turno } from '@/domain/turni';
import { sovrapposizioni } from '@/domain/turni';
import type { TipoConto, TipoMovimento } from '@/domain/types';
import type { Db } from '../db';
import {
  aggiorna,
  conBooleani,
  ErroreUtente,
  inserisci,
  istantanea,
  notificaModifica,
  type Istantanea,
} from './comune';
import { effettoSullaVoce, latoMovimento } from '@/domain/storni';
import { leggiEsercizio } from './ente';

// ---------------------------------------------------------------- attribuzioni

export interface ImputazioneEstesa extends Imputazione {
  data: string;
  tipo: TipoMovimento;
  storno: boolean;
  descrizione: string;
  importoMovimento: number;
  categoriaNome: string | null;
  voceD: string | null;
  tipoConto: TipoConto;
  esercizioId: number;
}

const SELECT_IMPUTAZIONI = `
  SELECT i.*, m.data, m.tipo, m.storno, m.descrizione, m.importo AS importoMovimento, m.esercizioId,
         c.nome AS categoriaNome, c.voceD, co.tipo AS tipoConto
    FROM imputazioni i
    JOIN movimenti m ON m.id = i.movimentoId
    LEFT JOIN categorie c ON c.id = m.categoriaId
    JOIN conti co ON co.id = m.contoId`;

export async function imputazioniDi(
  db: Db,
  ambito: Ambito,
  riferimentoId: number,
): Promise<ImputazioneEstesa[]> {
  const r = await db.select<Record<string, unknown>>(
    `${SELECT_IMPUTAZIONI} WHERE i.ambito = ? AND i.riferimentoId = ? ORDER BY m.data, m.id`,
    [ambito, riferimentoId],
  );
  return r.map((x) => conBooleani<ImputazioneEstesa>(x, ['daAccantonamento', 'storno']));
}

export async function imputazioniMovimento(db: Db, movimentoId: number): Promise<ImputazioneEstesa[]> {
  const r = await db.select<Record<string, unknown>>(`${SELECT_IMPUTAZIONI} WHERE i.movimentoId = ?`, [
    movimentoId,
  ]);
  return r.map((x) => conBooleani<ImputazioneEstesa>(x, ['daAccantonamento', 'storno']));
}

async function contestoAttribuzione(
  db: Db,
  ambito: Ambito,
  riferimentoId: number,
): Promise<ContestoAttribuzione> {
  if (ambito === 'evento') {
    if (!(await db.select('SELECT id FROM eventi WHERE id = ?', [riferimentoId])).length)
      throw new ErroreUtente('Evento inesistente.');
    return { ambito };
  }
  if (ambito === 'raccolta') {
    const r = (
      await db.select<{ tipo: 'occasionale' | 'abituale'; nome: string }>(
        'SELECT tipo, nome FROM raccolteFondi WHERE id = ?',
        [riferimentoId],
      )
    )[0];
    if (!r) throw new ErroreUtente('Raccolta fondi inesistente.');
    return { ambito, tipoRaccolta: r.tipo, nome: r.nome };
  }
  const a = (
    await db.select<{ annoFinanziario: number; dataPercezione: string | null }>(
      'SELECT annoFinanziario, dataPercezione FROM cinquePerMille WHERE id = ?',
      [riferimentoId],
    )
  )[0];
  if (!a) throw new ErroreUtente('Annualità del 5 per mille inesistente.');
  return { ambito, annoFinanziario: a.annoFinanziario, dataPercezione: a.dataPercezione };
}

/** Crea o aggiorna l'attribuzione (movimento, ambito, riferimento). Restituisce gli avvisi non bloccanti. */
export async function salvaImputazione(
  db: Db,
  i: Pick<Imputazione, 'movimentoId' | 'ambito' | 'riferimentoId' | 'importo' | 'voce' | 'daAccantonamento'>,
): Promise<string[]> {
  const m = (
    await db.select<{
      id: number;
      data: string;
      tipo: TipoMovimento;
      storno: number;
      importo: number;
      voceD: string | null;
      esercizioId: number;
    }>(
      'SELECT m.id, m.data, m.tipo, m.storno, m.importo, c.voceD, m.esercizioId FROM movimenti m LEFT JOIN categorie c ON c.id = m.categoriaId WHERE m.id = ?',
      [i.movimentoId],
    )
  )[0];
  if (!m) throw new ErroreUtente('Movimento inesistente.');
  assicuraModificabile((await leggiEsercizio(db, m.esercizioId)) ?? undefined);
  const ctx = await contestoAttribuzione(db, i.ambito, i.riferimentoId);
  const altre = (await imputazioniMovimento(db, i.movimentoId)).filter(
    (x) => !(x.ambito === i.ambito && x.riferimentoId === i.riferimentoId),
  );
  const esito = validaImputazione(i, { ...m, storno: !!m.storno }, altre, ctx);
  if (esito.errori.length) throw new ErroreUtente(esito.errori.join(' '));
  await db.execute(
    `INSERT INTO imputazioni (movimentoId, ambito, riferimentoId, importo, voce, daAccantonamento) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(movimentoId, ambito, riferimentoId) DO UPDATE SET importo = excluded.importo, voce = excluded.voce, daAccantonamento = excluded.daAccantonamento`,
    [i.movimentoId, i.ambito, i.riferimentoId, i.importo, i.voce, i.daAccantonamento],
  );
  notificaModifica('imputazioni');
  return esito.avvisi;
}

export async function rimuoviImputazione(
  db: Db,
  movimentoId: number,
  ambito: Ambito,
  riferimentoId: number,
): Promise<Istantanea[]> {
  const m = (
    await db.select<{ esercizioId: number }>('SELECT esercizioId FROM movimenti WHERE id = ?', [movimentoId])
  )[0];
  if (m) assicuraModificabile((await leggiEsercizio(db, m.esercizioId)) ?? undefined);
  const ist = [
    await istantanea(db, 'imputazioni', 'movimentoId = ? AND ambito = ? AND riferimentoId = ?', [
      movimentoId,
      ambito,
      riferimentoId,
    ]),
  ];
  await db.execute('DELETE FROM imputazioni WHERE movimentoId = ? AND ambito = ? AND riferimentoId = ?', [
    movimentoId,
    ambito,
    riferimentoId,
  ]);
  notificaModifica('imputazioni');
  return ist;
}

/** Voce proposta per una nuova attribuzione a una raccolta. */
export const voceProposta = voceRaccoltaPredefinita;

// ---------------------------------------------------------------- eventi

export async function elencoEventi(db: Db): Promise<Evento[]> {
  return db.select<Evento>('SELECT * FROM eventi ORDER BY dataInizio DESC, id DESC');
}

export async function leggiEvento(db: Db, id: number): Promise<Evento | null> {
  return (await db.select<Evento>('SELECT * FROM eventi WHERE id = ?', [id]))[0] ?? null;
}

export async function salvaEvento(db: Db, e: Omit<Evento, 'id'> & { id?: number }): Promise<number> {
  if (!e.nome.trim()) throw new ErroreUtente("Dai un nome all'evento.");
  if (e.dataFine && e.dataFine < e.dataInizio)
    throw new ErroreUtente('La data di fine non può precedere quella di inizio.');
  const { id, ...v } = e;
  const valori = { ...v, nome: v.nome.trim(), dataFine: v.dataFine || null };
  if (id) await aggiorna(db, 'eventi', id, valori);
  const nuovo = id ?? (await inserisci(db, 'eventi', valori));
  notificaModifica('eventi');
  return nuovo;
}

/** Elimina l'evento: le attribuzioni e i collegamenti ai documenti spariscono, i movimenti restano. */
export async function eliminaEvento(db: Db, id: number) {
  await db.execute('DELETE FROM eventi WHERE id = ?', [id]);
  notificaModifica('eventi', 'imputazioni');
}

export async function attivitaEvento(db: Db, eventoId: number): Promise<AttivitaEvento[]> {
  const r = await db.select<Record<string, unknown>>(
    "SELECT * FROM eventiAttivita WHERE eventoId = ? ORDER BY fatta, COALESCE(scadenza, '9999'), id",
    [eventoId],
  );
  return r.map((x) => conBooleani<AttivitaEvento>(x, ['fatta']));
}

export async function salvaAttivita(db: Db, a: Omit<AttivitaEvento, 'id'> & { id?: number }) {
  if (!a.titolo.trim()) throw new ErroreUtente("Descrivi l'attività.");
  const { id, ...v } = a;
  if (id) await aggiorna(db, 'eventiAttivita', id, v);
  else await inserisci(db, 'eventiAttivita', v);
  notificaModifica('eventiAttivita');
}

export async function eliminaAttivita(db: Db, id: number): Promise<Istantanea[]> {
  const ist = [await istantanea(db, 'eventiAttivita', 'id = ?', [id])];
  await db.execute('DELETE FROM eventiAttivita WHERE id = ?', [id]);
  notificaModifica('eventiAttivita');
  return ist;
}

// ---------------------------------------------------------------- raccolte fondi

const mappaRaccolta = (r: Record<string, unknown>): RaccoltaFondi => ({
  ...(r as unknown as RaccoltaFondi),
  relazione: (() => {
    try {
      return JSON.parse(String(r.relazione ?? '{}'));
    } catch {
      return {};
    }
  })(),
});

export async function elencoRaccolte(db: Db): Promise<RaccoltaFondi[]> {
  return (
    await db.select<Record<string, unknown>>('SELECT * FROM raccolteFondi ORDER BY dataInizio DESC, id DESC')
  ).map(mappaRaccolta);
}

export async function leggiRaccolta(db: Db, id: number): Promise<RaccoltaFondi | null> {
  const r = (await db.select<Record<string, unknown>>('SELECT * FROM raccolteFondi WHERE id = ?', [id]))[0];
  return r ? mappaRaccolta(r) : null;
}

export async function salvaRaccolta(db: Db, r: Omit<RaccoltaFondi, 'id'> & { id?: number }): Promise<number> {
  if (!r.nome.trim()) throw new ErroreUtente('Dai un nome alla raccolta fondi.');
  if (r.dataFine && r.dataFine < r.dataInizio)
    throw new ErroreUtente('La data di fine non può precedere quella di inizio.');
  const { id, relazione, ...v } = r;
  const valori = {
    ...v,
    nome: v.nome.trim(),
    dataFine: v.dataFine || null,
    relazione: JSON.stringify(relazione ?? {}),
  };
  if (id) await aggiorna(db, 'raccolteFondi', id, valori);
  const nuovo = id ?? (await inserisci(db, 'raccolteFondi', valori));
  notificaModifica('raccolteFondi');
  return nuovo;
}

export async function eliminaRaccolta(db: Db, id: number) {
  await db.execute('DELETE FROM raccolteFondi WHERE id = ?', [id]);
  notificaModifica('raccolteFondi', 'imputazioni');
}

export async function beniRaccolta(db: Db, raccoltaId: number) {
  return db.select<{ id: number; data: string; descrizione: string; valore: number; criterio: string }>(
    'SELECT * FROM raccolteBeni WHERE raccoltaId = ? ORDER BY data, id',
    [raccoltaId],
  );
}

export async function salvaBeneRaccolta(
  db: Db,
  b: { raccoltaId: number; data: string; descrizione: string; valore: number; criterio: string },
) {
  if (!b.descrizione.trim()) throw new ErroreUtente('Descrivi i beni ricevuti.');
  if (!(b.valore > 0)) throw new ErroreUtente('Indica il valore di mercato dei beni.');
  await inserisci(db, 'raccolteBeni', b);
  notificaModifica('raccolteBeni');
}

export async function eliminaBeneRaccolta(db: Db, id: number): Promise<Istantanea[]> {
  const ist = [await istantanea(db, 'raccolteBeni', 'id = ?', [id])];
  await db.execute('DELETE FROM raccolteBeni WHERE id = ?', [id]);
  notificaModifica('raccolteBeni');
  return ist;
}

export async function rendicontoDiRaccolta(
  db: Db,
  id: number,
): Promise<{
  rendiconto: RendicontoRaccolta;
  imputazioni: ImputazioneEstesa[];
  beni: Awaited<ReturnType<typeof beniRaccolta>>;
}> {
  const [imputazioni, beni] = await Promise.all([imputazioniDi(db, 'raccolta', id), beniRaccolta(db, id)]);
  const rendiconto = rendicontoRaccolta(
    imputazioni.map((i) => ({
      tipo: latoMovimento(i) === 'entrata' ? 'entrata' : 'uscita',
      importo: effettoSullaVoce(i),
      voce: i.voce,
      tipoConto: i.tipoConto,
    })),
    beni,
  );
  return { rendiconto, imputazioni, beni };
}

/** Movimenti dell'esercizio in voce C.2 con la parte non ancora attribuita a una raccolta. */
export async function occasionaliNonAttribuiti(db: Db, esercizioId: number) {
  return db.select<{ id: number; data: string; descrizione: string; tipo: TipoMovimento; residuo: number }>(
    `SELECT m.id, m.data, m.descrizione, m.tipo, m.importo - COALESCE((SELECT SUM(i.importo) FROM imputazioni i WHERE i.movimentoId = m.id AND i.ambito = 'raccolta'), 0) AS residuo
       FROM movimenti m JOIN categorie c ON c.id = m.categoriaId
      WHERE m.esercizioId = ? AND c.voceD IN ('EC2', 'UC2')
        AND m.importo > COALESCE((SELECT SUM(i.importo) FROM imputazioni i WHERE i.movimentoId = m.id AND i.ambito = 'raccolta'), 0)
      ORDER BY m.data`,
    [esercizioId],
  );
}

// ---------------------------------------------------------------- 5 per mille

const mappaAnnualita = (r: Record<string, unknown>): AnnualitaCinquePerMille => ({
  ...(r as unknown as AnnualitaCinquePerMille),
  relazione: (() => {
    try {
      return JSON.parse(String(r.relazione ?? '{}'));
    } catch {
      return {};
    }
  })(),
});

export async function elencoCinquePerMille(db: Db): Promise<AnnualitaCinquePerMille[]> {
  return (
    await db.select<Record<string, unknown>>('SELECT * FROM cinquePerMille ORDER BY annoFinanziario DESC')
  ).map(mappaAnnualita);
}

export async function leggiCinquePerMille(db: Db, id: number) {
  const r = (await db.select<Record<string, unknown>>('SELECT * FROM cinquePerMille WHERE id = ?', [id]))[0];
  return r ? mappaAnnualita(r) : null;
}

export async function salvaCinquePerMille(
  db: Db,
  a: Omit<AnnualitaCinquePerMille, 'id'> & { id?: number },
): Promise<number> {
  if (!Number.isInteger(a.annoFinanziario) || a.annoFinanziario < 2006 || a.annoFinanziario > 2100) {
    throw new ErroreUtente("Indica l'anno finanziario del contributo (es. 2024).");
  }
  if (!(a.importo >= 0)) throw new ErroreUtente("Indica l'importo percepito.");
  if (a.accantonato > a.importo)
    throw new ErroreUtente("L'accantonamento non può superare l'importo percepito.");
  if (a.movimentoId) {
    const altro = await db.select<{ annoFinanziario: number }>(
      'SELECT annoFinanziario FROM cinquePerMille WHERE movimentoId = ? AND id <> ?',
      [a.movimentoId, a.id ?? -1],
    );
    if (altro.length)
      throw new ErroreUtente(`Questo incasso è già collegato all'annualità ${altro[0].annoFinanziario}.`);
  }
  const { id, relazione, ...v } = a;
  const valori = { ...v, relazione: JSON.stringify(relazione ?? {}) };
  if (id) await aggiorna(db, 'cinquePerMille', id, valori);
  const nuovo = id ?? (await inserisci(db, 'cinquePerMille', valori));
  notificaModifica('cinquePerMille');
  return nuovo;
}

export async function eliminaCinquePerMille(db: Db, id: number) {
  await db.execute('DELETE FROM cinquePerMille WHERE id = ?', [id]);
  notificaModifica('cinquePerMille', 'imputazioni');
}

export async function speseCinquePerMille(db: Db, id: number): Promise<SpesaImputata[]> {
  return (await imputazioniDi(db, 'cinquepermille', id)).map((i) => ({
    movimentoId: i.movimentoId,
    data: i.data,
    descrizione: i.descrizione,
    importo: i.importo,
    voce: i.voce,
    daAccantonamento: i.daAccantonamento,
  }));
}

export async function situazioneAnnualita(db: Db, id: number) {
  const a = await leggiCinquePerMille(db, id);
  if (!a) throw new ErroreUtente('Annualità inesistente.');
  const spese = await speseCinquePerMille(db, id);
  const incasso = a.movimentoId
    ? ((
        await db.select<{ importo: number; data: string; voceD: string | null }>(
          'SELECT m.importo, m.data, c.voceD FROM movimenti m LEFT JOIN categorie c ON c.id = m.categoriaId WHERE m.id = ?',
          [a.movimentoId],
        )
      )[0] ?? null)
    : null;
  return { annualita: a, spese, situazione: situazione5x1000(a, spese), incasso };
}

/** Incassi classificati come 5 per mille (voce A.5) non ancora collegati a un'annualità. */
export async function incassiCinquePerMilleLiberi(db: Db) {
  return db.select<{ id: number; data: string; importo: number; descrizione: string }>(
    `SELECT m.id, m.data, m.importo, m.descrizione FROM movimenti m JOIN categorie c ON c.id = m.categoriaId
      WHERE c.voceD = 'EA5' AND m.tipo = 'entrata' AND NOT EXISTS (SELECT 1 FROM cinquePerMille p WHERE p.movimentoId = m.id)
      ORDER BY m.data DESC`,
  );
}

// ---------------------------------------------------------------- budget

export async function budgetEsercizio(db: Db, esercizioId: number, eventoId: number | null = null) {
  return db.select<{ id: number; categoriaId: number; importo: number; note: string | null }>(
    `SELECT id, categoriaId, importo, note FROM budget WHERE esercizioId = ? AND ${eventoId == null ? 'eventoId IS NULL' : 'eventoId = ?'}`,
    eventoId == null ? [esercizioId] : [esercizioId, eventoId],
  );
}

export async function salvaBudget(
  db: Db,
  b: { esercizioId: number; eventoId: number | null; categoriaId: number; importo: number },
) {
  if (!(b.importo >= 0)) throw new ErroreUtente("L'importo previsto non può essere negativo.");
  await db.batch([
    {
      sql: `DELETE FROM budget WHERE esercizioId = ? AND categoriaId = ? AND ${b.eventoId == null ? 'eventoId IS NULL' : 'eventoId = ?'}`,
      params:
        b.eventoId == null ? [b.esercizioId, b.categoriaId] : [b.esercizioId, b.categoriaId, b.eventoId],
    },
    ...(b.importo > 0
      ? [
          {
            sql: 'INSERT INTO budget (esercizioId, eventoId, categoriaId, importo) VALUES (?, ?, ?, ?)',
            params: [b.esercizioId, b.eventoId, b.categoriaId, b.importo],
          },
        ]
      : []),
  ]);
  notificaModifica('budget');
}

/** Copia il preventivo annuale dal consuntivo di un altro esercizio (punto di partenza). */
export async function budgetDaConsuntivo(db: Db, esercizioId: number, daEsercizioId: number) {
  const righe = await consuntivoPerCategoria(db, daEsercizioId);
  await db.batch([
    { sql: 'DELETE FROM budget WHERE esercizioId = ? AND eventoId IS NULL', params: [esercizioId] },
    ...righe
      .filter((r) => r.importo > 0)
      .map((r) => ({
        sql: 'INSERT INTO budget (esercizioId, eventoId, categoriaId, importo) VALUES (?, NULL, ?, ?)',
        params: [esercizioId, r.categoriaId, r.importo],
      })),
  ]);
  notificaModifica('budget');
}

/** Consuntivo per categoria dell'esercizio (dai movimenti, con segno rispetto al tipo della categoria). */
export async function consuntivoPerCategoria(db: Db, esercizioId: number) {
  return db.select<{ categoriaId: number; importo: number }>(
    `SELECT m.categoriaId, SUM(CASE WHEN m.tipo = c.tipo THEN m.importo ELSE -m.importo END) AS importo
       FROM movimenti m JOIN categorie c ON c.id = m.categoriaId
      WHERE m.esercizioId = ? AND m.tipo <> 'giroconto' GROUP BY m.categoriaId`,
    [esercizioId],
  );
}

/** Consuntivo per categoria di un evento (dalle attribuzioni). */
export async function consuntivoEvento(db: Db, eventoId: number) {
  return db.select<{ categoriaId: number; importo: number }>(
    `SELECT m.categoriaId, SUM(CASE WHEN m.tipo = c.tipo THEN i.importo ELSE -i.importo END) AS importo
       FROM imputazioni i JOIN movimenti m ON m.id = i.movimentoId JOIN categorie c ON c.id = m.categoriaId
      WHERE i.ambito = 'evento' AND i.riferimentoId = ? GROUP BY m.categoriaId`,
    [eventoId],
  );
}

// ---------------------------------------------------------------- turni

export async function elencoTurni(db: Db, dal?: string, al?: string): Promise<Turno[]> {
  return db.select<Turno>(
    `SELECT * FROM turni ${dal ? 'WHERE data >= ? AND data <= ?' : ''} ORDER BY data, oraInizio`,
    dal ? [dal, al ?? '9999-12-31'] : [],
  );
}

export async function partecipazioni(db: Db, turnoIds?: number[]): Promise<Partecipazione[]> {
  return db.select<Partecipazione>(
    `SELECT * FROM turniPartecipazioni ${turnoIds ? `WHERE turnoId IN (${turnoIds.map(() => '?').join(',') || 'NULL'})` : ''}`,
    turnoIds ?? [],
  );
}

export async function salvaTurno(db: Db, t: Omit<Turno, 'id'> & { id?: number }): Promise<number> {
  if (!t.titolo.trim()) throw new ErroreUtente('Dai un titolo al turno.');
  if (!/^\d\d:\d\d$/.test(t.oraInizio) || !/^\d\d:\d\d$/.test(t.oraFine) || t.oraFine <= t.oraInizio) {
    throw new ErroreUtente("L'ora di fine deve essere successiva a quella di inizio.");
  }
  if (!(t.postiRichiesti >= 1)) throw new ErroreUtente('Serve almeno un posto.');
  const { id, ...v } = t;
  if (id) await aggiorna(db, 'turni', id, v);
  const nuovo = id ?? (await inserisci(db, 'turni', v));
  notificaModifica('turni');
  return nuovo;
}

export async function eliminaTurno(db: Db, id: number): Promise<Istantanea[]> {
  const ist = [
    await istantanea(db, 'turni', 'id = ?', [id]),
    await istantanea(db, 'turniPartecipazioni', 'turnoId = ?', [id]),
  ];
  await db.execute('DELETE FROM turni WHERE id = ?', [id]);
  notificaModifica('turni');
  return ist;
}

/** Imposta lo stato di un volontario in un turno. Impedisce assegnazioni sovrapposte. */
export async function impostaPartecipazione(
  db: Db,
  p: {
    turnoId: number;
    volontarioId: number;
    stato: StatoPartecipazione | null;
    minuti?: number | null;
    note?: string | null;
  },
) {
  if (p.stato === null) {
    await db.execute('DELETE FROM turniPartecipazioni WHERE turnoId = ? AND volontarioId = ?', [
      p.turnoId,
      p.volontarioId,
    ]);
    notificaModifica('turni');
    return;
  }
  const turno = (await db.select<Turno>('SELECT * FROM turni WHERE id = ?', [p.turnoId]))[0];
  if (!turno) throw new ErroreUtente('Turno inesistente.');
  const v = (
    await db.select<{ dataInizio: string; dataFine: string | null }>(
      'SELECT dataInizio, dataFine FROM volontari WHERE id = ?',
      [p.volontarioId],
    )
  )[0];
  if (!v) throw new ErroreUtente('Volontario inesistente.');
  if (turno.data < v.dataInizio || (v.dataFine && turno.data > v.dataFine)) {
    throw new ErroreUtente('Il volontario non risulta attivo nella data del turno.');
  }
  if (p.stato === 'assegnato' || p.stato === 'presente') {
    const altri = await db.select<Turno>(
      `SELECT t.* FROM turni t JOIN turniPartecipazioni p ON p.turnoId = t.id
        WHERE p.volontarioId = ? AND t.data = ? AND p.stato IN ('assegnato', 'presente')`,
      [p.volontarioId, turno.data],
    );
    const s = sovrapposizioni(turno, altri);
    if (s.length)
      throw new ErroreUtente(`Il volontario è già impegnato nello stesso orario: «${s[0].titolo}».`);
  }
  if (p.minuti != null && (!Number.isInteger(p.minuti) || p.minuti < 0 || p.minuti > 24 * 60)) {
    throw new ErroreUtente('Ore svolte non valide.');
  }
  await db.execute(
    `INSERT INTO turniPartecipazioni (turnoId, volontarioId, stato, minuti, note) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(turnoId, volontarioId) DO UPDATE SET stato = excluded.stato, minuti = excluded.minuti, note = COALESCE(excluded.note, turniPartecipazioni.note)`,
    [p.turnoId, p.volontarioId, p.stato, p.minuti ?? null, p.note ?? null],
  );
  notificaModifica('turni');
}

// ---------------------------------------------------------------- moduli attivabili

export interface ModuliEnte {
  /** Sezione 5 per mille: solo per gli enti iscritti al riparto. */
  cinquePerMille: boolean;
}

export const MODULI_PREDEFINITI: ModuliEnte = { cinquePerMille: false };
