// SPDX-License-Identifier: EUPL-1.2
/**
 * Piattaforma browser (sviluppo e screenshot): i database degli enti vivono in memoria con sql.js
 * e vengono salvati in IndexedDB; i file si scaricano, i backup restano in IndexedDB.
 */
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { SqlJsDb } from '@/data/sqljs';
import type { Db } from '@/data/db';
import {
  erroreFileTroppoGrande,
  type FileLetto,
  type FiltroFile,
  type InfoBackup,
  type Piattaforma,
  type VoceEnte,
} from './tipi';

const NOME_DB = 'terzo-gestionale';
const STORE = 'kv';

function apriIdb(): Promise<IDBDatabase> {
  return new Promise((ok, ko) => {
    const r = indexedDB.open(NOME_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

async function op<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const idb = await apriIdb();
  return new Promise((ok, ko) => {
    const tx = idb.transaction(STORE, modo);
    const r = fn(tx.objectStore(STORE));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = () => ko(tx.error);
  });
}

const leggi = <T>(k: string) => op<T | undefined>('readonly', (s) => s.get(k) as IDBRequest<T | undefined>);
const scrivi = (k: string, v: unknown) => op('readwrite', (s) => s.put(v, k));
const cancella = (k: string) => op('readwrite', (s) => s.delete(k));
const chiavi = () => op<IDBValidKey[]>('readonly', (s) => s.getAllKeys());

function scarica(nome: string, bytes: Uint8Array, tipo = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  json: 'application/json',
  csv: 'text/csv',
};

export function creaPiattaformaBrowser(): Piattaforma {
  const timer = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    tipo: 'browser',
    wasmUrl,
    async descrizioneArchivio() {
      return 'Archivio del browser (IndexedDB): modalità di prova, i dati restano solo in questo browser.';
    },
    async elencoEnti() {
      return (await leggi<VoceEnte[]>('enti')) ?? [];
    },
    async nuovoEnte(denominazione) {
      const enti = (await leggi<VoceEnte[]>('enti')) ?? [];
      const id = `ente-${Date.now().toString(36)}`;
      const voce: VoceEnte = { id, denominazione, file: `db:${id}`, ultimoAccesso: null, protetto: false };
      await scrivi('enti', [...enti, voce]);
      return voce;
    },
    async aggiornaVoceEnte(id, patch) {
      const enti = (await leggi<VoceEnte[]>('enti')) ?? [];
      await scrivi(
        'enti',
        enti.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      );
    },
    async rimuoviEnte(id) {
      const enti = (await leggi<VoceEnte[]>('enti')) ?? [];
      await scrivi(
        'enti',
        enti.filter((e) => e.id !== id),
      );
      await cancella(`db:${id}`);
    },
    async apriDb(voce): Promise<Db> {
      const bytes = await leggi<Uint8Array>(voce.file);
      const db = await SqlJsDb.crea(bytes, wasmUrl);
      db.onModifica = () => {
        clearTimeout(timer.get(voce.id));
        timer.set(
          voce.id,
          setTimeout(async () => {
            try {
              await scrivi(voce.file, await db.esporta());
            } catch {
              // database già chiuso (cambio ente o ripristino): niente da salvare
            }
          }, 400),
        );
      };
      return db;
    },
    async sostituisciDb(voce, bytes) {
      await scrivi(voce.file, bytes);
    },
    async salvaFile(nome, bytes) {
      const est = nome.split('.').pop() ?? '';
      scarica(nome, bytes, MIME[est]);
      return nome;
    },
    apriFile(filtro?: FiltroFile): Promise<FileLetto | null> {
      return new Promise((ok, ko) => {
        const input = document.createElement('input');
        input.type = 'file';
        if (filtro) input.accept = filtro.estensioni.map((e) => `.${e}`).join(',');
        input.onchange = async () => {
          const f = input.files?.[0];
          if (!f) return ok(null);
          if (filtro?.maxByte != null && f.size > filtro.maxByte)
            return ko(erroreFileTroppoGrande(f.name, f.size, filtro.maxByte));
          ok({ nome: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
        };
        input.oncancel = () => ok(null);
        input.click();
      });
    },
    async scegliCartella() {
      return 'browser://backup';
    },
    async cartellaBackupPredefinita() {
      return 'browser://backup';
    },
    async scriviBackup(db, cartella, nomeFile) {
      const percorso = `${cartella}/${nomeFile}`;
      await scrivi(`file:${percorso}`, await db.esporta());
      return percorso;
    },
    async elencoBackup(cartella): Promise<InfoBackup[]> {
      const k = (await chiavi()).map(String).filter((x) => x.startsWith(`file:${cartella}/`));
      return k.map((x) => ({ percorso: x.slice(5), nome: x.slice(cartella.length + 6), dimensione: null }));
    },
    async leggiFileBackup(percorso) {
      const b = await leggi<Uint8Array>(`file:${percorso}`);
      if (!b) throw new Error('File di backup non trovato');
      return b;
    },
    async esportaBytes(db) {
      return (await db.esporta())!;
    },
    async eliminaFileBackup(percorso) {
      await cancella(`file:${percorso}`);
    },
    async apriCartella() {
      // nel browser non c'è una cartella da aprire
    },
    async salvaAllegato(voce, file) {
      const rif = `${Date.now()}-${file.nome}`;
      await scrivi(`allegato:${voce.id}:${rif}`, file.bytes);
      return rif;
    },
    async apriAllegato(voce, riferimento) {
      const b = await leggi<Uint8Array>(`allegato:${voce.id}:${riferimento}`);
      if (!b) return;
      const est = riferimento.split('.').pop()?.toLowerCase() ?? '';
      const tipo =
        est === 'pdf'
          ? 'application/pdf'
          : ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(est)
            ? `image/${est === 'jpg' ? 'jpeg' : est}`
            : 'application/octet-stream';
      window.open(URL.createObjectURL(new Blob([b as BlobPart], { type: tipo })), '_blank');
    },
    async apriFileTemporaneo(_nome, bytes, mime) {
      window.open(URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })), '_blank');
    },
    allaChiusura(fn) {
      window.addEventListener('pagehide', () => void fn());
    },
  };
}
