// SPDX-License-Identifier: EUPL-1.2
/**
 * Aggiornamenti integrati (solo desktop) con punto di ripristino certo.
 *
 * Sequenza di installazione:
 *  1. scarica il nuovo installatore (tauri-plugin-updater ne verifica la firma con la chiave
 *     pubblica della build: un pacchetto non firmato da noi viene rifiutato);
 *  2. crea un punto di ripristino con una copia di TUTTI gli enti del computer, ognuna verificata
 *     (integrità SQLite, appartenenza a Terzo Gestionale) e con l'impronta SHA-256;
 *  3. rilegge le copie dal disco e ne ricontrolla le impronte;
 *  4. solo se tutto è andato a buon fine chiude l'archivio e installa.
 * Se un passo fallisce l'aggiornamento non viene installato.
 *
 * Il punto conserva le copie nello schema della versione di partenza: si possono ripristinare con
 * questa versione (che le riaggiorna all'apertura) oppure, per tornare indietro, ripristinandole
 * prima di reinstallare la versione precedente.
 */
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { exists, mkdir, readDir, readFile, readTextFile, remove, writeTextFile } from '@tauri-apps/plugin-fs';
import { openUrl } from '@tauri-apps/plugin-opener';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import type { Db } from '@/data/db';
import { TauriDb } from '@/data/tauri';
import { verificaBackup } from '@/data/verificaBackup';
import { nomeFileBackup } from '@/domain/backup';
import {
  analizzaManifesto,
  cartellaPuntoValida,
  FORMATO_PUNTO,
  MANIFESTO_PUNTO,
  nomeCartellaPunto,
  puntiDaEliminare,
  sha256Esadecimale,
  type CopiaEnte,
  type ManifestoPunto,
  type MotivoPunto,
} from '@/domain/puntiRipristino';
import { piattaforma, inTauri, type VoceEnte } from '@/platform';
import { preferenza } from './preferenze';

export const PAGINA_RILASCI = 'https://github.com/mrgenty/terzo-gestionale/releases';

/** Ente aperto in questo momento: si usa la sua connessione invece di aprirne una seconda. */
export interface EnteAperto {
  voce: VoceEnte;
  db: Db;
}

export interface PuntoRipristino {
  nome: string;
  cartella: string;
  /** null se la cartella non ha un manifesto valido (punto interrotto o danneggiato). */
  manifesto: ManifestoPunto | null;
}

export interface EsitoCreazione {
  punto: PuntoRipristino & { manifesto: ManifestoPunto };
  /** Enti dell'elenco esclusi dalla copia, con il motivo (file mancante, ente mai configurato). */
  esclusi: string[];
}

export const aggiornamentiDisponibili = () => inTauri();

async function cartellaPunti() {
  const dir = await join(await appConfigDir(), 'punti-ripristino');
  if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  return dir;
}

/** Copia coerente di un ente nella cartella del punto, con verifica e impronta. */
async function copiaEnte(
  voce: VoceEnte,
  aperto: EnteAperto | null,
  cartella: string,
  quando: Date,
): Promise<CopiaEnte | string> {
  if (!(await exists(voce.file))) return `${voce.denominazione}: file dell'archivio non trovato`;
  const file = nomeFileBackup(voce.denominazione, voce.id, quando, 'prima-aggiornamento');
  const percorso = await join(cartella, file);
  const proprio = aperto?.voce.id === voce.id;
  const db = proprio ? aperto.db : await TauriDb.apri(voce.file);
  try {
    await db.esporta(percorso);
  } finally {
    if (!proprio) await db.close();
  }
  const bytes = await readFile(percorso);
  const esito = await verificaBackup(bytes, piattaforma.wasmUrl, 'copia');
  if (!esito.valido) {
    // un ente creato ma mai configurato non ha dati da proteggere
    const nonConfigurato =
      esito.versioneSchema !== undefined &&
      esito.errori.length === 1 &&
      esito.errori[0].includes("dati dell'ente");
    await remove(percorso).catch(() => undefined);
    if (nonConfigurato) return `${voce.denominazione}: ente non ancora configurato`;
    throw new Error(`La copia di «${voce.denominazione}» non è valida: ${esito.errori.join(' ')}`);
  }
  return {
    id: voce.id,
    denominazione: voce.denominazione,
    file,
    sha256: await sha256Esadecimale(bytes),
    dimensione: bytes.length,
    versioneSchema: esito.versioneSchema!,
  };
}

