// SPDX-License-Identifier: EUPL-1.2
/** Anagrafica dell'ente, impostazioni, esercizi e conti finanziari. */
import { dateEsercizio, esercizioPerData, nomeEsercizio, assicuraModificabile } from '@/domain/esercizi';
import { NORMATIVA_PREDEFINITA, type ParametriNormativi } from '@/domain/config/normativa';
import { PIANO_DEI_CONTI_PREDEFINITO } from '@/domain/config/pianoDeiConti';
import { VOCI_D_PER_CODICE } from '@/domain/config/modelloD';
import type { DataISO } from '@/domain/date';
import type { Categoria, Conto, Ente, Esercizio } from '@/domain/types';
import type { Db } from '../db';
import { aggiorna, conBooleani, ErroreUtente, inserisci, notificaModifica, registra } from './comune';

const BOOL_ENTE = ['personalitaGiuridica', 'impresaSociale', 'attivitaCommercialePrevalente'];

export async function leggiEnte(db: Db): Promise<Ente | null> {
  const r = await db.select<Record<string, unknown>>('SELECT * FROM ente WHERE id = 1');
  if (!r.length) return null;
  const { id: _id, ...resto } = conBooleani<Ente & { id: number }>(r[0], BOOL_ENTE);
  return resto;
}

export async function salvaEnte(db: Db, ente: Ente) {
  const valori = { ...ente } as Record<string, string | number | boolean | null>;
  const cols = Object.keys(valori);
  await db.execute(
    `INSERT INTO ente (id, ${cols.join(', ')}) VALUES (1, ${cols.map(() => '?').join(', ')})
     ON CONFLICT(id) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`,
    cols.map((c) => valori[c]),
  );
  notificaModifica('ente');
}

// ---------- impostazioni (chiave → JSON)

export async function leggiImpostazione<T>(db: Db, chiave: string, predefinito: T): Promise<T> {
  const r = await db.select<{ valore: string }>('SELECT valore FROM impostazioni WHERE chiave = ?', [chiave]);
  if (!r.length) return predefinito;
  try {
    return JSON.parse(r[0].valore) as T;
  } catch {
    return predefinito;
  }
}

export async function scriviImpostazione(db: Db, chiave: string, valore: unknown, notifica = 'impostazioni') {
  await db.execute(
    'INSERT INTO impostazioni (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore',
    [chiave, JSON.stringify(valore)],
  );
  notificaModifica(notifica);
}

export async function parametriNormativi(db: Db): Promise<ParametriNormativi> {
  const override = await leggiImpostazione<Partial<ParametriNormativi>>(db, 'normativa', {});
  return { ...NORMATIVA_PREDEFINITA, ...override };
}

// ---------- esercizi

const mappaEsercizio = (r: Record<string, unknown>) => conBooleani<Esercizio>(r, ['primoEsercizio']);

export async function elencoEsercizi(db: Db): Promise<Esercizio[]> {
  return (await db.select<Record<string, unknown>>('SELECT * FROM esercizi ORDER BY dataInizio')).map(
    mappaEsercizio,
  );
}

export async function leggiEsercizio(db: Db, id: number): Promise<Esercizio | null> {
  const r = await db.select<Record<string, unknown>>('SELECT * FROM esercizi WHERE id = ?', [id]);
  return r.length ? mappaEsercizio(r[0]) : null;
}

/** Crea l'esercizio che contiene `data`, se non esiste. Saldi iniziali a zero per tutti i conti. */
export async function assicuraEsercizio(db: Db, data: DataISO): Promise<Esercizio> {
  const es = await db.select<Record<string, unknown>>(
    'SELECT * FROM esercizi WHERE ? BETWEEN dataInizio AND dataFine',
    [data],
  );
  if (es.length) return mappaEsercizio(es[0]);
  const ente = await leggiEnte(db);
  const e = esercizioPerData(ente?.inizioEsercizio ?? '01-01', data);
  const id = await inserisci(db, 'esercizi', {
    nome: e.nome,
    dataInizio: e.dataInizio,
    dataFine: e.dataFine,
    stato: 'aperto',
  });
  await db.execute(
    'INSERT OR IGNORE INTO saldi (contoId, esercizioId, iniziale) SELECT id, ?, 0 FROM conti',
    [id],
  );
  notificaModifica('esercizi');
  return (await leggiEsercizio(db, id))!;
}

