// SPDX-License-Identifier: EUPL-1.2
/**
 * Cloud facoltativo (solo desktop): presa in carico dell'ente e sincronizzazione.
 *
 * Rete e crittografia sono nella parte Rust (src-tauri/src/cloud): qui si decide quando prendere
 * l'ente, quando caricare e cosa fare se il cloud ha una versione più recente. Regole:
 * - all'apertura si prende in carico l'ente; se nel cloud c'è una versione più recente la si
 *   scarica, la si verifica come un backup e solo allora sostituisce la copia locale (dopo un
 *   backup locale);
 * - se anche la copia locale ha modifiche mai caricate, non si sovrascrive nulla: la copia locale
 *   diventa un ente a parte («copia locale del …») e si scarica quella del cloud;
 * - durante il lavoro: segnale ogni 5 minuti, caricamento ogni 10 se ci sono modifiche, caricamento
 *   finale e rilascio alla chiusura;
 * - se un altro dispositivo forza la presa, da quel momento le modifiche restano solo su questo PC.
 */
import { invoke } from '@tauri-apps/api/core';
import { inTauri, piattaforma, type VoceEnte } from '@/platform';
import type { Db } from '@/data/db';
import { iscriviModifiche, MODIFICA_SOLO_LOCALE } from '@/data/repo/comune';
import { leggiEnte } from '@/data/repo/ente';
import { verificaBackup } from '@/data/verificaBackup';
import { eseguiBackup } from './backup';

export const SERVER_PREDEFINITO = 'https://api.terzogestionale.app';
export const INTERVALLO_SEGNALE_MS = 5 * 60_000;
export const INTERVALLO_CARICAMENTO_MS = 10 * 60_000;

export const cloudDisponibile = () => inTauri();

// ---------- comandi nativi ----------

export class ErroreCloud extends Error {
  constructor(
    readonly codice: string,
    messaggio: string,
    readonly stato = 0,
    readonly dettagli: Record<string, unknown> = {},
  ) {
    super(messaggio);
    this.name = 'ErroreCloud';
  }
}

async function chiama<T>(comando: string, argomenti?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(comando, argomenti);
  } catch (e) {
    const x = e as { codice?: string; messaggio?: string; stato?: number; dettagli?: unknown };
    if (x && typeof x === 'object' && x.codice)
      throw new ErroreCloud(
        x.codice,
        x.messaggio ?? 'Errore del cloud.',
        x.stato ?? 0,
        (x.dettagli && typeof x.dettagli === 'object' ? x.dettagli : {}) as Record<string, unknown>,
      );
    throw new ErroreCloud('locale', String(e));
  }
}

export interface EnteLocaleCloud {
  ente: string;
  versione: number;
  modificato: boolean;
}

export interface StatoCloud {
  collegato: boolean;
  server: string;
  email: string;
  dispositivo: string;
  scade: string;
  passwordInMemoria: boolean;
  enti: Record<string, EnteLocaleCloud>;
}

export interface EnteRemoto {
  id: string;
  nome: string | null;
  creato: string;
  idLocale: string | null;
}

export interface StatoPresa {
  epoca: number;
  titolare: string | null;
  dal: string | null;
  scade: string | null;
  corrente: number;
  usato: number;
  quota: number;
}

export interface InfoVersione {
  versione: number;
  dimensione: number;
  creata: string;
  dispositivo: string;
}

export interface Dispositivo {
  id: string;
  etichetta: string;
  creato: string;
  ultimoUso: string;
  questo: boolean;
}

