// SPDX-License-Identifier: EUPL-1.2
/** Implementazione di Db con tauri-plugin-sql (SQLite su file, app desktop). */
import Database from '@tauri-apps/plugin-sql';
import {
  Coda,
  inlineParametri,
  normalizzaParametri,
  type Db,
  type EsitoScrittura,
  type Istruzione,
  type Parametro,
} from './db';

export class TauriDb implements Db {
  readonly tipo = 'tauri' as const;
  private coda = new Coda();
  private constructor(private db: Database) {}

  /** `percorso` assoluto del file .sqlite. */
  static async apri(percorso: string): Promise<TauriDb> {
    const db = await Database.load(`sqlite:${percorso}`);
    const t = new TauriDb(db);
    await db.execute('PRAGMA foreign_keys = ON');
    return t;
  }

  select<T = Record<string, unknown>>(sql: string, params?: Parametro[]): Promise<T[]> {
    return this.coda.esegui(() => this.db.select<T[]>(sql, normalizzaParametri(params) as unknown[]));
  }

  execute(sql: string, params?: Parametro[]): Promise<EsitoScrittura> {
    return this.coda.esegui(async () => {
      const r = await this.db.execute(sql, normalizzaParametri(params) as unknown[]);
      return { rowsAffected: r.rowsAffected, lastInsertId: Number(r.lastInsertId ?? 0) };
    });
  }

  /**
   * Il plugin usa un pool di connessioni: BEGIN e COMMIT inviati separatamente potrebbero
   * finire su connessioni diverse. Per avere atomicità inviamo un unico script con i valori
   * già inseriti come letterali SQL (escape sicuro in `letterale`).
   */
  batch(istruzioni: Istruzione[]): Promise<void> {
    if (!istruzioni.length) return Promise.resolve();
    const corpo = istruzioni
      .map((i) => inlineParametri(i.sql, i.params).trim().replace(/;$/, ''))
      .join(';\n');
    return this.coda.esegui(async () => {
      try {
        await this.db.execute(`BEGIN IMMEDIATE;\n${corpo};\nCOMMIT;`);
      } catch (e) {
        // se lo script si è interrotto a metà, annulla la transazione rimasta aperta
        await this.db.execute('ROLLBACK').catch(() => undefined);
        throw e;
      }
    });
  }

  script(sql: string): Promise<void> {
    return this.coda.esegui(async () => {
      await this.db.execute(sql);
    });
  }

  /** Copia coerente del database con VACUUM INTO (anche mentre è aperto). */
  esporta(percorso?: string): Promise<null> {
    if (!percorso) throw new Error('Percorso di destinazione mancante');
    return this.coda.esegui(async () => {
      await this.db.execute(`VACUUM INTO ${inlineParametri('?', [percorso])}`);
      return null;
    });
  }

  close(): Promise<void> {
    return this.coda.esegui(async () => {
      await this.db.close();
    });
  }
}
