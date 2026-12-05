// SPDX-License-Identifier: EUPL-1.2
/**
 * Piattaforma desktop (Tauri): un file .sqlite per ente nella cartella dati dell'app,
 * dialoghi nativi, backup con VACUUM INTO, allegati copiati nella cartella dell'ente.
 */
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { appConfigDir, documentDir, join } from '@tauri-apps/api/path';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  exists,
  mkdir,
  readDir,
  readFile,
  readTextFile,
  remove,
  stat,
  writeFile,
  writeTextFile,
} from '@tauri-apps/plugin-fs';
import { openPath } from '@tauri-apps/plugin-opener';
import { TauriDb } from '@/data/tauri';
import { ErroreUtente } from '@/data/repo/comune';
import { ESTENSIONE_BACKUP } from '@/domain/backup';
import { nomeFileSicuro, riferimentoAllegatoValido, verificaDocumento } from '@/domain/fileSicuri';
import {
  erroreFileTroppoGrande,
  type FileLetto,
  type InfoBackup,
  type Piattaforma,
  type VoceEnte,
} from './tipi';

async function cartellaEnti() {
  const dir = await join(await appConfigDir(), 'enti');
  if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  return dir;
}

async function fileRegistro() {
  return join(await appConfigDir(), 'enti.json');
}

async function leggiRegistro(): Promise<VoceEnte[]> {
  const f = await fileRegistro();
  if (!(await exists(f))) return [];
  try {
    return JSON.parse(await readTextFile(f)) as VoceEnte[];
  } catch {
    return [];
  }
}

async function scriviRegistro(enti: VoceEnte[]) {
  await writeTextFile(await fileRegistro(), JSON.stringify(enti, null, 2));
}

const nomeDaPercorso = (p: string) => p.split(/[\\/]/).pop() ?? p;