export const cloud = {
  stato: () => chiama<StatoCloud>('cloud_stato'),
  registra: (server: string, invito: string, email: string, password: string, etichetta: string) =>
    chiama<void>('cloud_registra', { server, invito, email, password, etichetta }),
  accedi: (server: string, email: string, password: string, etichetta: string) =>
    chiama<void>('cloud_accedi', { server, email, password, etichetta }),
  esci: () => chiama<void>('cloud_esci'),
  verificaPassword: (password: string) => chiama<void>('cloud_verifica_password', { password }),
  richiesta: <T = Record<string, unknown>>(
    metodo: 'GET' | 'POST' | 'DELETE',
    percorso: string,
    corpo?: unknown,
  ) => chiama<T>('cloud_richiesta', { metodo, percorso, corpo: corpo ?? null }),
  etichetta: (cifrata: string | null | undefined) =>
    cifrata ? chiama<string>('cloud_etichetta', { cifrata }) : Promise.resolve('un altro dispositivo'),
  attivaEnte: (idLocale: string, nome: string) =>
    chiama<{ ente: string; codiceRecupero: string }>('cloud_attiva_ente', { idLocale, nome }),
  entiRemoti: () => chiama<EnteRemoto[]>('cloud_enti_remoti'),
  collegaEnte: (idLocale: string, ente: string) => chiama<void>('cloud_collega_ente', { idLocale, ente }),
  scollega: (idLocale: string) => chiama<void>('cloud_scollega', { idLocale }),
  eliminaEnte: (idLocale: string, password: string) =>
    chiama<void>('cloud_elimina_ente', { idLocale, password }),
  eliminaAccount: (password: string) => chiama<void>('cloud_elimina_account', { password }),
  segna: (idLocale: string, cambi: { versione?: number; modificato?: boolean }) =>
    chiama<void>('cloud_segna', {
      idLocale,
      versione: cambi.versione ?? null,
      modificato: cambi.modificato ?? null,
    }),
  percorsoCopia: (idLocale: string) => chiama<string>('cloud_percorso_copia', { idLocale }),
  carica: (idLocale: string, copia: string, epoca: number, versioneBase: number) =>
    chiama<{ versione: InfoVersione; eliminate: number[] }>('cloud_carica', {
      idLocale,
      copia,
      epoca,
      versioneBase,
    }),
  scarica: (idLocale: string, versione: number) => chiama<string>('cloud_scarica', { idLocale, versione }),
  leggiScaricato: async (percorso: string) =>
    new Uint8Array(await chiama<ArrayBuffer>('cloud_leggi_scaricato', { percorso })),
  cambiaPassword: (vecchia: string, nuova: string) =>
    chiama<void>('cloud_cambia_password', { vecchia, nuova }),
  reimposta: (
    server: string,
    email: string,
    nuova: string,
    codici: { ente: string; codice: string }[],
    etichetta: string,
  ) => chiama<void>('cloud_reimposta', { server, email, nuova, codici, etichetta }),
};

const percorsoEnte = (ente: string) => `/v1/enti/${encodeURIComponent(ente)}`;

export const versioniEnte = (ente: string) =>
  cloud.richiesta<{ corrente: number; versioni: InfoVersione[] }>('GET', `${percorsoEnte(ente)}/versioni`);

export async function dispositivi(): Promise<Dispositivo[]> {
  const r = await cloud.richiesta<{ dispositivi: Dispositivo[] }>('GET', '/v1/dispositivi');
  return Promise.all(
    r.dispositivi.map(async (d) => ({ ...d, etichetta: await cloud.etichetta(d.etichetta) })),
  );
}

/** Etichetta proposta per questo PC (si può cambiare). */
export function etichettaPredefinita(): string {
  const ua = navigator.userAgent;
  const so = /Windows/.test(ua)
    ? 'Windows'
    : /Mac/.test(ua)
      ? 'Mac'
      : /Linux/.test(ua)
        ? 'Linux'
        : 'computer';
  return `PC ${so}`;
}

// ---------- scaricare una versione nella copia locale ----------

/** Scarica e verifica una versione: restituisce i byte del database, pronti per il ripristino. */
export async function scaricaVerificata(idLocale: string, versione: number): Promise<Uint8Array> {
  const percorso = await cloud.scarica(idLocale, versione);
  const byte = await cloud.leggiScaricato(percorso);
  const esito = await verificaBackup(byte, piattaforma.wasmUrl, 'copia');
  if (!esito.valido)
    throw new ErroreCloud(
      'versione_non_valida',
      `La versione ${versione} del cloud non supera i controlli e non è stata usata: ${esito.errori.join(' ')}`,
    );
  return byte;
}

