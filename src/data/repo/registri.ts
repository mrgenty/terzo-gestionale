// SPDX-License-Identifier: EUPL-1.2
/** Volontari, donazioni e ricevute, verbali, scadenze, consensi e figurativi. */
import { prossimoNumero } from '@/domain/numerazione';
import { assicuraModificabile } from '@/domain/esercizi';
import type { DataISO } from '@/domain/date';
import {
  nomePersona,
  type Consenso,
  type Donazione,
  type Figurativo,
  type Organo,
  type Persona,
  type Scadenza,
  type TipoConsenso,
  type Verbale,
  type Volontario,
} from '@/domain/types';
import type { Db } from '../db';
import {
  aggiorna,
  conBooleani,
  ErroreUtente,
  inserisci,
  istantanea,
  istruzioneInsert,
  notificaModifica,
  prossimoId,
  type Istantanea,
} from './comune';
import { esercizioModificabile, leggiEsercizio } from './ente';
import { istruzioneMovimento } from './movimenti';
import { leggiPersona } from './soci';

// ---------- volontari

export interface VolontarioEsteso extends Volontario {
  nominativo: string;
  persona: Persona;
}

export async function elencoVolontari(db: Db): Promise<VolontarioEsteso[]> {
  const v = await db.select<Volontario>('SELECT * FROM volontari ORDER BY dataInizio');
  const persone = new Map((await db.select<Persona>('SELECT * FROM persone')).map((p) => [p.id, p]));
  return v.map((x) => {
    const p = persone.get(x.personaId)!;
    return { ...x, persona: p, nominativo: nomePersona(p) };
  });
}

export async function salvaVolontario(db: Db, v: Omit<Volontario, 'id'> & { id?: number }) {
  if (!v.dataInizio) throw new ErroreUtente("Indica la data di inizio dell'attività.");
  if (v.dataFine && v.dataFine < v.dataInizio)
    throw new ErroreUtente('La data di fine non può precedere quella di inizio.');
  const { id, ...valori } = v;
  if (id) await aggiorna(db, 'volontari', id, valori);
  else await inserisci(db, 'volontari', valori);
  notificaModifica('volontari');
}

export async function eliminaVolontario(db: Db, id: number): Promise<Istantanea[]> {
  const ist = [await istantanea(db, 'volontari', 'id = ?', [id])];
  await db.execute('DELETE FROM volontari WHERE id = ?', [id]);
  notificaModifica('volontari');
  return ist;
}

// ---------- donazioni e ricevute

export interface DonazioneEstesa extends Donazione {
  nominativo: string;
  codiceFiscale: string | null;
}

export async function elencoDonazioni(db: Db): Promise<DonazioneEstesa[]> {
  return db.select<DonazioneEstesa>(
    `SELECT d.*, CASE WHEN p.tipo = 'giuridica' THEN p.ragioneSociale ELSE p.cognome || ' ' || p.nome END AS nominativo, p.codiceFiscale
       FROM donazioni d JOIN persone p ON p.id = d.personaId ORDER BY d.data DESC, d.id DESC`,
  );
}

export async function prossimaRicevuta(db: Db, anno: number): Promise<number> {
  const r = await db.select<{ n: number | null }>(
    'SELECT MAX(ricevutaNumero) AS n FROM donazioni WHERE ricevutaAnno = ?',
    [anno],
  );
  return prossimoNumero([r[0].n]);
}

/**
 * Registra una donazione. Se in denaro, genera il movimento di entrata (categoria con ruolo
 * "donazioni"). Le donazioni in beni non sono movimenti di cassa: non entrano nel rendiconto.
 */
