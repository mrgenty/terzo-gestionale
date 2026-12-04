// SPDX-License-Identifier: EUPL-1.2
/** Servizi del sistema operativo: due implementazioni (desktop Tauri e browser). */
import type { Db } from '@/data/db';
import { ErroreUtente } from '@/data/repo/comune';

/** Errore comune alle due piattaforme per un file oltre il limite consentito. */
export function erroreFileTroppoGrande(nome: string, dimensione: number, maxByte: number) {
  const mb = (n: number) => (n / 1048576).toLocaleString('it-IT', { maximumFractionDigits: 1 });
  return new ErroreUtente(`«${nome}» è troppo grande (${mb(dimensione)} MB): il limite è ${mb(maxByte)} MB.`);
}

export interface VoceEnte {
  id: string;
  denominazione: string;
  /** Percorso del file (desktop) o chiave (browser). */
  file: string;
  ultimoAccesso: string | null;
  protetto: boolean;
}

export interface FiltroFile {
  nome: string;
  estensioni: string[];
  /** Dimensione massima: un file più grande viene rifiutato prima di leggerlo. */
  maxByte?: number;
}

export interface FileLetto {
  nome: string;
  bytes: Uint8Array;
}

export interface InfoBackup {
  nome: string;
  percorso: string;
  dimensione: number | null;
}

export interface Piattaforma {
  tipo: 'desktop' | 'browser';
  /** Descrizione della posizione dei dati per l'utente. */
  descrizioneArchivio(): Promise<string>;

  // --- enti
  elencoEnti(): Promise<VoceEnte[]>;
  nuovoEnte(denominazione: string): Promise<VoceEnte>;
  aggiornaVoceEnte(id: string, patch: Partial<Omit<VoceEnte, 'id' | 'file'>>): Promise<void>;
  rimuoviEnte(id: string): Promise<void>;
  apriDb(voce: VoceEnte): Promise<Db>;
  /** Sostituisce il file dell'ente con i byte indicati (ripristino). Il Db va chiuso prima. */
  sostituisciDb(voce: VoceEnte, bytes: Uint8Array): Promise<void>;

  // --- file
  salvaFile(nomeSuggerito: string, bytes: Uint8Array, filtro?: FiltroFile): Promise<string | null>;
  apriFile(filtro?: FiltroFile): Promise<FileLetto | null>;
  scegliCartella(): Promise<string | null>;
  cartellaBackupPredefinita(): Promise<string>;

  // --- backup
  scriviBackup(db: Db, cartella: string, nomeFile: string): Promise<string>;
  elencoBackup(cartella: string): Promise<InfoBackup[]>;
  leggiFileBackup(percorso: string): Promise<Uint8Array>;
  eliminaFileBackup(percorso: string): Promise<void>;
  /** Copia coerente del database come byte (per esportazioni cifrate). */
  esportaBytes(db: Db): Promise<Uint8Array>;
  apriCartella(percorso: string): Promise<void>;

  // --- allegati
  salvaAllegato(voce: VoceEnte, file: FileLetto): Promise<string>;
  apriAllegato(voce: VoceEnte, riferimento: string): Promise<void>;
  /** Apre con il programma predefinito un file letto dall'archivio documentale. */
  apriFileTemporaneo(nome: string, bytes: Uint8Array, mime: string): Promise<void>;

  /** Registra una funzione da eseguire alla chiusura della finestra (backup automatico). */
  allaChiusura(fn: () => Promise<void>): void;
  /** URL del file WebAssembly di sql.js. */
  wasmUrl: string;
}