const formatoData = (d = new Date()) =>
  d.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Salva l'archivio locale attuale come ente separato (per non perdere modifiche mai caricate). */
async function salvaCopiaSeparata(db: Db, voce: VoceEnte): Promise<VoceEnte> {
  const byte = await piattaforma.esportaBytes(db);
  const nome = `${voce.denominazione} (copia locale del ${formatoData()})`;
  const copia = await piattaforma.nuovoEnte(nome);
  await piattaforma.sostituisciDb(copia, byte);
  return copia;
}

// ---------- apertura dell'ente ----------

export interface InfoInUso {
  dispositivo: string;
  dal: string | null;
  scade: string | null;
}

export type SceltaInUso = 'forza' | 'locale';

export interface EsitoApertura {
  db: Db;
  sincronizzazione: Sincronizzazione | null;
  /** Il database è stato sostituito con la versione del cloud (servono le migrazioni). */
  sostituito: boolean;
  avviso?: string;
  copiaSeparata?: VoceEnte;
}

/**
 * Prende in carico l'ente e allinea la copia locale con il cloud. Non lancia errori di rete o del
 * cloud: in quei casi l'ente si apre solo in locale con un avviso.
 */
export async function aperturaCloud(
  voce: VoceEnte,
  db: Db,
  chiediInUso: (info: InfoInUso) => Promise<SceltaInUso>,
): Promise<EsitoApertura> {
  if (!cloudDisponibile()) return { db, sincronizzazione: null, sostituito: false };
  smettiDiTracciare();
  const { collegato, ...esito } = await allineaAllApertura(voce, db, chiediInUso);
  // ente collegato ma senza presa: le modifiche vanno comunque segnate
  if (collegato && !esito.sincronizzazione) tracciaModificheLocali(voce.id, collegato.modificato);
  return esito;
}

async function allineaAllApertura(
  voce: VoceEnte,
  db: Db,
  chiediInUso: (info: InfoInUso) => Promise<SceltaInUso>,
): Promise<EsitoApertura & { collegato?: EnteLocaleCloud }> {
  const stato = await cloud.stato();
  const collegato = stato.enti[voce.id];
  if (!collegato) return { db, sincronizzazione: null, sostituito: false };
  if (!stato.collegato)
    return {
      collegato,
      db,
      sincronizzazione: null,
      sostituito: false,
      avviso:
        'Questo ente usa il cloud, ma l’accesso è scaduto: accedi da Impostazioni › Cloud. Intanto lavori solo su questo PC.',
    };

  let presa: { stato: StatoPresa };
  try {
    presa = await cloud.richiesta('POST', `${percorsoEnte(collegato.ente)}/acquisisci`);
  } catch (e) {
    if (e instanceof ErroreCloud && e.codice === 'in_uso') {
      const scelta = await chiediInUso({
        dispositivo: await cloud.etichetta(e.dettagli.etichettaTitolare as string),
        dal: (e.dettagli.dal as string) ?? null,
        scade: (e.dettagli.scade as string) ?? null,
      });
      if (scelta === 'locale')
        return {
          collegato,
          db,
          sincronizzazione: null,
          sostituito: false,
          avviso:
            'Ente aperto solo su questo PC: le modifiche non vanno nel cloud. Alla prossima apertura, se nel frattempo il cloud è cambiato, questa copia sarà conservata come ente separato.',
        };
      try {
        presa = await cloud.richiesta('POST', `${percorsoEnte(collegato.ente)}/forza`);
      } catch (x) {
        return { collegato, db, sincronizzazione: null, sostituito: false, avviso: avvisoErrore(x) };
      }
    } else return { collegato, db, sincronizzazione: null, sostituito: false, avviso: avvisoErrore(e) };
  }

  const { corrente, epoca } = presa.stato;
  let sostituito = false;
  let copiaSeparata: VoceEnte | undefined;
  try {
    if (corrente < collegato.versione) {
      await rilascia(collegato.ente, epoca);
      return {
        collegato,
        db,
        sincronizzazione: null,
        sostituito: false,
        avviso: `Il cloud ha una versione (${corrente}) più vecchia di quella già vista da questo PC (${collegato.versione}): per sicurezza non è stata usata. L’ente è aperto solo in locale.`,
      };
    }
    if (corrente > collegato.versione) {
      const byte = await scaricaVerificata(voce.id, corrente);
      const ente = await leggiEnte(db).catch(() => null);
      if (collegato.modificato && ente) copiaSeparata = await salvaCopiaSeparata(db, voce);
      if (ente) await eseguiBackup(db, voce, ente.denominazione, 'prima-ripristino');
      await db.close();
      await piattaforma.sostituisciDb(voce, byte);
      db = await piattaforma.apriDb(voce);
      await cloud.segna(voce.id, { versione: corrente, modificato: false });
      sostituito = true;
    }
  } catch (e) {
    await rilascia(collegato.ente, epoca);
    // se il database era già stato chiuso, si riapre la copia locale (che non è stata toccata)
    if (!sostituito) db = await riapriSeChiuso(voce, db);
    return { collegato, db, sincronizzazione: null, sostituito: false, avviso: avvisoErrore(e) };
  }
  const s = new Sincronizzazione(
    voce,
    db,
    collegato.ente,
    epoca,
    corrente,
    !sostituito && collegato.modificato,
  );
  return {
    db,
    sincronizzazione: s,
    sostituito,
    copiaSeparata,
    avviso: copiaSeparata
      ? `Il cloud aveva una versione più recente, ma anche questo PC aveva modifiche mai caricate: sono state salvate nell’ente «${copiaSeparata.denominazione}».`
      : undefined,
  };
}