/** Ricontrolla dal disco ogni copia del punto: dimensione, impronta e integrità. */
export async function verificaPunto(punto: PuntoRipristino): Promise<{ valido: boolean; errori: string[] }> {
  if (!punto.manifesto) return { valido: false, errori: ['Il punto di ripristino è incompleto.'] };
  const errori: string[] = [];
  for (const c of punto.manifesto.enti) {
    const percorso = await join(punto.cartella, c.file);
    if (!(await exists(percorso))) {
      errori.push(`${c.denominazione}: copia mancante.`);
      continue;
    }
    const bytes = await readFile(percorso);
    if (bytes.length !== c.dimensione || (await sha256Esadecimale(bytes)) !== c.sha256) {
      errori.push(`${c.denominazione}: la copia è stata modificata o danneggiata.`);
      continue;
    }
    const esito = await verificaBackup(bytes, piattaforma.wasmUrl, 'copia');
    if (!esito.valido) errori.push(`${c.denominazione}: ${esito.errori.join(' ')}`);
  }
  return { valido: errori.length === 0, errori };
}

async function leggiPunto(base: string, nome: string): Promise<PuntoRipristino> {
  const cartella = await join(base, nome);
  const f = await join(cartella, MANIFESTO_PUNTO);
  let manifesto: ManifestoPunto | null = null;
  if (await exists(f)) manifesto = analizzaManifesto(await readTextFile(f).catch(() => ''));
  return { nome, cartella, manifesto };
}

/** Punti di ripristino presenti, dal più recente. */
export async function elencoPuntiRipristino(): Promise<PuntoRipristino[]> {
  const base = await cartellaPunti();
  const nomi = (await readDir(base))
    .filter((v) => v.isDirectory && cartellaPuntoValida(v.name))
    .map((v) => v.name)
    .sort()
    .reverse();
  return Promise.all(nomi.map((n) => leggiPunto(base, n)));
}

/**
 * Crea un punto di ripristino di tutti gli enti, lo rilegge e lo verifica. Se qualcosa non va la
 * cartella viene eliminata e l'errore risale: chi chiama non deve proseguire.
 */
export async function creaPuntoRipristino(
  aperto: EnteAperto | null,
  motivo: MotivoPunto,
  versioneNuova: string | null,
  proteggi: string[] = [],
): Promise<EsitoCreazione> {
  const base = await cartellaPunti();
  const quando = new Date();
  const versioneApp = await getVersion();
  const nome = nomeCartellaPunto(quando, versioneApp);
  const cartella = await join(base, nome);
  if (await exists(cartella))
    throw new Error('Un punto di ripristino è appena stato creato: riprova tra un istante.');
  await mkdir(cartella, { recursive: true });
  try {
    const enti: CopiaEnte[] = [];
    const esclusi: string[] = [];
    for (const voce of await piattaforma.elencoEnti()) {
      const r = await copiaEnte(voce, aperto, cartella, quando);
      if (typeof r === 'string') esclusi.push(r);
      else enti.push(r);
    }
    const manifesto: ManifestoPunto = {
      formato: FORMATO_PUNTO,
      creato: quando.toISOString(),
      motivo,
      versioneApp,
      versioneNuova,
      enti,
    };
    // il manifesto si scrive per ultimo: senza manifesto il punto non è completo
    await writeTextFile(await join(cartella, MANIFESTO_PUNTO), JSON.stringify(manifesto, null, 2));
    const punto = await leggiPunto(base, nome);
    if (!punto.manifesto) throw new Error('Il manifesto del punto di ripristino non è leggibile.');
    const verifica = await verificaPunto(punto);
    if (!verifica.valido) throw new Error(verifica.errori.join(' '));

    // rotazione: solo dopo che il nuovo punto è completo e verificato
    const esistenti = await Promise.all(
      (await readDir(base))
        .filter((v) => v.isDirectory)
        .map(async (v) => ({ nome: v.name, completo: !!(await leggiPunto(base, v.name)).manifesto })),
    );
    for (const n of puntiDaEliminare(esistenti, [nome, ...proteggi]))
      await remove(await join(base, n), { recursive: true }).catch(() => undefined);

    return { punto: { ...punto, manifesto: punto.manifesto }, esclusi };
  } catch (e) {
    await remove(cartella, { recursive: true }).catch(() => undefined);
    throw e;
  }
}

