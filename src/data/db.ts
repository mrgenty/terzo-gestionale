// SPDX-License-Identifier: EUPL-1.2
/**
 * Interfaccia di accesso al database. Due implementazioni:
 * - TauriDb (tauri-plugin-sql) per l'app desktop;
 * - SqlJsDb (sql.js, SQLite in memoria) per i test e per il frontend nel browser.
 * I repository (src/data/repo) dipendono solo da questa interfaccia.
 */

export type Parametro = string | number | null | boolean | Uint8Array;

export interface Istruzione {
  sql: string;
  params?: Parametro[];
}

export interface EsitoScrittura {
  rowsAffected: number;
  lastInsertId: number;
}

export interface Db {
  readonly tipo: 'tauri' | 'sqljs';
  select<T = Record<string, unknown>>(sql: string, params?: Parametro[]): Promise<T[]>;
  execute(sql: string, params?: Parametro[]): Promise<EsitoScrittura>;
  /** Esegue più istruzioni in modo atomico (tutte o nessuna). */
  batch(istruzioni: Istruzione[]): Promise<void>;
  /** Esegue uno script SQL senza parametri (migrazioni). */
  script(sql: string): Promise<void>;
  /** Copia coerente del database in un file (solo desktop) o in memoria. */
  esporta(percorso?: string): Promise<Uint8Array | null>;
  close(): Promise<void>;
}

/** Converte i parametri nei tipi accettati da SQLite (i booleani diventano 0/1). */
export function normalizzaParametri(params: Parametro[] = []): (string | number | null | Uint8Array)[] {
  return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p === undefined ? null : p));
}

/** Rappresentazione letterale SQL sicura di un valore (usata solo per i batch atomici su Tauri). */
export function letterale(v: Parametro): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('Numero non valido nei parametri SQL');
    return String(v);
  }
  if (v instanceof Uint8Array) {
    let hex = '';
    for (const b of v) hex += b.toString(16).padStart(2, '0');
    return `X'${hex}'`;
  }
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** Sostituisce i segnaposto "?" con i valori letterali, ignorando i "?" dentro stringhe SQL. */
export function inlineParametri(sql: string, params: Parametro[] = []): string {
  let i = 0;
  let out = '';
  let inStringa = false;
  for (const ch of sql) {
    if (ch === "'") inStringa = !inStringa;
    if (ch === '?' && !inStringa) {
      if (i >= params.length) throw new Error('Parametri SQL insufficienti');
      out += letterale(params[i++]);
    } else out += ch;
  }
  if (i !== params.length) throw new Error('Troppi parametri SQL');
  return out;
}

/** Serializza le operazioni: un solo comando alla volta verso il database. */
export class Coda {
  private ultima: Promise<unknown> = Promise.resolve();
  esegui<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.ultima.then(fn, fn);
    this.ultima = p.catch(() => undefined);
    return p;
  }
}