async function riapriSeChiuso(voce: VoceEnte, db: Db): Promise<Db> {
  try {
    await db.select('SELECT 1');
    return db;
  } catch {
    return piattaforma.apriDb(voce);
  }
}

async function rilascia(ente: string, epoca: number) {
  await cloud.richiesta('POST', `${percorsoEnte(ente)}/rilascia`, { epoca }).catch(() => undefined);
}

export function avvisoErrore(e: unknown): string {
  if (e instanceof ErroreCloud) {
    if (e.codice === 'rete')
      return `${e.message} L’ente è aperto solo su questo PC; le modifiche saranno caricate più avanti.`;
    if (e.stato === 401) return 'L’accesso al cloud è scaduto: accedi di nuovo da Impostazioni › Cloud.';
    return `Cloud: ${e.message}`;
  }
  return `Cloud: ${(e as Error)?.message ?? String(e)}`;
}

// ---------- sincronizzazione durante il lavoro ----------

export type FaseSincronizzazione = 'attiva' | 'caricamento' | 'non-raggiungibile' | 'persa' | 'chiusa';

export interface StatoSincronizzazione {
  fase: FaseSincronizzazione;
  versione: number;
  modificato: boolean;
  ultimoCaricamento: string | null;
  errore: string | null;
}

/** Sincronizzazione dell'ente aperto (al massimo una alla volta). */
export class Sincronizzazione {
  private stato: StatoSincronizzazione;
  private contatore = 0;
  private timerSegnale?: ReturnType<typeof setInterval>;
  private timerCaricamento?: ReturnType<typeof setInterval>;
  private smetti?: () => void;
  private inCorso: Promise<void> | null = null;
  private ascoltatori = new Set<() => void>();
  private segnalatoModificato = false;

  constructor(
    readonly voce: VoceEnte,
    private db: Db,
    readonly ente: string,
    private epoca: number,
    versione: number,
    modificato: boolean,
  ) {
    this.stato = { fase: 'attiva', versione, modificato, ultimoCaricamento: null, errore: null };
    this.segnalatoModificato = modificato;
  }

  get istantanea(): StatoSincronizzazione {
    return this.stato;
  }

  iscrivi(fn: () => void): () => void {
    this.ascoltatori.add(fn);
    return () => this.ascoltatori.delete(fn);
  }