export async function creaEsercizio(db: Db, annoInizio: number): Promise<Esercizio> {
  const ente = await leggiEnte(db);
  const d = dateEsercizio(ente?.inizioEsercizio ?? '01-01', annoInizio);
  return assicuraEsercizio(db, d.dataInizio);
}

/** Esercizio aperto per la data, oppure errore se chiuso (blocco modifiche). */
export async function esercizioModificabile(db: Db, data: DataISO): Promise<Esercizio> {
  const es = await assicuraEsercizio(db, data);
  assicuraModificabile(es);
  return es;
}

export async function aggiornaEsercizio(
  db: Db,
  id: number,
  valori: Partial<Pick<Esercizio, 'modello' | 'entratePrecedentiDichiarate' | 'primoEsercizio'>>,
) {
  await aggiorna(db, 'esercizi', id, valori);
  notificaModifica('esercizi');
}

/** Riapertura esplicita di un esercizio chiuso (va confermata dall'utente nell'interfaccia). */
export async function riapriEsercizio(db: Db, id: number) {
  const es = await leggiEsercizio(db, id);
  if (!es) throw new ErroreUtente('Esercizio inesistente');
  await db.execute("UPDATE esercizi SET stato = 'aperto', chiusoIl = NULL WHERE id = ?", [id]);
  await registra(db, 'Riapertura esercizio', es.nome);
  notificaModifica('esercizi');
}

export { nomeEsercizio };

// ---------- conti finanziari

export async function elencoConti(db: Db, soloAttivi = false): Promise<Conto[]> {
  const r = await db.select<Record<string, unknown>>(
    `SELECT * FROM conti ${soloAttivi ? 'WHERE attivo = 1' : ''} ORDER BY ordine, id`,
  );
  return r.map((x) => conBooleani<Conto>(x, ['attivo']));
}

export async function creaConto(
  db: Db,
  c: Omit<Conto, 'id' | 'ordine' | 'attivo'> & { saldoIniziale?: number; esercizioId?: number },
) {
  const ordine = (await db.select<{ n: number }>('SELECT COALESCE(MAX(ordine), 0) + 1 AS n FROM conti'))[0].n;
  const id = await inserisci(db, 'conti', { nome: c.nome, tipo: c.tipo, iban: c.iban, attivo: 1, ordine });
  await db.execute(
    'INSERT OR IGNORE INTO saldi (contoId, esercizioId, iniziale) SELECT ?, id, 0 FROM esercizi',
    [id],
  );
  if (c.saldoIniziale && c.esercizioId) await impostaSaldoIniziale(db, id, c.esercizioId, c.saldoIniziale);
  notificaModifica('conti');
  return id;
}

export async function aggiornaConto(db: Db, id: number, valori: Partial<Omit<Conto, 'id'>>) {
  await aggiorna(db, 'conti', id, valori);
  notificaModifica('conti');
}

export async function saldiEsercizio(db: Db, esercizioId: number) {
  return db.select<{ contoId: number; iniziale: number; dichiaratoFine: number | null }>(
    'SELECT contoId, iniziale, dichiaratoFine FROM saldi WHERE esercizioId = ?',
    [esercizioId],
  );
}

export async function impostaSaldoIniziale(db: Db, contoId: number, esercizioId: number, importo: number) {
  const es = await leggiEsercizio(db, esercizioId);
  assicuraModificabile(es ?? undefined);
  await db.execute(
    'INSERT INTO saldi (contoId, esercizioId, iniziale) VALUES (?, ?, ?) ON CONFLICT(contoId, esercizioId) DO UPDATE SET iniziale = excluded.iniziale',
    [contoId, esercizioId, importo],
  );
  notificaModifica('saldi');
}

export async function impostaSaldoDichiarato(
  db: Db,
  contoId: number,
  esercizioId: number,
  importo: number | null,
) {
  await db.execute(
    'INSERT INTO saldi (contoId, esercizioId, iniziale, dichiaratoFine) VALUES (?, ?, 0, ?) ON CONFLICT(contoId, esercizioId) DO UPDATE SET dichiaratoFine = excluded.dichiaratoFine',
    [contoId, esercizioId, importo],
  );
  notificaModifica('saldi');
}

