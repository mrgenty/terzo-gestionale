// SPDX-License-Identifier: EUPL-1.2
/** Prima nota: movimenti di entrata, uscita e giroconti. */
import { assicuraModificabile } from '@/domain/esercizi';
import {
  ETICHETTE_AMBITO,
  validaImputazione,
  type Ambito,
  type ContestoAttribuzione,
} from '@/domain/attribuzioni';
import type { DataISO } from '@/domain/date';
import { latoMovimento } from '@/domain/storni';
import type { Movimento, TipoMovimento } from '@/domain/types';
import type { Db, Istruzione } from '../db';
import {
  conBooleani,
  ErroreUtente,
  istantanea,
  istruzioniRipristino,
  notificaModifica,
  prossimoId,
  istruzioneInsert,
  type Istantanea,
} from './comune';
import { esercizioModificabile, leggiEsercizio } from './ente';

export interface MovimentoEsteso extends Movimento {
  categoriaNome: string | null;
  categoriaIcona: string | null;
  voceD: string | null;
  contoNome: string;
  contoDestinazioneNome: string | null;
}

export interface FiltroMovimenti {
  esercizioId?: number;
  contoId?: number;
  categoriaId?: number;
  tipo?: TipoMovimento;
  senzaCategoria?: boolean;
  ids?: number[];
  dal?: DataISO;
  al?: DataISO;
}

export async function elencoMovimenti(db: Db, f: FiltroMovimenti = {}): Promise<MovimentoEsteso[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (f.esercizioId) {
    where.push('m.esercizioId = ?');
    params.push(f.esercizioId);
  }
  if (f.contoId) {
    where.push('(m.contoId = ? OR m.contoDestinazioneId = ?)');
    params.push(f.contoId, f.contoId);
  }
  if (f.categoriaId) {
    where.push('m.categoriaId = ?');
    params.push(f.categoriaId);
  }
  if (f.tipo) {
    where.push('m.tipo = ?');
    params.push(f.tipo);
  }
  if (f.senzaCategoria) where.push("m.categoriaId IS NULL AND m.tipo <> 'giroconto'");
  if (f.dal) {
    where.push('m.data >= ?');
    params.push(f.dal);
  }
  if (f.al) {
    where.push('m.data <= ?');
    params.push(f.al);
  }
  if (f.ids) {
    where.push(`m.id IN (${f.ids.map(() => '?').join(',') || 'NULL'})`);
    params.push(...f.ids);
  }
  const r = await db.select<Record<string, unknown>>(
    `SELECT m.*, c.nome AS categoriaNome, c.icona AS categoriaIcona, c.voceD AS voceD,
            co.nome AS contoNome, cd.nome AS contoDestinazioneNome
       FROM movimenti m
       LEFT JOIN categorie c ON c.id = m.categoriaId
       JOIN conti co ON co.id = m.contoId
       LEFT JOIN conti cd ON cd.id = m.contoDestinazioneId
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY m.data DESC, m.id DESC`,
    params,
  );
  return r.map((x) => conBooleani<MovimentoEsteso>(x, ['storno']));
}

export type NuovoMovimento = Omit<Movimento, 'id' | 'esercizioId' | 'origine' | 'origineId' | 'storno'> &
  Partial<Pick<Movimento, 'origine' | 'origineId' | 'storno'>>;

async function valida(db: Db, m: NuovoMovimento) {
  if (!Number.isSafeInteger(m.importo) || m.importo <= 0)
    throw new ErroreUtente("L'importo deve essere maggiore di zero.");
  if (!m.descrizione.trim()) throw new ErroreUtente('Scrivi una breve descrizione.');
  if (m.tipo === 'giroconto') {
    if (!m.contoDestinazioneId) throw new ErroreUtente('Scegli il conto di destinazione.');
    if (m.contoDestinazioneId === m.contoId)
      throw new ErroreUtente('Il conto di origine e quello di destinazione devono essere diversi.');
  } else if (m.categoriaId != null) {
    const c = await db.select<{ tipo: string }>('SELECT tipo FROM categorie WHERE id = ?', [m.categoriaId]);
    if (!c.length) throw new ErroreUtente('Categoria inesistente.');
    if (c[0].tipo !== latoMovimento(m))
      throw new ErroreUtente(
        m.storno
          ? `Uno storno riduce una categoria di ${latoMovimento(m)}: quella scelta è per le ${c[0].tipo === 'entrata' ? 'entrate' : 'uscite'}.`
          : `La categoria scelta è per le ${c[0].tipo === 'entrata' ? 'entrate' : 'uscite'}.`,
      );
  }
  return esercizioModificabile(db, m.data);
}

