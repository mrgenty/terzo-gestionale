// SPDX-License-Identifier: EUPL-1.2
/** Atomicità delle scritture: rollback in caso di errore, sia nell'adapter sql.js sia nel contratto con Tauri. */
import { vi } from 'vitest';
import { SqlJsDb } from './sqljs';
import { applicaMigrazioni, versioneCorrente, MIGRAZIONI, type Migrazione } from './migrazioni';
import { inlineParametri, letterale } from './db';

describe('batch atomico (sql.js)', () => {
  it('se una istruzione fallisce non viene applicata nessuna', async () => {
    const db = await SqlJsDb.crea();
    await db.script('CREATE TABLE t (id INTEGER PRIMARY KEY, v INTEGER CHECK (v > 0))');
    await expect(
      db.batch([
        { sql: 'INSERT INTO t (id, v) VALUES (?, ?)', params: [1, 10] },
        { sql: 'INSERT INTO t (id, v) VALUES (?, ?)', params: [2, -1] },
      ]),
    ).rejects.toThrow(/CHECK/);
    expect(await db.select('SELECT * FROM t')).toEqual([]);
    // il database resta utilizzabile: nessuna transazione rimasta aperta
    await db.batch([{ sql: 'INSERT INTO t (id, v) VALUES (?, ?)', params: [3, 5] }]);
    expect(await db.select('SELECT id FROM t')).toEqual([{ id: 3 }]);
  });

  it('una migrazione che fallisce non lascia schema a metà né cambia la versione', async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(db);
    const rotta: Migrazione = {
      versione: 999,
      descrizione: 'prova',
      sql: 'CREATE TABLE nuova (a); INSERT INTO tabella_inesistente VALUES (1);',
    };
    await expect(applicaMigrazioni(db, [...MIGRAZIONI, rotta])).rejects.toThrow();
    expect(await versioneCorrente(db)).toBe(MIGRAZIONI[MIGRAZIONI.length - 1].versione);
    expect(await db.select("SELECT name FROM sqlite_master WHERE name = 'nuova'")).toEqual([]);
  });
});

describe('contratto con il comando nativo esegui_transazione', () => {
  it('invia una sola chiamata con tutte le istruzioni e i parametri tipizzati', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    vi.doMock('@tauri-apps/api/core', () => ({ invoke }));
    vi.doMock('@tauri-apps/plugin-sql', () => ({
      default: {
        load: vi
          .fn()
          .mockResolvedValue({
            path: 'sqlite:C:\\dati\\ente.sqlite',
            execute: vi.fn(),
            select: vi.fn(),
            close: vi.fn(),
          }),
      },
    }));
    const { TauriDb } = await import('./tauri');
    const db = await TauriDb.apri('C:\\dati\\ente.sqlite');
    await db.batch([
      { sql: 'INSERT INTO t VALUES (?, ?, ?)', params: [1, true, null] },
      { sql: 'UPDATE t SET a = ?', params: ["l'apostrofo"] },
    ]);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('esegui_transazione', {
      db: 'sqlite:C:\\dati\\ente.sqlite',
      istruzioni: [
        { sql: 'INSERT INTO t VALUES (?, ?, ?)', params: [1, 1, null] },
        { sql: 'UPDATE t SET a = ?', params: ["l'apostrofo"] },
      ],
    });
    await db.close();
    await expect(db.select('SELECT 1')).rejects.toThrow(/chiuso/);
    vi.doUnmock('@tauri-apps/api/core');
    vi.doUnmock('@tauri-apps/plugin-sql');
  });
});

describe('letterali SQL (usati per VACUUM INTO)', () => {
  it('fanno escape degli apici e rifiutano parametri mancanti', () => {
    expect(letterale("C:\\Backup\\l'ente.sqlite")).toBe("'C:\\Backup\\l''ente.sqlite'");
    expect(inlineParametri("SELECT '?', ?", [1])).toBe("SELECT '?', 1");
    expect(() => inlineParametri('SELECT ?, ?', [1])).toThrow();
  });
});
