// SPDX-License-Identifier: EUPL-1.2
/**
 * Durable Object, uno per ente. Esegue le richieste una alla volta, quindi:
 * - la presa in carico non può essere assegnata a due dispositivi;
 * - una nuova versione si accetta solo se parte dalla versione corrente (scrittura condizionale).
 *
 * Non vede mai dati in chiaro: conserva solo numeri di versione, dimensioni e nomi degli oggetti R2.
 *
 * Presa in carico: `titolare` + `epoca`. L'epoca cambia ogni volta che la presa passa a un altro
 * dispositivo (o viene forzata): da quel momento il dispositivo precedente non può più segnalare né
 * caricare. La scadenza (15 minuti senza segnali) serve solo a permettere agli altri di prenderla
 * senza forzare: finché nessuno la prende, il titolare può continuare.
 */
import { DurableObject } from 'cloudflare:workers';
import { limiti, type Env } from './env';

/** Durata di un caricamento preparato: oltre, l'oggetto caricato viene eliminato. */
export const DURATA_CARICAMENTO_MS = 15 * 60_000;
/**
 * Un PUT già iniziato può finire anche dopo la scadenza del suo indirizzo (es. un corpo inviato
 * lentamente). Per questo, oltre ai promemoria, il prefisso R2 dell'ente si riconcilia ogni giorno:
 * si elimina ogni oggetto che non è una versione conservata né un caricamento atteso.
 */
export const RICONCILIAZIONE_MS = 24 * 3600_000;
/** Dopo l'eliminazione dell'ente il prefisso si svuota ancora ogni giorno per questo periodo. */
export const CONSERVA_ELIMINAZIONE_MS = 7 * 24 * 3600_000;