/** Istruzione di inserimento (usata anche da quote, donazioni e import per scritture atomiche). */
export async function istruzioneMovimento(
  db: Db,
  m: NuovoMovimento,
  id?: number,
): Promise<{ id: number; istruzione: Istruzione }> {
  const es = await valida(db, m);
  const nuovoId = id ?? (await prossimoId(db, 'movimenti'));
  return {
    id: nuovoId,
    istruzione: istruzioneInsert('movimenti', {
      id: nuovoId,
      esercizioId: es.id,
      data: m.data,
      tipo: m.tipo,
      contoId: m.contoId,
      contoDestinazioneId: m.tipo === 'giroconto' ? m.contoDestinazioneId : null,
      importo: m.importo,
      descrizione: m.descrizione.trim(),
      controparte: m.controparte?.trim() || null,
      categoriaId: m.tipo === 'giroconto' ? null : m.categoriaId,
      storno: m.tipo !== 'giroconto' && !!m.storno,
      allegato: m.allegato,
      origine: m.origine ?? 'manuale',
      origineId: m.origineId ?? null,
    }),
  };
}

export async function creaMovimento(db: Db, m: NuovoMovimento): Promise<number> {
  const { id, istruzione } = await istruzioneMovimento(db, m);
  await db.batch([istruzione]);
  notificaModifica('movimenti');
  return id;
}

export async function leggiMovimento(db: Db, id: number): Promise<MovimentoEsteso | null> {
  return (await elencoMovimenti(db, { ids: [id] }))[0] ?? null;
}

export async function aggiornaMovimento(db: Db, id: number, patch: Partial<NuovoMovimento>) {
  const attuale = await leggiMovimento(db, id);
  if (!attuale) throw new ErroreUtente('Movimento inesistente.');
  assicuraModificabile((await leggiEsercizio(db, attuale.esercizioId)) ?? undefined);
  const collegato = attuale.origine === 'quota' || attuale.origine === 'donazione';
  if (
    collegato &&
    ((patch.importo !== undefined && patch.importo !== attuale.importo) ||
      (patch.data !== undefined && patch.data !== attuale.data) ||
      (patch.tipo !== undefined && patch.tipo !== attuale.tipo) ||
      (patch.storno !== undefined && patch.storno !== attuale.storno))
  ) {
    throw new ErroreUtente(
      `Questo movimento è collegato a ${attuale.origine === 'quota' ? 'un pagamento di quota' : 'una donazione'}: modifica importo e data da lì.`,
    );
  }
  const nuovo: NuovoMovimento = { ...attuale, ...patch };
  const es = await valida(db, nuovo);
  await verificaAttribuzioni(db, id, nuovo);
  await db.execute(
    `UPDATE movimenti SET esercizioId = ?, data = ?, tipo = ?, contoId = ?, contoDestinazioneId = ?, importo = ?, descrizione = ?,
            controparte = ?, categoriaId = ?, storno = ?, allegato = ? WHERE id = ?`,
    [
      es.id,
      nuovo.data,
      nuovo.tipo,
      nuovo.contoId,
      nuovo.tipo === 'giroconto' ? nuovo.contoDestinazioneId : null,
      nuovo.importo,
      nuovo.descrizione.trim(),
      nuovo.controparte?.trim() || null,
      nuovo.tipo === 'giroconto' ? null : nuovo.categoriaId,
      nuovo.tipo !== 'giroconto' && !!nuovo.storno,
      nuovo.allegato,
      id,
    ],
  );
  notificaModifica('movimenti');
}

/** Elimina un movimento (e il pagamento/donazione collegato); restituisce i dati per "Annulla". */
export async function eliminaMovimento(db: Db, id: number): Promise<Istantanea[]> {
  const m = await leggiMovimento(db, id);
  if (!m) return [];
  assicuraModificabile((await leggiEsercizio(db, m.esercizioId)) ?? undefined);
  const ist = [
    await istantanea(db, 'movimenti', 'id = ?', [id]),
    await istantanea(db, 'pagamentiQuote', 'movimentoId = ?', [id]),
    // ripristinati con "Annulla" insieme al movimento (il database li cancella a cascata)
    await istantanea(db, 'imputazioni', 'movimentoId = ?', [id]),
    await istantanea(db, 'documentiCollegamenti', "ambito = 'movimento' AND riferimentoId = ?", [id]),
  ];
  // la donazione resta (è un dato del registro ricevute): si scollega solo il movimento
  await db.batch([
    { sql: 'DELETE FROM pagamentiQuote WHERE movimentoId = ?', params: [id] },
    { sql: 'UPDATE donazioni SET movimentoId = NULL WHERE movimentoId = ?', params: [id] },
    { sql: 'DELETE FROM movimenti WHERE id = ?', params: [id] },
  ]);
  notificaModifica('movimenti', 'pagamentiQuote', 'donazioni');
  return ist;
}