  private aggiorna(patch: Partial<StatoSincronizzazione>) {
    this.stato = { ...this.stato, ...patch };
    for (const a of this.ascoltatori) a();
  }

  avvia() {
    this.smetti = iscriviModifiche((tabelle) => {
      // il registro dell'ultimo backup riguarda solo questo PC: da solo non vale una nuova versione
      if (tabelle.length && tabelle.every((t) => t === MODIFICA_SOLO_LOCALE)) return;
      this.modificato();
    });
    this.timerSegnale = setInterval(() => void this.segnale(), INTERVALLO_SEGNALE_MS);
    this.timerCaricamento = setInterval(() => {
      if (this.stato.modificato) void this.caricaOra().catch(() => undefined);
    }, INTERVALLO_CARICAMENTO_MS);
    // prima versione di un ente appena attivato, o modifiche rimaste dalla sessione precedente
    if (this.stato.modificato) void this.caricaOra().catch(() => undefined);
    impostaAttiva(this);
  }

  /** Nuovo database dopo un ripristino o una riapertura: i suoi dati vanno caricati. */
  impostaDb(db: Db) {
    this.db = db;
    this.modificato();
  }

  private modificato() {
    this.contatore++;
    if (this.stato.fase === 'chiusa') return;
    if (!this.stato.modificato) this.aggiorna({ modificato: true });
    if (!this.segnalatoModificato) {
      this.segnalatoModificato = true;
      void cloud.segna(this.voce.id, { modificato: true }).catch(() => undefined);
    }
  }

  private gestisciErrore(e: unknown) {
    if (e instanceof ErroreCloud && (e.codice === 'presa_persa' || e.codice === 'non_titolare')) {
      this.ferma();
      this.aggiorna({
        fase: 'persa',
        errore:
          'Un altro dispositivo ha preso in carico l’ente. Le modifiche fatte qui da ora restano su questo PC: chiudi e riapri l’ente per lavorare sulla versione del cloud.',
      });
      // da ora le modifiche restano qui: vanno comunque segnate, per non perderle alla riapertura
      tracciaModificheLocali(this.voce.id, this.stato.modificato);
      for (const a of ascoltatoriPersa) a(this);
      return;
    }
    const rete = e instanceof ErroreCloud && (e.codice === 'rete' || e.stato >= 500);
    this.aggiorna({ fase: rete ? 'non-raggiungibile' : 'attiva', errore: avvisoErrore(e) });
  }

  async segnale() {
    if (this.stato.fase === 'persa' || this.stato.fase === 'chiusa') return;
    try {
      await cloud.richiesta('POST', `${percorsoEnte(this.ente)}/segnale`, { epoca: this.epoca });
      if (this.stato.fase === 'non-raggiungibile') this.aggiorna({ fase: 'attiva', errore: null });
    } catch (e) {
      this.gestisciErrore(e);
    }
  }

  /** Carica subito una nuova versione (se un caricamento è già in corso, aspetta quello). */
  caricaOra(): Promise<void> {
    if (this.inCorso) return this.inCorso;
    if (this.stato.fase === 'persa' || this.stato.fase === 'chiusa') return Promise.resolve();
    this.inCorso = (async () => {
      this.aggiorna({ fase: 'caricamento' });
      const contatore = this.contatore;
      try {
        const copia = await cloud.percorsoCopia(this.voce.id);
        await this.db.esporta(copia);
        const r = await cloud.carica(this.voce.id, copia, this.epoca, this.stato.versione);
        const ancoraModificato = this.contatore !== contatore;
        this.segnalatoModificato = ancoraModificato;
        await cloud.segna(this.voce.id, { versione: r.versione.versione, modificato: ancoraModificato });
        this.aggiorna({
          fase: 'attiva',
          versione: r.versione.versione,
          // anche le modifiche arrivate mentre si salvava lo stato restano da caricare
          modificato: this.contatore !== contatore,
          ultimoCaricamento: new Date().toISOString(),
          errore: null,
        });
      } catch (e) {
        if (this.stato.fase === 'caricamento') this.aggiorna({ fase: 'attiva' });
        this.gestisciErrore(e);
        throw e;
      } finally {
        this.inCorso = null;
      }
    })();
    return this.inCorso;
  }