export interface InfoVersione {
  versione: number;
  dimensione: number;
  creata: string;
  dispositivo: string;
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

export type Esito<T> =
  | ({ ok: true } & T)
  | { ok: false; stato: number; codice: string; messaggio: string; dettagli?: Record<string, unknown> };

const fallito = (
  stato: number,
  codice: string,
  messaggio: string,
  dettagli?: Record<string, unknown>,
): Esito<never> => ({ ok: false, stato, codice, messaggio, dettagli });

type RigaStato = {
  ente: string;
  epoca: number;
  titolare: string | null;
  dal: number | null;
  scade: number | null;
  corrente: number;
  riconciliata: number;
};

type RigaVersione = {
  versione: number;
  chiave: string;
  dimensione: number;
  creata: number;
  dispositivo: string;
};

type RigaCaricamento = {
  id: string;
  versione: number;
  chiave: string;
  dimensione: number;
  dispositivo: string;
  epoca: number;
  scade: number;
};

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

export class Ente extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.crea();
  }

  private crea() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS stato (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        ente TEXT NOT NULL,
        epoca INTEGER NOT NULL,
        titolare TEXT,
        dal INTEGER,
        scade INTEGER,
        corrente INTEGER NOT NULL,
        riconciliata INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS versioni (
        versione INTEGER PRIMARY KEY,
        chiave TEXT NOT NULL,
        dimensione INTEGER NOT NULL,
        creata INTEGER NOT NULL,
        dispositivo TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS caricamenti (
        id TEXT PRIMARY KEY,
        versione INTEGER NOT NULL,
        chiave TEXT NOT NULL,
        dimensione INTEGER NOT NULL,
        dispositivo TEXT NOT NULL,
        epoca INTEGER NOT NULL,
        scade INTEGER NOT NULL
      );
      -- oggetti da eliminare da R2; la riga resta fino a «fino», oltre il quale nessun indirizzo
      -- di caricamento firmato può più ricrearli
      CREATE TABLE IF NOT EXISTS da_eliminare (chiave TEXT PRIMARY KEY, fino INTEGER NOT NULL DEFAULT 0);
      -- ente eliminato: pulizia finale del prefisso R2 quando gli indirizzi firmati sono scaduti
      CREATE TABLE IF NOT EXISTS eliminazione (id INTEGER PRIMARY KEY CHECK (id = 1), ente TEXT NOT NULL, fino INTEGER NOT NULL);
    `);
  }

  // ---------- lettura ----------

  private riga(): RigaStato | null {
    return (
      this.sql
        .exec<RigaStato>('SELECT ente, epoca, titolare, dal, scade, corrente, riconciliata FROM stato')
        .toArray()[0] ?? null
    );
  }

  private usato(): number {
    return this.sql.exec<{ t: number }>('SELECT COALESCE(SUM(dimensione), 0) AS t FROM versioni').one().t;
  }

  private statoPubblico(r: RigaStato): StatoPresa {
    return {
      epoca: r.epoca,
      titolare: r.titolare,
      dal: iso(r.dal),
      scade: iso(r.scade),
      corrente: r.corrente,
      usato: this.usato(),
      quota: limiti(this.env).quota,
    };
  }

  private infoVersione(v: RigaVersione): InfoVersione {
    return {
      versione: v.versione,
      dimensione: v.dimensione,
      creata: iso(v.creata)!,
      dispositivo: v.dispositivo,
    };
  }

  private inizializzato(): RigaStato | Esito<never> {
    return this.riga() ?? fallito(404, 'ente_non_trovato', 'Ente non attivato nel cloud.');
  }

  // ---------- ciclo di vita ----------

  /** Chiamato una sola volta, quando l'ente viene attivato nel cloud. */
  async inizializza(ente: string, ora = Date.now()): Promise<Esito<{ creato: boolean }>> {
    if (this.riga()) return { ok: true, creato: false };
    this.sql.exec(
      'INSERT INTO stato (id, ente, epoca, corrente, riconciliata) VALUES (1, ?, 0, 0, ?)',
      ente,
      ora,
    );
    await this.programmaPulizia(ora + RICONCILIAZIONE_MS);
    return { ok: true, creato: true };
  }

  stato(): Esito<{ stato: StatoPresa }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    return { ok: true, stato: this.statoPubblico(r) };
  }

  /** Cancella da R2 tutti gli oggetti con il prefisso dell'ente. */
  private async svuotaPrefisso(ente: string): Promise<number> {
    let oggetti = 0;
    let cursore: string | undefined;
    do {
      const elenco = await this.env.ARCHIVIO.list({ prefix: `enti/${ente}/`, cursor: cursore });
      if (elenco.objects.length) await this.env.ARCHIVIO.delete(elenco.objects.map((o) => o.key));
      oggetti += elenco.objects.length;
      cursore = elenco.truncated ? elenco.cursor : undefined;
    } while (cursore);
    return oggetti;
  }

  /**
   * Elimina tutti gli oggetti R2 dell'ente e lo stato (diritto alla cancellazione). Resta solo un
   * promemoria: alla scadenza degli indirizzi firmati ancora validi il prefisso si svuota di nuovo,
   * così un caricamento arrivato in ritardo non lascia pacchetti orfani.
   */
  async elimina(ora = Date.now()): Promise<Esito<{ oggetti: number }>> {
    const r = this.riga();
    // già eliminato (richiesta ripetuta o contemporanea): promemoria e allarme restano
    if (!r) return { ok: true, oggetti: 0 };
    const oggetti = await this.svuotaPrefisso(r.ente);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.crea();
    // promemoria per 7 giorni: prima pulizia alla scadenza degli indirizzi, poi una al giorno
    const fino = ora + CONSERVA_ELIMINAZIONE_MS;
    this.sql.exec('INSERT INTO eliminazione (id, ente, fino) VALUES (1, ?, ?)', r.ente, fino);
    await this.ctx.storage.setAlarm(ora + DURATA_CARICAMENTO_MS);
    return { ok: true, oggetti };
  }

  // ---------- presa in carico ----------

  private assegna(r: RigaStato, dispositivo: string, ora: number, nuovaEpoca: boolean) {
    const epoca = nuovaEpoca ? r.epoca + 1 : r.epoca;
    const dal = nuovaEpoca || r.dal == null ? ora : r.dal;
    this.sql.exec(
      'UPDATE stato SET epoca = ?, titolare = ?, dal = ?, scade = ? WHERE id = 1',
      epoca,
      dispositivo,
      dal,
      ora + limiti(this.env).presaMs,
    );
  }

  private conVersioneCorrente(r: RigaStato) {
    const v = this.sql
      .exec<RigaVersione>('SELECT * FROM versioni WHERE versione = ?', r.corrente)
      .toArray()[0];
    return { stato: this.statoPubblico(r), versione: v ? this.infoVersione(v) : null };
  }

  acquisisci(
    dispositivo: string,
    ora = Date.now(),
  ): Esito<{ stato: StatoPresa; versione: InfoVersione | null }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    if (r.titolare && r.titolare !== dispositivo && (r.scade ?? 0) > ora)
      return fallito(409, 'in_uso', 'L’ente è in uso su un altro dispositivo.', {
        titolare: r.titolare,
        dal: iso(r.dal),
        scade: iso(r.scade),
      });
    this.assegna(r, dispositivo, ora, r.titolare !== dispositivo);
    return { ok: true, ...this.conVersioneCorrente(this.riga()!) };
  }

  /** Presa in carico forzata: l'epoca cambia sempre, il titolare precedente non può più caricare. */
  forza(
    dispositivo: string,
    ora = Date.now(),
  ): Esito<{ stato: StatoPresa; versione: InfoVersione | null; precedente: string | null }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    this.assegna(r, dispositivo, ora, true);
    return { ok: true, precedente: r.titolare, ...this.conVersioneCorrente(this.riga()!) };
  }

  private controllaPresa(r: RigaStato, dispositivo: string, epoca: number): Esito<never> | null {
    if (r.titolare === dispositivo && r.epoca === epoca) return null;
    return fallito(409, 'presa_persa', 'La presa in carico non è più di questo dispositivo.', {
      titolare: r.titolare,
      epoca: r.epoca,
    });
  }

  segnale(dispositivo: string, epoca: number, ora = Date.now()): Esito<{ scade: string }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    const errore = this.controllaPresa(r, dispositivo, epoca);
    if (errore) return errore;
    this.assegna(r, dispositivo, ora, false);
    return { ok: true, scade: iso(this.riga()!.scade)! };
  }

  rilascia(dispositivo: string, epoca: number): Esito<{ rilasciata: boolean }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    if (this.controllaPresa(r, dispositivo, epoca)) return { ok: true, rilasciata: false };
    this.sql.exec('UPDATE stato SET titolare = NULL, dal = NULL, scade = NULL WHERE id = 1');
    return { ok: true, rilasciata: true };
  }

  // ---------- versioni ----------

  /** Spazio che resterebbe occupato aggiungendo una versione di `dimensione` byte (con la rotazione). */
  private usoDopo(dimensione: number): number {
    const tenute = limiti(this.env).maxVersioni - 1;
    const { t } = this.sql
      .exec<{
        t: number;
      }>(
        'SELECT COALESCE(SUM(dimensione), 0) AS t FROM (SELECT dimensione FROM versioni ORDER BY versione DESC LIMIT ?)',
        tenute,
      )
      .one();
    return t + dimensione;
  }

  private controllaQuota(dimensione: number): Esito<never> | null {
    const { quota } = limiti(this.env);
    const dopo = this.usoDopo(dimensione);
    if (dimensione <= quota && dopo <= quota) return null;
    return fallito(413, 'quota_superata', 'Spazio dell’ente esaurito.', { quota, necessario: dopo });
  }

  async prepara(
    dispositivo: string,
    epoca: number,
    versioneBase: number,
    dimensione: number,
    ora = Date.now(),
  ): Promise<
    Esito<{ caricamento: string; versione: number; chiave: string; dimensione: number; scade: number }>
  > {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    const errore = this.controllaPresa(r, dispositivo, epoca);
    if (errore) return errore;
    if (versioneBase !== r.corrente)
      return fallito(409, 'versione_superata', 'Nel cloud c’è una versione più recente.', {
        corrente: r.corrente,
      });
    const quota = this.controllaQuota(dimensione);
    if (quota) return quota;

    // un solo caricamento in attesa per ente: i precedenti si annullano
    for (const c of this.sql.exec<RigaCaricamento>('SELECT * FROM caricamenti').toArray())
      this.segnaDaEliminare(c.chiave, c.scade);
    this.sql.exec('DELETE FROM caricamenti');

    const id = crypto.randomUUID();
    const versione = r.corrente + 1;
    const chiave = `enti/${r.ente}/db/${versione}-${id}.bin`;
    const scade = ora + DURATA_CARICAMENTO_MS;
    this.sql.exec(
      'INSERT INTO caricamenti (id, versione, chiave, dimensione, dispositivo, epoca, scade) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      versione,
      chiave,
      dimensione,
      dispositivo,
      epoca,
      scade,
    );
    await this.programmaPulizia(scade);
    return { ok: true, caricamento: id, versione, chiave, dimensione, scade };
  }

  async conferma(
    dispositivo: string,
    epoca: number,
    versioneBase: number,
    caricamento: string,
    ora = Date.now(),
  ): Promise<Esito<{ versione: InfoVersione; eliminate: number[] }>> {
    const prima = this.sql
      .exec<RigaCaricamento>('SELECT * FROM caricamenti WHERE id = ?', caricamento)
      .toArray()[0];
    if (!prima)
      return fallito(409, 'caricamento_sconosciuto', 'Caricamento non preparato, annullato o scaduto.');
    const oggetto = await this.env.ARCHIVIO.head(prima.chiave);

    // da qui in poi nessuna attesa: controlli e scrittura avvengono insieme
    const r = this.inizializzato();
    if ('ok' in r) return r;
    const errore = this.controllaPresa(r, dispositivo, epoca);
    if (errore) return errore;
    const c = this.sql
      .exec<RigaCaricamento>('SELECT * FROM caricamenti WHERE id = ?', caricamento)
      .toArray()[0];
    if (!c || c.dispositivo !== dispositivo || c.epoca !== epoca || c.scade <= ora)
      return fallito(409, 'caricamento_sconosciuto', 'Caricamento non preparato, annullato o scaduto.');
    if (versioneBase !== r.corrente || c.versione !== r.corrente + 1)
      return fallito(409, 'versione_superata', 'Nel cloud c’è una versione più recente.', {
        corrente: r.corrente,
      });
    if (!oggetto) return fallito(409, 'oggetto_mancante', 'Il pacchetto non è stato caricato.');
    if (oggetto.size !== c.dimensione) {
      await this.annullaCaricamento(c);
      return fallito(409, 'dimensione_errata', 'Il pacchetto caricato non ha la dimensione dichiarata.', {
        dichiarata: c.dimensione,
        caricata: oggetto.size,
      });
    }
    const quota = this.controllaQuota(c.dimensione);
    if (quota) {
      await this.annullaCaricamento(c);
      return quota;
    }

    this.sql.exec(
      'INSERT INTO versioni (versione, chiave, dimensione, creata, dispositivo) VALUES (?, ?, ?, ?, ?)',
      c.versione,
      c.chiave,
      c.dimensione,
      ora,
      dispositivo,
    );
    this.sql.exec('UPDATE stato SET corrente = ? WHERE id = 1', c.versione);
    this.sql.exec('DELETE FROM caricamenti WHERE id = ?', c.id);
    const vecchie = this.sql
      .exec<RigaVersione>(
        'SELECT * FROM versioni ORDER BY versione DESC LIMIT -1 OFFSET ?',
        limiti(this.env).maxVersioni,
      )
      .toArray();
    for (const v of vecchie) {
      // l'indirizzo di caricamento di una versione recente potrebbe essere ancora valido
      this.segnaDaEliminare(v.chiave, v.creata + DURATA_CARICAMENTO_MS);
      this.sql.exec('DELETE FROM versioni WHERE versione = ?', v.versione);
    }
    const nuova = this.sql.exec<RigaVersione>('SELECT * FROM versioni WHERE versione = ?', c.versione).one();

    await this.svuotaDaEliminare();
    return { ok: true, versione: this.infoVersione(nuova), eliminate: vecchie.map((v) => v.versione) };
  }

  private async annullaCaricamento(c: RigaCaricamento) {
    this.segnaDaEliminare(c.chiave, c.scade);
    this.sql.exec('DELETE FROM caricamenti WHERE id = ?', c.id);
    await this.svuotaDaEliminare();
  }

  versioni(): Esito<{ versioni: InfoVersione[]; corrente: number }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    const v = this.sql.exec<RigaVersione>('SELECT * FROM versioni ORDER BY versione DESC').toArray();
    return { ok: true, corrente: r.corrente, versioni: v.map((x) => this.infoVersione(x)) };
  }

  /** Oggetto R2 di una versione conservata (per lo scaricamento). */
  versione(n: number): Esito<{ chiave: string; info: InfoVersione }> {
    const r = this.inizializzato();
    if ('ok' in r) return r;
    const v = this.sql.exec<RigaVersione>('SELECT * FROM versioni WHERE versione = ?', n).toArray()[0];
    if (!v) return fallito(404, 'versione_non_trovata', 'Versione non presente nel cloud.');
    return { ok: true, chiave: v.chiave, info: this.infoVersione(v) };
  }

  /** Un caricamento con questa chiave e questa dimensione è ancora atteso? */
  caricamentoAtteso(chiave: string, dimensione: number, ora = Date.now()): boolean {
    const c = this.sql
      .exec<RigaCaricamento>('SELECT * FROM caricamenti WHERE chiave = ?', chiave)
      .toArray()[0];
    return !!c && c.dimensione === dimensione && c.scade > ora;
  }

  // ---------- pulizia ----------

  private async programmaPulizia(quando: number) {
    const attuale = await this.ctx.storage.getAlarm();
    if (attuale == null || attuale > quando) await this.ctx.storage.setAlarm(quando);
  }

  /**
   * Accoda un oggetto da eliminare. La riga resta almeno fino a `fino` (scadenza dell'ultimo
   * indirizzo firmato che potrebbe scriverlo): un PUT arrivato dopo la prima eliminazione
   * ricreerebbe l'oggetto, e la pulizia finale lo toglie di nuovo.
   */
  private segnaDaEliminare(chiave: string, fino: number) {
    this.sql.exec(
      'INSERT INTO da_eliminare (chiave, fino) VALUES (?, ?) ON CONFLICT (chiave) DO UPDATE SET fino = MAX(fino, excluded.fino)',
      chiave,
      fino,
    );
  }

  private async svuotaDaEliminare(ora = Date.now()) {
    const righe = this.sql
      .exec<{
        chiave: string;
        fino: number;
      }>('SELECT chiave, fino FROM da_eliminare ORDER BY fino LIMIT 1000')
      .toArray();
    if (!righe.length) return;
    try {
      await this.env.ARCHIVIO.delete(righe.map((c) => c.chiave));
    } catch {
      await this.programmaPulizia(ora + 60_000); // si riprova più tardi
      return;
    }
    for (const c of righe)
      if (c.fino <= ora)
        this.sql.exec('DELETE FROM da_eliminare WHERE chiave = ? AND fino <= ?', c.chiave, ora);
    const prossimo = this.sql.exec<{ f: number | null }>('SELECT MIN(fino) AS f FROM da_eliminare').one().f;
    if (prossimo != null) await this.programmaPulizia(Math.max(prossimo, ora + 1000));
  }

  async alarm() {
    const ora = Date.now();
    const eliminazione = this.sql
      .exec<{ ente: string; fino: number }>('SELECT ente, fino FROM eliminazione')
      .toArray()[0];
    if (eliminazione) {
      await this.svuotaPrefisso(eliminazione.ente);
      if (eliminazione.fino <= ora) await this.ctx.storage.deleteAll();
      else await this.ctx.storage.setAlarm(Math.min(eliminazione.fino, ora + RICONCILIAZIONE_MS));
      return;
    }
    const r = this.riga();
    if (!r) return;
    if (ora - r.riconciliata >= RICONCILIAZIONE_MS) await this.riconcilia(r.ente, ora);
    for (const c of this.sql
      .exec<RigaCaricamento>('SELECT * FROM caricamenti WHERE scade <= ?', ora)
      .toArray())
      this.segnaDaEliminare(c.chiave, c.scade);
    this.sql.exec('DELETE FROM caricamenti WHERE scade <= ?', ora);
    await this.svuotaDaEliminare(ora);
    const prossimo = this.sql.exec<{ s: number | null }>('SELECT MIN(scade) AS s FROM caricamenti').one().s;
    if (prossimo != null) await this.programmaPulizia(prossimo);
    const { riconciliata } = this.sql.exec<{ riconciliata: number }>('SELECT riconciliata FROM stato').one();
    await this.programmaPulizia(riconciliata + RICONCILIAZIONE_MS);
  }

  /**
   * Elimina dal prefisso dell'ente ogni oggetto che non è una versione conservata né un
   * caricamento atteso (es. un PUT lento completato dopo la scadenza del suo promemoria).
   */
  private async riconcilia(ente: string, ora: number): Promise<string[]> {
    const trovati: string[] = [];
    let cursore: string | undefined;
    do {
      const elenco = await this.env.ARCHIVIO.list({ prefix: `enti/${ente}/`, cursor: cursore });
      trovati.push(...elenco.objects.map((o) => o.key));
      cursore = elenco.truncated ? elenco.cursor : undefined;
    } while (cursore);
    // gli oggetti tenuti si leggono dopo l'elenco, senza attese in mezzo: un caricamento preparato
    // nel frattempo è già tra quelli attesi
    const tenuti = new Set([
      ...this.sql
        .exec<{ chiave: string }>('SELECT chiave FROM versioni')
        .toArray()
        .map((v) => v.chiave),
      ...this.sql
        .exec<{ chiave: string }>('SELECT chiave FROM caricamenti')
        .toArray()
        .map((c) => c.chiave),
    ]);
    const orfani = trovati.filter((k) => !tenuti.has(k));
    for (let i = 0; i < orfani.length; i += 1000) await this.env.ARCHIVIO.delete(orfani.slice(i, i + 1000));
    this.sql.exec('UPDATE stato SET riconciliata = ? WHERE id = 1', ora);
    return orfani;
  }
}

/**
 * Classe registrata nel Worker. Sostituisce `Ente`, i cui oggetti non avevano la giurisdizione UE
 * (migrazioni v2 e v3 in wrangler.jsonc): il codice è lo stesso.
 */
export class EnteUe extends Ente {}