export async function ripristina(db: Db, ist: Istantanea[], extra: Istruzione[] = []) {
  await db.batch([...istruzioniRipristino(ist), ...extra]);
  notificaModifica(
    'movimenti',
    'pagamentiQuote',
    'donazioni',
    'soci',
    'persone',
    'volontari',
    'verbali',
    'scadenze',
  );
}

/** Storico recente per il suggerimento di categoria (dal più vecchio al più recente). */
export async function storicoDescrizioni(db: Db, limite = 500) {
  const r = await db.select<{ descrizione: string; tipo: TipoMovimento; categoriaId: number | null }>(
    'SELECT descrizione, tipo, categoriaId FROM movimenti WHERE categoriaId IS NOT NULL AND storno = 0 ORDER BY data DESC, id DESC LIMIT ?',
    [limite],
  );
  return r.reverse();
}

export async function contaSenzaCategoria(db: Db, esercizioId?: number): Promise<number> {
  const r = await db.select<{ n: number }>(
    `SELECT COUNT(*) AS n FROM movimenti WHERE categoriaId IS NULL AND tipo <> 'giroconto' ${esercizioId ? 'AND esercizioId = ?' : ''}`,
    esercizioId ? [esercizioId] : [],
  );
  return r[0].n;
}

export async function controparti(db: Db): Promise<string[]> {
  const r = await db.select<{ controparte: string }>(
    'SELECT controparte FROM movimenti WHERE controparte IS NOT NULL GROUP BY controparte ORDER BY COUNT(*) DESC LIMIT 200',
  );
  return r.map((x) => x.controparte);
}

/**
 * Una modifica del movimento non deve rendere incoerenti le attribuzioni già fatte
 * (es. importo ridotto sotto la parte attribuita, categoria spostata fuori dalla sezione C).
 */
async function verificaAttribuzioni(db: Db, id: number, nuovo: NuovoMovimento) {
  const imp = await db.select<{
    ambito: Ambito;
    riferimentoId: number;
    importo: number;
    voce: string | null;
    daAccantonamento: number;
  }>('SELECT ambito, riferimentoId, importo, voce, daAccantonamento FROM imputazioni WHERE movimentoId = ?', [
    id,
  ]);
  if (!imp.length) return;
  const voceD =
    nuovo.categoriaId == null
      ? null
      : ((
          await db.select<{ voceD: string }>('SELECT voceD FROM categorie WHERE id = ?', [nuovo.categoriaId])
        )[0]?.voceD ?? null);
  const mov = {
    id,
    data: nuovo.data,
    tipo: nuovo.tipo,
    storno: !!nuovo.storno,
    importo: nuovo.importo,
    voceD,
  };
  for (const i of imp) {
    const ctx: ContestoAttribuzione =
      i.ambito === 'evento'
        ? { ambito: 'evento' }
        : i.ambito === 'raccolta'
          ? {
              ambito: 'raccolta',
              ...((
                await db.select<{ tipoRaccolta: 'occasionale' | 'abituale'; nome: string }>(
                  'SELECT tipo AS tipoRaccolta, nome FROM raccolteFondi WHERE id = ?',
                  [i.riferimentoId],
                )
              )[0] ?? { tipoRaccolta: 'occasionale', nome: '' }),
            }
          : {
              ambito: 'cinquepermille',
              ...((
                await db.select<{ annoFinanziario: number; dataPercezione: string | null }>(
                  'SELECT annoFinanziario, dataPercezione FROM cinquePerMille WHERE id = ?',
                  [i.riferimentoId],
                )
              )[0] ?? { annoFinanziario: Number(nuovo.data.slice(0, 4)), dataPercezione: null }),
            };
    const altre = imp.filter((x) => !(x.ambito === i.ambito && x.riferimentoId === i.riferimentoId));
    const esito = validaImputazione({ ...i, daAccantonamento: !!i.daAccantonamento }, mov, altre, ctx);
    if (esito.errori.length) {
      throw new ErroreUtente(
        `Il movimento è attribuito a ${ETICHETTE_AMBITO[i.ambito].toLowerCase()}: con questa modifica l'attribuzione non sarebbe più valida (${esito.errori[0]}) Modifica o rimuovi prima l'attribuzione.`,
      );
    }
  }
}
