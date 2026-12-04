// SPDX-License-Identifier: EUPL-1.2
/**
 * Verifica di un file di backup, prima di ripristinarlo. Usa sql.js anche nell'app desktop.
 *
 * Un backup può arrivare da terzi: oltre all'integrità fisica si controlla che lo schema sia
 * esattamente quello che le migrazioni producono per la versione dichiarata (niente trigger,
 * viste, colonne o vincoli in più), che le chiavi esterne siano coerenti e che i documenti
 * archiviati abbiano nomi e contenuti consentiti.
 */
import type { Database, SqlJsStatic } from 'sql.js';
import { APP_ID, DIMENSIONE_MASSIMA_BACKUP, haIntestazioneSqlite, type EsitoVerifica } from '@/domain/backup';
import { riferimentoAllegatoValido, verificaDocumento } from '@/domain/fileSicuri';
import { DIMENSIONE_MASSIMA_DOCUMENTO } from './repo/documenti';
import { caricaSqlJs } from './sqljs';
import { MIGRAZIONI, VERSIONE_SCHEMA } from './migrazioni';

/** Oggetti dello schema (tabelle, indici, trigger, viste) in forma confrontabile. */
function schemaDi(db: Database): Map<string, string> {
  const righe =
    db.exec(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, name",
    )[0]?.values ?? [];
  return new Map(
    righe.map((r) => [
      `${String(r[0])} ${String(r[1])}`,
      `${String(r[2])}|${String(r[3] ?? '')
        .replace(/\s+/g, ' ')
        .trim()}`,
    ]),
  );
}

const schemiDiRiferimento = new Map<number, Map<string, string>>();

/** Schema canonico di una versione: quello prodotto dalle migrazioni su un database vuoto. */
function schemaDiRiferimento(SQL: SqlJsStatic, versione: number): Map<string, string> {
  let s = schemiDiRiferimento.get(versione);
  if (!s) {
    const rif = new SQL.Database();
    try {
      // come versioneCorrente(): la tabella meta esiste prima della prima migrazione
      rif.exec('CREATE TABLE IF NOT EXISTS meta (chiave TEXT PRIMARY KEY, valore TEXT)');
      for (const m of MIGRAZIONI) if (m.versione <= versione) rif.exec(m.sql);
      s = schemaDi(rif);
    } finally {
      rif.close();
    }
    schemiDiRiferimento.set(versione, s);
  }
  return s;
}

function differenzeSchema(atteso: Map<string, string>, trovato: Map<string, string>): string[] {
  const diff: string[] = [];
  for (const [k, v] of trovato) {
    if (!atteso.has(k)) diff.push(`oggetto non previsto: ${k}`);
    else if (atteso.get(k) !== v) diff.push(`definizione diversa: ${k}`);
  }
  for (const k of atteso.keys()) if (!trovato.has(k)) diff.push(`oggetto mancante: ${k}`);
  return diff;
}

const tabellaEsiste = (db: Database, nome: string) =>
  !!db.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [nome])[0];

/**
 * `ripristino` (predefinito): tutti i controlli, per un file che sta per sostituire l'archivio.
 * `copia`: solo che il file sia una copia leggibile e integra dell'archivio. Si usa per verificare
 * il backup appena scritto dell'archivio attuale (anche quello di sicurezza prima di un ripristino):
 * un documento non più ammesso nell'archivio attuale non deve impedire di salvarlo né di ripristinare
 * un backup pulito.
 */
export type ScopoVerifica = 'ripristino' | 'copia';

export async function verificaBackup(
  bytes: Uint8Array,
  wasmUrl?: string,
  scopo: ScopoVerifica = 'ripristino',
): Promise<EsitoVerifica> {
  const errori: string[] = [];
  // limite per i file da ripristinare (possono venire da terzi); non per le copie dell'archivio attuale
  if (scopo === 'ripristino' && bytes.length > DIMENSIONE_MASSIMA_BACKUP) {
    return {
      valido: false,
      errori: [
        `Il file è troppo grande (${Math.round(bytes.length / 1048576)} MB): il limite per un backup è ${Math.round(DIMENSIONE_MASSIMA_BACKUP / 1048576)} MB.`,
      ],
    };
  }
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
    if (integrita.length !== 1 || integrita[0] !== 'ok') {
      errori.push(`Controllo di integrità fallito: ${integrita.slice(0, 3).join('; ')}`);
      return { valido: false, errori };
    }
    const meta = new Map(
      (db.exec('SELECT chiave, valore FROM meta')[0]?.values ?? []).map((v) => [String(v[0]), String(v[1])]),
    );
    if (meta.get('appId') !== APP_ID) errori.push('Il file non è stato creato da Terzo Gestionale.');
    const testoVersione = meta.get('versioneSchema') ?? '';
    const versione = /^\d{1,6}$/.test(testoVersione) ? Number(testoVersione) : NaN;
    if (versione > VERSIONE_SCHEMA)
      errori.push('Il backup è stato creato con una versione più recente del programma.');
    else if (!(versione >= 1)) errori.push('Il backup non indica una versione valida dello schema.');
    if (errori.length) return { valido: false, errori };

    const ente = db.exec('SELECT denominazione FROM ente WHERE id = 1')[0]?.values[0]?.[0];
    if (!ente) errori.push("Il backup non contiene i dati dell'ente.");
    if (scopo === 'copia')
      return {
        valido: errori.length === 0,
        errori,
        denominazione: ente ? String(ente) : undefined,
        versioneSchema: versione,
      };

    // schema esattamente uguale a quello delle migrazioni per la versione dichiarata
    const diff = differenzeSchema(schemaDiRiferimento(SQL, versione), schemaDi(db));
    if (diff.length) {
      errori.push(
        `La struttura del database non è quella di Terzo Gestionale (${diff.slice(0, 3).join('; ')}${diff.length > 3 ? '; …' : ''}).`,
      );
      return { valido: false, errori };
    }

    const fk = db.exec('PRAGMA foreign_key_check')[0]?.values ?? [];
    if (fk.length) errori.push(`Riferimenti tra i dati non coerenti (${fk.length}).`);

    // documenti archiviati: nome con estensione consentita e contenuto corrispondente
    if (tabellaEsiste(db, 'documenti')) {
      const stmt = db.prepare(
        'SELECT id, nomeFile, length(contenuto) AS n, substr(contenuto, 1, 65536) AS inizio FROM documenti',
      );
      try {
        let scartati = 0;
        while (stmt.step()) {
          const r = stmt.getAsObject();
          const inizio = r.inizio instanceof Uint8Array ? r.inizio : new Uint8Array();
          const esito = verificaDocumento(String(r.nomeFile ?? ''), inizio);
          if (!esito.valido || Number(r.n) > DIMENSIONE_MASSIMA_DOCUMENTO) {
            if (scartati++ < 3)
              errori.push(
                `Documento n. ${String(r.id)} non ammesso: ${esito.valido ? 'supera i 10 MB.' : esito.motivo}`,
              );
          }
        }
        if (scartati > 3) errori.push(`…e altri ${scartati - 3} documenti non ammessi.`);
      } finally {
        stmt.free();
      }
    }
    // allegati del vecchio tipo: solo nomi di file semplici con estensione consentita
    const allegati = db.exec('SELECT allegato FROM movimenti WHERE allegato IS NOT NULL')[0]?.values ?? [];
    const allegatiNonValidi = allegati.filter((v) => !riferimentoAllegatoValido(String(v[0]))).length;
    if (allegatiNonValidi)
      errori.push(`${allegatiNonValidi} allegati dei movimenti hanno un nome di file non consentito.`);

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
