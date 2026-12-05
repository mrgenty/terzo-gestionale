// SPDX-License-Identifier: EUPL-1.2
/** Utilità comuni ai repository. */
import type { Db, Istruzione, Parametro } from '../db';

type Ascoltatore = (tabelle: string[]) => void;
const ascoltatori = new Set<Ascoltatore>();

/** Le viste si iscrivono per ricaricare i dati dopo una modifica. */
export function iscriviModifiche(fn: Ascoltatore): () => void {
  ascoltatori.add(fn);
  return () => ascoltatori.delete(fn);
}

/** Modifica che riguarda solo questo PC (per esempio il registro dell'ultimo backup). */
export const MODIFICA_SOLO_LOCALE = 'solo-locale';

export function notificaModifica(...tabelle: string[]) {
  for (const a of ascoltatori) a(tabelle);
}

export const bool = (v: unknown) => v === 1 || v === true || v === '1';

/** Converte le colonne booleane (0/1) di una riga. */
export function conBooleani<T>(riga: Record<string, unknown>, campi: string[]): T {
  const out: Record<string, unknown> = { ...riga };
  for (const c of campi) out[c] = bool(riga[c]);
  return out as T;
}

export async function prossimoId(db: Db, tabella: string): Promise<number> {
  const r = await db.select<{ n: number }>(`SELECT COALESCE(MAX(id), 0) + 1 AS n FROM ${tabella}`);
  return Number(r[0].n);
}

/**
 * Nomi di tabelle e colonne finiscono nel testo SQL (non possono essere parametri): si accettano
 * solo identificatori semplici. Le chiavi possono venire da righe lette dal database (Annulla).
 */
function identificatore(nome: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(nome)) throw new Error(`Nome SQL non valido: ${nome}`);
  return nome;
}

/** INSERT con colonne dai campi dell'oggetto. */
export function istruzioneInsert(tabella: string, valori: Record<string, Parametro | undefined>): Istruzione {
  identificatore(tabella);
  const chiavi = Object.keys(valori)
    .filter((k) => valori[k] !== undefined)
    .map(identificatore);
  return {
    sql: `INSERT INTO ${tabella} (${chiavi.join(', ')}) VALUES (${chiavi.map(() => '?').join(', ')})`,
    params: chiavi.map((k) => valori[k] as Parametro),
  };
}

export function istruzioneUpdate(
  tabella: string,
  id: number,
  valori: Record<string, Parametro | undefined>,
): Istruzione {
  identificatore(tabella);
  const chiavi = Object.keys(valori)
    .filter((k) => valori[k] !== undefined && k !== 'id')
    .map(identificatore);
  return {
    sql: `UPDATE ${tabella} SET ${chiavi.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    params: [...chiavi.map((k) => valori[k] as Parametro), id],
  };
}

export async function inserisci(
  db: Db,
  tabella: string,
  valori: Record<string, Parametro | undefined>,
): Promise<number> {
  const i = istruzioneInsert(tabella, valori);
  const r = await db.execute(i.sql, i.params);
  return r.lastInsertId;
}

export async function aggiorna(
  db: Db,
  tabella: string,
  id: number,
  valori: Record<string, Parametro | undefined>,
) {
  const i = istruzioneUpdate(tabella, id, valori);
  await db.execute(i.sql, i.params);
}

/** Registro delle operazioni importanti (chiusure, riaperture, ripristini, anonimizzazioni). */
export async function registra(db: Db, azione: string, dettaglio?: string) {
  await db.execute('INSERT INTO registro (azione, dettaglio) VALUES (?, ?)', [azione, dettaglio ?? null]);
}

/** Copia di righe per poterle ripristinare con "Annulla". */
export interface Istantanea {
  tabella: string;
  righe: Record<string, Parametro>[];
}

export async function istantanea(
  db: Db,
  tabella: string,
  where: string,
  params: Parametro[],
): Promise<Istantanea> {
  const righe = await db.select<Record<string, Parametro>>(`SELECT * FROM ${tabella} WHERE ${where}`, params);
  return { tabella, righe };
}

export function istruzioniRipristino(ist: Istantanea[]): Istruzione[] {
  return ist.flatMap((i) => i.righe.map((r) => istruzioneInsert(i.tabella, r)));
}

export class ErroreUtente extends Error {
  constructor(messaggio: string) {
    super(messaggio);
    this.name = 'ErroreUtente';
  }
}