  private fase(): FaseSincronizzazione {
    return this.stato.fase;
  }

  private ferma() {
    clearInterval(this.timerSegnale);
    clearInterval(this.timerCaricamento);
    this.smetti?.();
    if (attiva === this) impostaAttiva(null);
  }

  /** Caricamento finale (se serve) e rilascio della presa. Non lancia errori. */
  async chiudi() {
    if (this.stato.fase === 'chiusa') return;
    if (this.stato.fase !== 'persa') {
      // se c'era già un caricamento in corso, quello non contiene le ultime modifiche: si ricarica
      for (let i = 0; i < 3 && this.stato.modificato && this.fase() !== 'persa'; i++) {
        const ok = await this.caricaOra()
          .then(() => true)
          .catch(() => false);
        if (!ok) break;
      }
      // la fase può essere cambiata durante il caricamento (presa persa)
      if (this.fase() !== 'persa') await rilascia(this.ente, this.epoca);
    }
    this.ferma();
    this.aggiorna({ fase: 'chiusa' });
  }
}

// ---------- sincronizzazione attiva (per la pagina Cloud e la barra laterale) ----------

let attiva: Sincronizzazione | null = null;
const ascoltatoriAttiva = new Set<() => void>();
const ascoltatoriPersa = new Set<(s: Sincronizzazione) => void>();

export const sincronizzazioneAttiva = () => attiva;

function impostaAttiva(s: Sincronizzazione | null) {
  attiva = s;
  for (const a of ascoltatoriAttiva) a();
}

export function iscriviSincronizzazione(fn: () => void): () => void {
  ascoltatoriAttiva.add(fn);
  return () => ascoltatoriAttiva.delete(fn);
}

export function allaPerditaPresa(fn: (s: Sincronizzazione) => void): () => void {
  ascoltatoriPersa.add(fn);
  return () => ascoltatoriPersa.delete(fn);
}

/** Dopo l'attivazione dell'ente aperto: presa in carico e caricamento della prima versione. */
export async function avviaDopoAttivazione(voce: VoceEnte, db: Db): Promise<Sincronizzazione> {
  const stato = await cloud.stato();
  const collegato = stato.enti[voce.id];
  if (!collegato) throw new ErroreCloud('non_collegato', 'Questo ente non è collegato al cloud.');
  const r = await cloud.richiesta<{ stato: StatoPresa }>(
    'POST',
    `${percorsoEnte(collegato.ente)}/acquisisci`,
  );
  const s = new Sincronizzazione(voce, db, collegato.ente, r.stato.epoca, r.stato.corrente, true);
  s.avvia();
  return s;
}

/** Scollega l'ente aperto (la copia locale resta, il cloud non viene toccato). */
export async function scollegaEnte(voce: VoceEnte) {
  const s = sincronizzazioneAttiva();
  if (s?.voce.id === voce.id) await s.chiudi();
  smettiDiTracciare();
  await cloud.scollega(voce.id);
}

// ---------- modifiche fatte senza sincronizzazione ----------

let tracciamento: (() => void) | null = null;

/**
 * Ente collegato ma aperto senza presa (rete assente, accesso scaduto, «solo su questo PC», presa
 * persa): alla prima modifica lo si segna come modificato, così alla riapertura le modifiche vengono
 * caricate o, se il cloud nel frattempo è andato avanti, salvate come copia separata.
 */
export function tracciaModificheLocali(idLocale: string, giaSegnato = false) {
  smettiDiTracciare();
  if (giaSegnato) return;
  const smetti = iscriviModifiche((tabelle) => {
    if (tabelle.length && tabelle.every((t) => t === MODIFICA_SOLO_LOCALE)) return;
    smettiDiTracciare();
    void cloud.segna(idLocale, { modificato: true }).catch(() => undefined);
  });
  tracciamento = () => {
    smetti();
    tracciamento = null;
  };
}

export function smettiDiTracciare() {
  tracciamento?.();
}
