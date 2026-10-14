// SPDX-License-Identifier: EUPL-1.2
/** Implementazione di Db con sql.js (SQLite compilato in WebAssembly, in memoria). */
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import {
  Coda,
  normalizzaParametri,
  type Db,
  type EsitoScrittura,
  type Istruzione,
  type Parametro,
} from './db';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

/** Carica sql.js una sola volta. Nel browser serve l'URL del file .wasm. */
export function caricaSqlJs(wasmUrl?: string): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  }
  return sqlJsPromise;
}

export class SqlJsDb implements Db {
  readonly tipo = 'sqljs' as const;
  private coda = new Coda();
  private db: Database;
  /** Chiamata dopo ogni scrittura (il browser la usa per salvare su IndexedDB). */
  onModifica?: () => void;

  constructor(db: Database) {
    this.db = db;
    this.db.run('PRAGMA foreign_keys = ON');
  }

  static async crea(bytes?: Uint8Array, wasmUrl?: string): Promise<SqlJsDb> {
    const SQL = await caricaSqlJs(wasmUrl);
    return new SqlJsDb(bytes ? new SQL.Database(bytes) : new SQL.Database());
  }

  private selectSync<T>(sql: string, params?: Parametro[]): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(normalizzaParametri(params));
      const out: T[] = [];
      while (stmt.step()) out.push(stmt.getAsObject() as T);
      return out;
    } finally {
      stmt.free();
    }
  }

  private executeSync(sql: string, params?: Parametro[]): EsitoScrittura {
    this.db.run(sql, normalizzaParametri(params));
    const rowsAffected = this.db.getRowsModified();
    const r = this.db.exec('SELECT last_insert_rowid()');
    return { rowsAffected, lastInsertId: Number(r[0]?.values[0]?.[0] ?? 0) };
  }

  select<T = Record<string, unknown>>(sql: string, params?: Parametro[]): Promise<T[]> {
    return this.coda.esegui(async () => this.selectSync<T>(sql, params));
  }

  execute(sql: string, params?: Parametro[]): Promise<EsitoScrittura> {
    return this.coda.esegui(async () => {
      const r = this.executeSync(sql, params);
      this.onModifica?.();
      return r;
    });
  }

  batch(istruzioni: Istruzione[]): Promise<void> {
    return this.coda.esegui(async () => {
      this.db.run('BEGIN');
      try {
        for (const i of istruzioni) {
          // senza parametri può essere uno script con più istruzioni (migrazioni)
          if (i.params?.length) this.db.run(i.sql, normalizzaParametri(i.params));
          else this.db.exec(i.sql);
        }
        this.db.run('COMMIT');
      } catch (e) {
        this.db.run('ROLLBACK');
        throw e;
      }
      this.onModifica?.();
    });
  }

  script(sql: string): Promise<void> {
    return this.coda.esegui(async () => {
      this.db.exec(sql);
      this.onModifica?.();
    });
  }

  esporta(): Promise<Uint8Array> {
    return this.coda.esegui(async () => this.db.export());
  }

  close(): Promise<void> {
    return this.coda.esegui(async () => this.db.close());
  }
}
