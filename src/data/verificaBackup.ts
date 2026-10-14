// SPDX-License-Identifier: EUPL-1.2
/** Verifica di integrità di un file di backup, prima di ripristinarlo. Usa sql.js anche nell'app desktop. */
import { APP_ID, haIntestazioneSqlite, type EsitoVerifica } from '@/domain/backup';
import { caricaSqlJs } from './sqljs';
import { VERSIONE_SCHEMA } from './migrazioni';

export async function verificaBackup(bytes: Uint8Array, wasmUrl?: string): Promise<EsitoVerifica> {
  const errori: string[] = [];
  if (!haIntestazioneSqlite(bytes)) {
    return {
      valido: false,
      errori: ['Il file non è un database SQLite: forse non è un backup di Terzo Gestionale.'],
    };
  }
  const SQL = await caricaSqlJs(wasmUrl);
  let db;
  try {
    db = new SQL.Database(bytes);
  } catch {
    return { valido: false, errori: ['Il file è danneggiato e non può essere aperto.'] };
  }
  try {
    const integrita = db.exec('PRAGMA integrity_check')[0]?.values.map((v) => String(v[0])) ?? [];
    if (integrita.length !== 1 || integrita[0] !== 'ok')
      errori.push(`Controllo di integrità fallito: ${integrita.slice(0, 3).join('; ')}`);
    const meta = new Map(
      (db.exec('SELECT chiave, valore FROM meta')[0]?.values ?? []).map((v) => [String(v[0]), String(v[1])]),
    );
    if (meta.get('appId') !== APP_ID) errori.push('Il file non è stato creato da Terzo Gestionale.');
    const versione = Number(meta.get('versioneSchema') ?? 0);
    if (versione > VERSIONE_SCHEMA)
      errori.push('Il backup è stato creato con una versione più recente del programma.');
    const ente = db.exec('SELECT denominazione FROM ente WHERE id = 1')[0]?.values[0]?.[0];
    if (!ente) errori.push("Il backup non contiene i dati dell'ente.");
    return {
      valido: errori.length === 0,
      errori,
      denominazione: ente ? String(ente) : undefined,
      versioneSchema: versione,
    };
  } catch (e) {
    return {
      valido: false,
      errori: [...errori, `Il file non ha la struttura attesa (${(e as Error).message}).`],
    };
  } finally {
    db.close();
  }
}