export async function registraDonazione(
  db: Db,
  d: Omit<Donazione, 'id' | 'movimentoId' | 'ricevutaNumero' | 'ricevutaAnno' | 'ricevutaData'> & {
    emettiRicevuta: boolean;
    ricevutaData?: DataISO;
  },
): Promise<number> {
  if (d.importo <= 0) throw new ErroreUtente("L'importo deve essere maggiore di zero.");
  if (d.tipo === 'denaro' && !d.contoId)
    throw new ErroreUtente('Indica su quale conto è arrivata la donazione.');
  if (d.tipo === 'beni' && !d.descrizioneBeni?.trim()) throw new ErroreUtente('Descrivi i beni donati.');
  const persona = await leggiPersona(db, d.personaId);
  if (!persona) throw new ErroreUtente('Donatore inesistente.');
  const id = await prossimoId(db, 'donazioni');
  const istr = [];
  let movimentoId: number | null = null;
  if (d.tipo === 'denaro') {
    const cat = await db.select<{ id: number }>(
      "SELECT id FROM categorie WHERE ruolo = 'donazioni' AND attiva = 1 ORDER BY id LIMIT 1",
    );
    const mov = await istruzioneMovimento(db, {
      data: d.data,
      tipo: 'entrata',
      contoId: d.contoId!,
      contoDestinazioneId: null,
      importo: d.importo,
      descrizione: `Erogazione liberale – ${nomePersona(persona)}`,
      controparte: nomePersona(persona),
      categoriaId: cat[0]?.id ?? null,
      allegato: null,
      origine: 'donazione',
      origineId: id,
    });
    movimentoId = mov.id;
    istr.push(mov.istruzione);
  }
  const ricevutaData = d.ricevutaData ?? d.data;
  const anno = Number(ricevutaData.slice(0, 4));
  const numero = d.emettiRicevuta ? await prossimaRicevuta(db, anno) : null;
  const { emettiRicevuta: _e, ricevutaData: _r, ...valori } = d;
  istr.push(
    istruzioneInsert('donazioni', {
      id,
      ...valori,
      contoId: d.tipo === 'denaro' ? d.contoId : null,
      metodo: d.tipo === 'denaro' ? d.metodo : null,
      movimentoId,
      ricevutaNumero: numero,
      ricevutaAnno: numero ? anno : null,
      ricevutaData: numero ? ricevutaData : null,
    }),
  );
  await db.batch(istr);
  notificaModifica('donazioni', 'movimenti');
  return id;
}

/** Assegna il numero di ricevuta a una donazione che non l'aveva. */
export async function emettiRicevuta(db: Db, id: number, data: DataISO): Promise<number> {
  const d = (await db.select<Donazione>('SELECT * FROM donazioni WHERE id = ?', [id]))[0];
  if (!d) throw new ErroreUtente('Donazione inesistente.');
  if (d.ricevutaNumero) return d.ricevutaNumero;
  const anno = Number(data.slice(0, 4));
  const numero = await prossimaRicevuta(db, anno);
  await aggiorna(db, 'donazioni', id, { ricevutaNumero: numero, ricevutaAnno: anno, ricevutaData: data });
  notificaModifica('donazioni');
  return numero;
}

/**
 * Elimina una donazione senza ricevuta (con il movimento collegato). Le donazioni con ricevuta
 * emessa non si cancellano: la numerazione deve restare continua.
 */
export async function eliminaDonazione(db: Db, id: number): Promise<Istantanea[]> {
  const d = (await db.select<Donazione>('SELECT * FROM donazioni WHERE id = ?', [id]))[0];
  if (!d) return [];
  if (d.ricevutaNumero)
    throw new ErroreUtente('Questa donazione ha già una ricevuta numerata: non può essere eliminata.');
  if (d.movimentoId) {
    const m = await db.select<{ esercizioId: number }>('SELECT esercizioId FROM movimenti WHERE id = ?', [
      d.movimentoId,
    ]);
    if (m.length) assicuraModificabile((await leggiEsercizio(db, m[0].esercizioId)) ?? undefined);
  }
  const ist = [
    await istantanea(db, 'movimenti', 'id = ?', [d.movimentoId ?? -1]),
    await istantanea(db, 'donazioni', 'id = ?', [id]),
  ];
  await db.batch([
    { sql: 'DELETE FROM donazioni WHERE id = ?', params: [id] },
    { sql: 'DELETE FROM movimenti WHERE id = ?', params: [d.movimentoId ?? -1] },
  ]);
  notificaModifica('donazioni', 'movimenti');
  return ist;
}

// ---------- verbali

export async function elencoVerbali(db: Db): Promise<Verbale[]> {
  return db.select<Verbale>('SELECT * FROM verbali ORDER BY data DESC, id DESC');
}

export async function prossimoNumeroVerbale(db: Db, organo: Organo): Promise<number> {
  const r = await db.select<{ n: number | null }>('SELECT MAX(numero) AS n FROM verbali WHERE organo = ?', [
    organo,
  ]);
  return prossimoNumero([r[0].n]);
}

/** I verbali ricevono un numero progressivo per organo; le convocazioni no. */
export async function salvaVerbale(
  db: Db,
  v: Omit<Verbale, 'id' | 'numero'> & { id?: number },
): Promise<number> {
  if (!v.titolo.trim()) throw new ErroreUtente('Il titolo è obbligatorio.');
  if (v.id) {
    const { id, ...valori } = v;
    await aggiorna(db, 'verbali', id, valori);
    notificaModifica('verbali');
    return id;
  }
  const numero = v.tipo === 'verbale' ? await prossimoNumeroVerbale(db, v.organo) : null;
  const id = await inserisci(db, 'verbali', { ...v, numero });
  notificaModifica('verbali');
  return id;
}