/**
 * Ripristina gli enti di un punto. Prima verifica tutte le copie, le legge in memoria e crea un
 * punto di ripristino dello stato attuale; poi chiude l'ente aperto e sostituisce i file.
 *
 * Se una sostituzione fallisce, gli enti già sostituiti tornano allo stato precedente (dal punto
 * di sicurezza appena creato), l'ente aperto viene riaperto con `riapri` e l'errore dice
 * esattamente cosa è successo. In caso di successo chi chiama decide se riaprire l'ente (stessa
 * versione) o chiudere il programma (ritorno alla versione precedente).
 */
export async function ripristinaPunto(
  punto: PuntoRipristino,
  aperto: EnteAperto | null,
  riapri: () => Promise<void>,
): Promise<{ ripristinati: string[]; mancanti: string[] }> {
  if (!punto.manifesto) throw new Error('Il punto di ripristino è incompleto.');
  const verifica = await verificaPunto(punto);
  if (!verifica.valido) throw new Error(`Il punto di ripristino non è integro: ${verifica.errori.join(' ')}`);
  const registro = new Map((await piattaforma.elencoEnti()).map((v) => [v.id, v]));
  // tutto ciò che può fallire nella lettura avviene prima di toccare gli archivi
  const daSostituire: { voce: VoceEnte; bytes: Uint8Array }[] = [];
  const mancanti: string[] = [];
  for (const c of punto.manifesto.enti) {
    const voce = registro.get(c.id);
    if (voce) daSostituire.push({ voce, bytes: await readFile(await join(punto.cartella, c.file)) });
    else mancanti.push(c.denominazione);
  }
  const { punto: sicurezza } = await creaPuntoRipristino(aperto, 'prima-ripristino', null, [punto.nome]);

  if (aperto) await aperto.db.close();
  // anche l'archivio la cui sostituzione fallisce va riportato indietro: la scrittura può averlo
  // modificato a metà (o averne già eliminato il file -wal)
  const toccati: VoceEnte[] = [];
  try {
    for (const { voce, bytes } of daSostituire) {
      toccati.push(voce);
      await piattaforma.sostituisciDb(voce, bytes);
    }
  } catch (e) {
    const motivo = (e as Error)?.message ?? String(e);
    const nonAnnullati: string[] = [];
    for (const voce of toccati) {
      const copia = sicurezza.manifesto.enti.find((c) => c.id === voce.id);
      try {
        if (!copia) throw new Error('copia di sicurezza assente');
        await piattaforma.sostituisciDb(voce, await readFile(await join(sicurezza.cartella, copia.file)));
      } catch {
        nonAnnullati.push(voce.denominazione);
      }
    }
    if (aperto) await riapri().catch(() => undefined);
    throw new Error(
      nonAnnullati.length
        ? `Ripristino interrotto (${motivo}). Questi enti potrebbero non essere tornati allo stato precedente: ${nonAnnullati.join(', ')}. Lo stato precedente è nel punto di ripristino «Prima di un ripristino» appena creato: ripristinalo appena possibile.`
        : `Ripristino annullato (${motivo}): nessun ente è stato modificato.`,
    );
  }
  return { ripristinati: toccati.map((v) => v.denominazione), mancanti };
}

// ---------- controllo e installazione

export type EsitoControllo =
  | { stato: 'non-configurato' }
  | { stato: 'aggiornato'; versione: string }
  | { stato: 'disponibile'; versione: string; update: Update };

