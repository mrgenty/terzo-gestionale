// SPDX-License-Identifier: EUPL-1.2
/** Backup: nomi dei file, rotazione (ultimi N) e verifica di integrità. */

export const MAX_BACKUP_AUTOMATICI = 30;
export const ESTENSIONE_BACKUP = '.tgbak.sqlite';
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

/** "associazione-demo-aps_2026-10-14_17-05-03_apertura.tgbak.sqlite" */
export function nomeFileBackup(nomeEnte: string, quando: Date, motivo: MotivoBackup): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const ts = `${quando.getFullYear()}-${p(quando.getMonth() + 1)}-${p(quando.getDate())}_${p(quando.getHours())}-${p(quando.getMinutes())}-${p(quando.getSeconds())}`;
  return `${slug(nomeEnte)}_${ts}_${motivo}${ESTENSIONE_BACKUP}`;
}

const RE_BACKUP =
  /^(.+)_(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})_(apertura|chiusura|manuale|prima-ripristino|prima-aggiornamento)\.tgbak\.sqlite$/;

export function analizzaNomeBackup(
  nome: string,
): { ente: string; timestamp: string; motivo: MotivoBackup } | null {
  const m = RE_BACKUP.exec(nome);
  return m ? { ente: m[1], timestamp: m[2], motivo: m[3] as MotivoBackup } : null;
}

/**
 * Rotazione: restituisce i file da eliminare per tenere solo gli ultimi `max` backup
 * AUTOMATICI dell'ente. I backup manuali non vengono mai eliminati.
 */
export function backupDaEliminare(
  nomiFile: readonly string[],
  nomeEnte: string,
  max = MAX_BACKUP_AUTOMATICI,
): string[] {
  const s = slug(nomeEnte);
  const automatici = nomiFile
    .map((n) => ({ n, info: analizzaNomeBackup(n) }))
    .filter(
      (x) => x.info && x.info.ente === s && (x.info.motivo === 'apertura' || x.info.motivo === 'chiusura'),
    )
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