export async function eliminaVerbale(db: Db, id: number): Promise<Istantanea[]> {
  const v = (await db.select<Verbale>('SELECT * FROM verbali WHERE id = ?', [id]))[0];
  if (v?.numero) {
    const ultimo = await prossimoNumeroVerbale(db, v.organo);
    if (v.numero !== ultimo - 1)
      throw new ErroreUtente(
        "Si può eliminare solo l'ultimo verbale del libro, per non lasciare buchi nella numerazione.",
      );
  }
  const ist = [await istantanea(db, 'verbali', 'id = ?', [id])];
  await db.execute('DELETE FROM verbali WHERE id = ?', [id]);
  notificaModifica('verbali');
  return ist;
}

// ---------- scadenze

export async function elencoScadenzeUtente(db: Db): Promise<Scadenza[]> {
  const r = await db.select<Record<string, unknown>>('SELECT * FROM scadenze ORDER BY data');
  return r.map((x) => conBooleani<Scadenza>(x, ['completata']));
}

export async function scadenzeCompletate(db: Db): Promise<Set<string>> {
  return new Set(
    (await db.select<{ chiave: string }>('SELECT chiave FROM scadenzeCompletate')).map((x) => x.chiave),
  );
}

export async function salvaScadenza(
  db: Db,
  s: Omit<Scadenza, 'id' | 'completata' | 'chiave'> & { id?: number },
) {
  if (!s.titolo.trim()) throw new ErroreUtente('Il titolo è obbligatorio.');
  const { id, ...valori } = s;
  if (id) await aggiorna(db, 'scadenze', id, valori);
  else await inserisci(db, 'scadenze', { ...valori, completata: 0, chiave: null });
  notificaModifica('scadenze');
}

export async function completaScadenza(db: Db, rif: { id?: number; chiave?: string }, completata: boolean) {
  if (rif.id) {
    const s = (await db.select<Scadenza>('SELECT * FROM scadenze WHERE id = ?', [rif.id]))[0];
    if (completata && s?.ricorrenza === 'annuale') {
      // le scadenze annuali si spostano all'anno successivo
      const [a, m, g] = s.data.split('-');
      await aggiorna(db, 'scadenze', rif.id, { data: `${Number(a) + 1}-${m}-${g}` });
    } else await aggiorna(db, 'scadenze', rif.id, { completata: completata ? 1 : 0 });
  } else if (rif.chiave) {
    if (completata)
      await db.execute("INSERT OR IGNORE INTO scadenzeCompletate (chiave, il) VALUES (?, datetime('now'))", [
        rif.chiave,
      ]);
    else await db.execute('DELETE FROM scadenzeCompletate WHERE chiave = ?', [rif.chiave]);
  }
  notificaModifica('scadenze');
}

export async function eliminaScadenza(db: Db, id: number): Promise<Istantanea[]> {
  const ist = [await istantanea(db, 'scadenze', 'id = ?', [id])];
  await db.execute('DELETE FROM scadenze WHERE id = ?', [id]);
  notificaModifica('scadenze');
  return ist;
}

// ---------- consensi privacy

export async function elencoConsensi(db: Db, personaId?: number): Promise<Consenso[]> {
  const r = await db.select<Record<string, unknown>>(
    `SELECT * FROM consensi ${personaId ? 'WHERE personaId = ?' : ''} ORDER BY data DESC, id DESC`,
    personaId ? [personaId] : [],
  );
  return r.map((x) => conBooleani<Consenso>(x, ['prestato']));
}

export async function registraConsenso(
  db: Db,
  c: { personaId: number; tipo: TipoConsenso; prestato: boolean; data: DataISO; note?: string | null },
) {
  await inserisci(db, 'consensi', { ...c, note: c.note ?? null });
  notificaModifica('consensi');
}

// ---------- costi e proventi figurativi

export async function leggiFigurativi(db: Db, esercizioId: number): Promise<Figurativo[]> {
  return db.select<Figurativo>('SELECT * FROM figurativi WHERE esercizioId = ?', [esercizioId]);
}

export async function salvaFigurativo(db: Db, f: Figurativo) {
  const es = await leggiEsercizio(db, f.esercizioId);
  assicuraModificabile(es ?? undefined);
  await db.execute(
    'INSERT INTO figurativi (esercizioId, voce, importo) VALUES (?, ?, ?) ON CONFLICT(esercizioId, voce) DO UPDATE SET importo = excluded.importo',
    [f.esercizioId, f.voce, f.importo],
  );
  notificaModifica('figurativi');
}

export { esercizioModificabile };