/** Le build senza chiave pubblica di verifica (sviluppo) non cercano aggiornamenti. */
export async function cercaAggiornamento(): Promise<EsitoControllo> {
  if (!(await invoke<boolean>('aggiornamenti_configurati'))) return { stato: 'non-configurato' };
  preferenza.scrivi('aggiornamenti:ultimoControllo', new Date().toISOString());
  const update = await check();
  if (!update) return { stato: 'aggiornato', versione: await getVersion() };
  return { stato: 'disponibile', versione: update.version, update };
}

const CONTROLLO_AUTOMATICO = 'aggiornamenti:automatico';
export const controlloAutomaticoAttivo = () => preferenza.leggi(CONTROLLO_AUTOMATICO, '1') === '1';
export const impostaControlloAutomatico = (v: boolean) =>
  preferenza.scrivi(CONTROLLO_AUTOMATICO, v ? '1' : '0');

/** Controllo all'avvio: al massimo una volta al giorno, solo se attivo. Gli errori di rete si ignorano. */
export async function controlloAllAvvio(): Promise<EsitoControllo | null> {
  if (!aggiornamentiDisponibili() || !controlloAutomaticoAttivo()) return null;
  const ultimo = Date.parse(preferenza.leggi('aggiornamenti:ultimoControllo', ''));
  if (!Number.isNaN(ultimo) && Date.now() - ultimo < 24 * 3600 * 1000) return null;
  try {
    return await cercaAggiornamento();
  } catch {
    return null;
  }
}

export type FaseInstallazione =
  | { fase: 'download'; scaricati: number; totale: number | null }
  | { fase: 'punto' }
  | { fase: 'installazione' };

interface AggiornamentoInCorso {
  da: string;
  a: string;
  punto: string;
}
const IN_CORSO = 'aggiornamenti:inCorso';

/**
 * Scarica, crea il punto di ripristino verificato, poi installa e riavvia. Se l'installazione non
 * parte l'ente aperto è già stato chiuso: `riapri` lo riapre prima di segnalare l'errore.
 */
export async function installaAggiornamento(
  update: Update,
  aperto: EnteAperto | null,
  avanzamento: (f: FaseInstallazione) => void,
  riapri: () => Promise<void>,
): Promise<void> {
  let scaricati = 0;
  let totale: number | null = null;
  await update.download((e) => {
    if (e.event === 'Started') totale = e.data.contentLength ?? null;
    else if (e.event === 'Progress') scaricati += e.data.chunkLength;
    avanzamento({ fase: 'download', scaricati, totale });
  });
  avanzamento({ fase: 'punto' });
  const { punto } = await creaPuntoRipristino(aperto, 'aggiornamento', update.version);
  const inCorso: AggiornamentoInCorso = { da: await getVersion(), a: update.version, punto: punto.nome };
  preferenza.scrivi(IN_CORSO, JSON.stringify(inCorso));
  avanzamento({ fase: 'installazione' });
  if (aperto) await aperto.db.close();
  try {
    await update.install();
  } catch (e) {
    preferenza.scrivi(IN_CORSO, '');
    await riapri();
    throw e;
  }
  // su Windows l'installatore chiude e riavvia il programma da solo; altrove si riavvia qui
  await relaunch();
}

/** Dopo un riavvio: com'è andato l'aggiornamento avviato dalla sessione precedente? */
export async function esitoAggiornamentoPrecedente(): Promise<
  (AggiornamentoInCorso & { riuscito: boolean }) | null
> {
  if (!aggiornamentiDisponibili()) return null;
  const testo = preferenza.leggi(IN_CORSO, '');
  if (!testo) return null;
  preferenza.scrivi(IN_CORSO, '');
  try {
    const r = JSON.parse(testo) as AggiornamentoInCorso;
    return { ...r, riuscito: (await getVersion()) === r.a };
  } catch {
    return null;
  }
}

export const versioneInstallata = () => getVersion();

/** Pagina della versione da reinstallare per tornare indietro. */
export const apriPaginaVersione = (versione: string) => openUrl(`${PAGINA_RILASCI}/tag/v${versione}`);