export function creaPiattaformaDesktop(): Piattaforma {
  let chiusuraInCorso = false;
  return {
    tipo: 'desktop',
    wasmUrl,
    async descrizioneArchivio() {
      return await cartellaEnti();
    },
    elencoEnti: leggiRegistro,
    async nuovoEnte(denominazione) {
      const enti = await leggiRegistro();
      const id = `ente-${Date.now().toString(36)}`;
      const file = await join(await cartellaEnti(), `${id}.sqlite`);
      const voce: VoceEnte = { id, denominazione, file, ultimoAccesso: null, protetto: false };
      await scriviRegistro([...enti, voce]);
      return voce;
    },
    async aggiornaVoceEnte(id, patch) {
      const enti = await leggiRegistro();
      await scriviRegistro(enti.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    },
    async rimuoviEnte(id) {
      // toglie l'ente dall'elenco senza cancellare il file (si può sempre recuperare)
      const enti = await leggiRegistro();
      await scriviRegistro(enti.filter((e) => e.id !== id));
    },
    apriDb: (voce) => TauriDb.apri(voce.file),
    async sostituisciDb(voce, bytes) {
      for (const suff of ['-wal', '-shm']) {
        if (await exists(voce.file + suff)) await remove(voce.file + suff);
      }
      await writeFile(voce.file, bytes);
    },
    async salvaFile(nomeSuggerito, bytes, filtro) {
      const base = await documentDir().catch(() => appConfigDir());
      const percorso = await save({
        defaultPath: await join(base, nomeSuggerito),
        filters: filtro ? [{ name: filtro.nome, extensions: filtro.estensioni }] : undefined,
      });
      if (!percorso) return null;
      await writeFile(percorso, bytes);
      return percorso;
    },
    async apriFile(filtro): Promise<FileLetto | null> {
      const p = await open({
        multiple: false,
        directory: false,
        filters: filtro ? [{ name: filtro.nome, extensions: filtro.estensioni }] : undefined,
      });
      if (!p || Array.isArray(p)) return null;
      const nome = nomeDaPercorso(p);
      // dimensione controllata prima di leggere il file in memoria
      if (filtro?.maxByte != null) {
        const { size } = await stat(p);
        if (size > filtro.maxByte) throw erroreFileTroppoGrande(nome, size, filtro.maxByte);
      }
      return { nome, bytes: await readFile(p) };
    },
    async scegliCartella() {
      const p = await open({ directory: true, multiple: false, recursive: true });
      return typeof p === 'string' ? p : null;
    },
    async cartellaBackupPredefinita() {
      // Documenti può essere reindirizzata o non disponibile (OneDrive, unità di rete):
      // in quel caso i backup vanno nella cartella dati dell'app
      try {
        const dir = await join(await documentDir(), 'Terzo Gestionale - Backup');
        if (!(await exists(dir))) await mkdir(dir, { recursive: true });
        return dir;
      } catch {
        const dir = await join(await appConfigDir(), 'backup');
        if (!(await exists(dir))) await mkdir(dir, { recursive: true });
        return dir;
      }
    },
    async scriviBackup(db, cartella, nomeFile) {
      if (!(await exists(cartella))) await mkdir(cartella, { recursive: true });
      const percorso = await join(cartella, nomeFile);
      await db.esporta(percorso);
      return percorso;
    },
    async elencoBackup(cartella): Promise<InfoBackup[]> {
      if (!(await exists(cartella))) return [];
      const voci = await readDir(cartella);
      const out: InfoBackup[] = [];
      for (const v of voci) {
        if (!v.isFile || !v.name.endsWith(ESTENSIONE_BACKUP)) continue;
        const percorso = await join(cartella, v.name);
        let dimensione: number | null = null;
        try {
          dimensione = (await stat(percorso)).size;
        } catch {
          /* ignora */
        }
        out.push({ nome: v.name, percorso, dimensione });
      }
      return out;
    },
    // nessun limite qui: serve anche a rileggere la copia appena scritta dell'archivio attuale.
    // Il limite per i file da ripristinare si applica prima di leggerli (pagina Backup).
    leggiFileBackup: (p) => readFile(p),
    async esportaBytes(db) {
      // copia temporanea coerente nella cartella dati, letta e subito eliminata
      const tmp = await join(await appConfigDir(), `esportazione-${Date.now()}.sqlite`);
      await db.esporta(tmp);
      try {
        return await readFile(tmp);
      } finally {
        await remove(tmp).catch(() => undefined);
      }
    },
    eliminaFileBackup: (p) => remove(p),
    async apriCartella(percorso) {
      await openPath(percorso);
    },
    async salvaAllegato(voce, file) {
      const dir = await join(await cartellaEnti(), `${voce.id}-allegati`);
      if (!(await exists(dir))) await mkdir(dir, { recursive: true });
      const rif = `${Date.now()}-${file.nome.replace(/[\\/:*?"<>|]/g, '_')}`;
      await writeFile(await join(dir, rif), file.bytes);
      return rif;
    },
    async apriAllegato(voce, riferimento) {
      // il riferimento viene dal database (anche da un backup ripristinato): solo un nome di file
      // semplice nella cartella allegati dell'ente, con un formato consentito e contenuto coerente
      if (!riferimentoAllegatoValido(riferimento))
        throw new ErroreUtente('Allegato non valido: il nome del file non è consentito.');
      const percorso = await join(await cartellaEnti(), `${voce.id}-allegati`, riferimento);
      const verifica = verificaDocumento(riferimento, await readFile(percorso));
      if (!verifica.valido) throw new ErroreUtente(verifica.motivo);
      await openPath(percorso);
    },
    async apriFileTemporaneo(nome, bytes) {
      // controllo ripetuto qui, al confine con il sistema operativo: si apre solo un formato passivo
      const verifica = verificaDocumento(nome, bytes);
      if (!verifica.valido) throw new ErroreUtente(verifica.motivo);
      // copia temporanea nella cartella dati (sostituita a ogni apertura dello stesso nome)
      const dir = await join(await appConfigDir(), 'aperti');
      if (!(await exists(dir))) await mkdir(dir, { recursive: true });
      const percorso = await join(dir, nomeFileSicuro(nome, verifica.estensione));
      await writeFile(percorso, bytes);
      await openPath(percorso);
    },
    allaChiusura(fn) {
      const w = getCurrentWindow();
      void w.onCloseRequested(async (e) => {
        if (chiusuraInCorso) return;
        e.preventDefault();
        chiusuraInCorso = true;
        try {
          // backup e, se c'è il cloud, ultimo caricamento: un minuto al massimo. Se non basta, le
          // modifiche restano segnate e vengono caricate alla prossima apertura.
          await Promise.race([fn(), new Promise((r) => setTimeout(r, 60_000))]);
        } finally {
          await w.destroy();
        }
      });
    },
  };
}