// ---------- categorie (piano dei conti)

export async function elencoCategorie(db: Db): Promise<Categoria[]> {
  const r = await db.select<Record<string, unknown>>(
    'SELECT * FROM categorie ORDER BY tipo DESC, ordine, nome',
  );
  return r.map((x) => conBooleani<Categoria>(x, ['attiva']));
}

export async function installaPianoPredefinito(db: Db) {
  const n = (await db.select<{ n: number }>('SELECT COUNT(*) AS n FROM categorie'))[0].n;
  if (n > 0) return;
  await db.batch(
    PIANO_DEI_CONTI_PREDEFINITO.map((c, i) => ({
      sql: 'INSERT INTO categorie (nome, tipo, voceD, icona, paroleChiave, attiva, ordine, ruolo) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
      params: [c.nome, c.tipo, c.voceD, c.icona, c.paroleChiave, i, c.ruolo],
    })),
  );
  notificaModifica('categorie');
}

export async function creaCategoria(db: Db, c: Omit<Categoria, 'id' | 'ordine' | 'attiva' | 'ruolo'>) {
  const voce = VOCI_D_PER_CODICE.get(c.voceD);
  if (!voce || (voce.lato === 'entrate') !== (c.tipo === 'entrata')) {
    throw new ErroreUtente('Scegli una voce del rendiconto coerente con il tipo della categoria.');
  }
  const ordine = (
    await db.select<{ n: number }>('SELECT COALESCE(MAX(ordine), 0) + 1 AS n FROM categorie')
  )[0].n;
  const id = await inserisci(db, 'categorie', { ...c, attiva: 1, ordine, ruolo: null });
  notificaModifica('categorie');
  return id;
}

export async function aggiornaCategoria(db: Db, id: number, valori: Partial<Omit<Categoria, 'id'>>) {
  if (valori.voceD !== undefined || valori.tipo !== undefined) {
    const attuale = (
      await db.select<{ voceD: string; tipo: string }>('SELECT voceD, tipo FROM categorie WHERE id = ?', [id])
    )[0];
    if (!attuale) throw new ErroreUtente('Categoria inesistente.');
    const tipo = valori.tipo ?? attuale.tipo;
    const voce = VOCI_D_PER_CODICE.get(valori.voceD ?? attuale.voceD);
    if (!voce) throw new ErroreUtente('Voce del rendiconto inesistente.');
    if ((voce.lato === 'entrate') !== (tipo === 'entrata')) {
      throw new ErroreUtente(
        `La voce scelta è tra le ${voce.lato}: non è adatta a una categoria di ${tipo}.`,
      );
    }
    const uso = (
      await db.select<{ tutti: number; chiusi: number }>(
        `SELECT COUNT(*) AS tutti, COALESCE(SUM(CASE WHEN e.stato = 'chiuso' THEN 1 ELSE 0 END), 0) AS chiusi
           FROM movimenti m JOIN esercizi e ON e.id = m.esercizioId WHERE m.categoriaId = ?`,
        [id],
      )
    )[0];
    // un'uscita non può diventare un'entrata (o viceversa): i movimenti già registrati cambierebbero di segno
    if (valori.tipo !== undefined && valori.tipo !== attuale.tipo && uso.tutti > 0) {
      throw new ErroreUtente(
        `Questa categoria è usata da ${uso.tutti} movimenti: non puoi trasformarla da ${attuale.tipo} a ${valori.tipo}. Crea una nuova categoria.`,
      );
    }
    // cambiare voce cambierebbe rendiconti già approvati
    if (valori.voceD !== undefined && valori.voceD !== attuale.voceD && uso.chiusi > 0) {
      throw new ErroreUtente(
        'Questa categoria è usata in esercizi chiusi: cambiarne la voce modificherebbe rendiconti già approvati. Crea una nuova categoria.',
      );
    }
  }
  await aggiorna(db, 'categorie', id, valori);
  notificaModifica('categorie');
}

export async function usoCategorie(db: Db): Promise<Map<number, number>> {
  const r = await db.select<{ categoriaId: number; n: number }>(
    'SELECT categoriaId, COUNT(*) AS n FROM movimenti WHERE categoriaId IS NOT NULL GROUP BY categoriaId',
  );
  return new Map(r.map((x) => [x.categoriaId, x.n]));
}
