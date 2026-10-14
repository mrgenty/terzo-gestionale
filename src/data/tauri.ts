// SPDX-License-Identifier: EUPL-1.2
/** Implementazione di Db con tauri-plugin-sql (SQLite su file, app desktop). */
import Database from '@tauri-apps/plugin-sql';
import { invoke } from '@tauri-apps/api/core';
import {
  Coda,
  letterale,
  normalizzaParametri,
  type Db,
  type EsitoScrittura,
  type Istruzione,
  type Parametro,
} from './db';

/** Errore per richieste arrivate dopo la chiusura del database (cambio ente, ripristino). */
export class DatabaseChiusoError extends Error {
  constructor() {
    super('Il database è stato chiuso');
    this.name = 'DatabaseChiusoError';
  }
}

export class TauriDb implements Db {
  readonly tipo = 'tauri' as const;
  private coda = new Coda();
  private chiuso = false;
  private constructor(private db: Database) {}

  /** `percorso` assoluto del file .sqlite. sqlx attiva già foreign_keys su ogni connessione del pool. */
  static async apri(percorso: string): Promise<TauriDb> {
    const db = await Database.load(`sqlite:${percorso}`);
    return new TauriDb(db);
  }

  private inCoda<T>(fn: () => Promise<T>): Promise<T> {
    if (this.chiuso) return Promise.reject(new DatabaseChiusoError());
    return this.coda.esegui(() => (this.chiuso ? Promise.reject(new DatabaseChiusoError()) : fn()));
  }

  select<T = Record<string, unknown>>(sql: string, params?: Parametro[]): Promise<T[]> {
    return this.inCoda(() => this.db.select<T[]>(sql, normalizzaParametri(params) as unknown[]));
  }

  execute(sql: string, params?: Parametro[]): Promise<EsitoScrittura> {
    return this.inCoda(async () => {
      const r = await this.db.execute(sql, normalizzaParametri(params) as unknown[]);
      return { rowsAffected: r.rowsAffected, lastInsertId: Number(r.lastInsertId ?? 0) };
    });
  }

  /**
   * Transazione vera su un'unica connessione, tramite il comando nativo `esegui_transazione`
   * (src-tauri/src/lib.rs): se un'istruzione fallisce sqlx annulla tutto. Il plugin da solo
   * non lo garantisce, perché ogni chiamata può usare una connessione diversa del pool.
   */
  batch(istruzioni: Istruzione[]): Promise<void> {
    if (!istruzioni.length) return Promise.resolve();
    return this.inCoda(async () => {
      await invoke('esegui_transazione', {
        db: this.db.path,
        istruzioni: istruzioni.map((i) => ({ sql: i.sql, params: normalizzaParametri(i.params) })),
      });
    });
  }

  /** Script senza parametri (anche più istruzioni), eseguito in transazione. */
  script(sql: string): Promise<void> {
    return this.batch([{ sql }]);
  }

  /** Copia coerente del database con VACUUM INTO (anche mentre è aperto). */
  esporta(percorso?: string): Promise<null> {
    if (!percorso) throw new Error('Percorso di destinazione mancante');
    return this.inCoda(async () => {
      await this.db.execute(`VACUUM INTO ${letterale(percorso)}`);
      return null;
    });
  }

  close(): Promise<void> {
    return this.coda.esegui(async () => {
      if (this.chiuso) return;
      this.chiuso = true;
      await this.db.close();
    });
  }
}
