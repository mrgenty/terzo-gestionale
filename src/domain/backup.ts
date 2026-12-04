// SPDX-License-Identifier: EUPL-1.2
/** Backup: nomi dei file, rotazione (ultimi N) e verifica di integrità. */

export const MAX_BACKUP_AUTOMATICI = 30;
export const ESTENSIONE_BACKUP = '.tgbak.sqlite';
/** Limite per un file di backup (in chiaro o cifrato): oltre, non viene nemmeno letto. */
export const DIMENSIONE_MASSIMA_BACKUP = 512 * 1024 * 1024;
/** Identificativo scritto nella tabella `meta` di ogni database dell'app. */
export const APP_ID = 'terzo-gestionale';

export type MotivoBackup = 'apertura' | 'chiusura' | 'manuale' | 'prima-ripristino' | 'prima-aggiornamento';

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'ente'
  );
}

/**
 * Identificativo dell'ente nei nomi dei file: è quello dell'elenco enti di questo computer
 * (`VoceEnte.id`), assegnato alla creazione e mai preso dal contenuto del database, quindi
 * non può essere scelto da un backup ripristinato.
 */
const idPerFile = (idEnte: string) => idEnte.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'ente';

/** "associazione-demo-aps_ente-m1abc2_2026-10-14_17-05-03_apertura.tgbak.sqlite" */
export function nomeFileBackup(nomeEnte: string, idEnte: string, quando: Date, motivo: MotivoBackup): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const ts = `${quando.getFullYear()}-${p(quando.getMonth() + 1)}-${p(quando.getDate())}_${p(quando.getHours())}-${p(quando.getMinutes())}-${p(quando.getSeconds())}`;
  return `${slug(nomeEnte)}_${idPerFile(idEnte)}_${ts}_${motivo}${ESTENSIONE_BACKUP}`;
}

const TS = '(\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2})';
const MOTIVI = '(apertura|chiusura|manuale|prima-ripristino|prima-aggiornamento)';
const RE_BACKUP = new RegExp(`^([a-z0-9-]+)_([a-z0-9-]+)_${TS}_${MOTIVI}\\.tgbak\\.sqlite$`);
/** Formato precedente, senza identificativo dell'ente: la proprietà del file è ambigua. */
const RE_BACKUP_VECCHIO = new RegExp(`^([^_]+)_${TS}_${MOTIVI}\\.tgbak\\.sqlite$`);

export function analizzaNomeBackup(
  nome: string,
): { ente: string; idEnte: string | null; timestamp: string; motivo: MotivoBackup } | null {
  const m = RE_BACKUP.exec(nome);
  if (m) return { ente: m[1], idEnte: m[2], timestamp: m[3], motivo: m[4] as MotivoBackup };
  const v = RE_BACKUP_VECCHIO.exec(nome);
  return v ? { ente: v[1], idEnte: null, timestamp: v[2], motivo: v[3] as MotivoBackup } : null;
}

/**
 * Rotazione: restituisce i file da eliminare per tenere solo gli ultimi `max` backup
 * AUTOMATICI dell'ente. La proprietà si decide solo dall'identificativo dell'ente, mai dalla
 * denominazione (che un backup ripristinato può scegliere). I backup manuali e quelli nel
 * vecchio formato senza identificativo non vengono mai eliminati.
 */
export function backupDaEliminare(
  nomiFile: readonly string[],
  idEnte: string,
  max = MAX_BACKUP_AUTOMATICI,
): string[] {
  const id = idPerFile(idEnte);
  const automatici = nomiFile
    .map((n) => ({ n, info: analizzaNomeBackup(n) }))
    .filter((x) => x.info?.idEnte === id && (x.info.motivo === 'apertura' || x.info.motivo === 'chiusura'))
    .sort((a, b) => b.info!.timestamp.localeCompare(a.info!.timestamp));
  return automatici.slice(max).map((x) => x.n);
}

export interface EsitoVerifica {
  valido: boolean;
  errori: string[];
  denominazione?: string;
  versioneSchema?: number;
}

/** Intestazione standard dei file SQLite ("SQLite format 3\0"). */
export function haIntestazioneSqlite(bytes: Uint8Array): boolean {
  const atteso = 'SQLite format 3\u0000';
  if (bytes.length < 100) return false;
  for (let i = 0; i < atteso.length; i++) if (bytes[i] !== atteso.charCodeAt(i)) return false;
  return true;
}
