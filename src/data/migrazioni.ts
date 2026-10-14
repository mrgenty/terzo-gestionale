// SPDX-License-Identifier: EUPL-1.2
/**
 * Migrazioni versionate del database. Si applicano all'apertura di ogni ente, in ordine,
 * a partire dalla versione registrata in `meta.versioneSchema`. Non modificare mai una
 * migrazione già rilasciata: aggiungerne una nuova in coda.
 */
import { APP_ID } from '@/domain/backup';
import type { Db } from './db';

export interface Migrazione {
  versione: number;
  descrizione: string;
  sql: string;
}

export const MIGRAZIONI: Migrazione[] = [
  {
    versione: 1,
    descrizione: 'Schema iniziale',
    sql: `
CREATE TABLE IF NOT EXISTS meta (chiave TEXT PRIMARY KEY, valore TEXT);
CREATE TABLE impostazioni (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL);

CREATE TABLE ente (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  denominazione TEXT NOT NULL,
  codiceFiscale TEXT NOT NULL DEFAULT '',
  partitaIva TEXT,
  indirizzo TEXT NOT NULL DEFAULT '',
  cap TEXT NOT NULL DEFAULT '',
  comune TEXT NOT NULL DEFAULT '',
  provincia TEXT NOT NULL DEFAULT '',
  email TEXT,
  telefono TEXT,
  formaGiuridica TEXT NOT NULL DEFAULT 'APS',
  sezioneRunts TEXT,
  numeroRepertorio TEXT,
  personalitaGiuridica INTEGER NOT NULL DEFAULT 0,
  impresaSociale INTEGER NOT NULL DEFAULT 0,
  attivitaCommercialePrevalente INTEGER NOT NULL DEFAULT 0,
  inizioEsercizio TEXT NOT NULL DEFAULT '01-01',
  logo TEXT
);

CREATE TABLE esercizi (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  dataInizio TEXT NOT NULL,
  dataFine TEXT NOT NULL,
  stato TEXT NOT NULL DEFAULT 'aperto' CHECK (stato IN ('aperto','chiuso')),
  chiusoIl TEXT,
  modello TEXT CHECK (modello IN ('D','E')),
  entratePrecedentiDichiarate INTEGER,
  CHECK (dataFine > dataInizio)
);
CREATE UNIQUE INDEX ix_esercizi_inizio ON esercizi(dataInizio);

CREATE TABLE conti (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('cassa','banca','posta','altro')),
  iban TEXT,
  attivo INTEGER NOT NULL DEFAULT 1,
  ordine INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE saldi (
  contoId INTEGER NOT NULL REFERENCES conti(id) ON DELETE CASCADE,
  esercizioId INTEGER NOT NULL REFERENCES esercizi(id) ON DELETE CASCADE,
  iniziale INTEGER NOT NULL DEFAULT 0,
  dichiaratoFine INTEGER,
  PRIMARY KEY (contoId, esercizioId)
);

CREATE TABLE categorie (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('entrata','uscita')),
  voceD TEXT NOT NULL,
  icona TEXT NOT NULL DEFAULT 'circle-dot',
  paroleChiave TEXT NOT NULL DEFAULT '',
  attiva INTEGER NOT NULL DEFAULT 1,
  ordine INTEGER NOT NULL DEFAULT 0,
  ruolo TEXT CHECK (ruolo IN ('quote','donazioni'))
);

CREATE TABLE movimenti (
  id INTEGER PRIMARY KEY,
  esercizioId INTEGER NOT NULL REFERENCES esercizi(id),
  data TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('entrata','uscita','giroconto')),
  contoId INTEGER NOT NULL REFERENCES conti(id),
  contoDestinazioneId INTEGER REFERENCES conti(id),
  importo INTEGER NOT NULL CHECK (importo > 0),
  descrizione TEXT NOT NULL,
  controparte TEXT,
  categoriaId INTEGER REFERENCES categorie(id),
  allegato TEXT,
  origine TEXT NOT NULL DEFAULT 'manuale',
  origineId INTEGER,
  creatoIl TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((tipo = 'giroconto') = (contoDestinazioneId IS NOT NULL)),
  CHECK (tipo <> 'giroconto' OR categoriaId IS NULL)
);
CREATE INDEX ix_movimenti_esercizio ON movimenti(esercizioId, data);
CREATE INDEX ix_movimenti_categoria ON movimenti(categoriaId);

CREATE TABLE persone (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL DEFAULT 'fisica' CHECK (tipo IN ('fisica','giuridica')),
  nome TEXT NOT NULL DEFAULT '',
  cognome TEXT NOT NULL DEFAULT '',
  ragioneSociale TEXT,
  codiceFiscale TEXT,
  dataNascita TEXT,
  luogoNascita TEXT,
  indirizzo TEXT,
  cap TEXT,
  comune TEXT,
  provincia TEXT,
  email TEXT,
  telefono TEXT,
  note TEXT,
  anonimizzata INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE soci (
  id INTEGER PRIMARY KEY,
  personaId INTEGER NOT NULL UNIQUE REFERENCES persone(id),
  numeroTessera INTEGER UNIQUE,
  dataDomanda TEXT,
  dataAmmissione TEXT,
  dataCessazione TEXT,
  causaCessazione TEXT,
  qualifica TEXT NOT NULL DEFAULT 'Ordinario',
  stato TEXT NOT NULL DEFAULT 'in_attesa'
);

CREATE TABLE quote (
  esercizioId INTEGER PRIMARY KEY REFERENCES esercizi(id) ON DELETE CASCADE,
  importo INTEGER NOT NULL,
  scadenza TEXT NOT NULL
);

CREATE TABLE pagamentiQuote (
  id INTEGER PRIMARY KEY,
  socioId INTEGER NOT NULL REFERENCES soci(id),
  esercizioId INTEGER NOT NULL REFERENCES esercizi(id),
  importo INTEGER NOT NULL CHECK (importo > 0),
  data TEXT NOT NULL,
  contoId INTEGER NOT NULL REFERENCES conti(id),
  movimentoId INTEGER REFERENCES movimenti(id) ON DELETE SET NULL
);

CREATE TABLE volontari (
  id INTEGER PRIMARY KEY,
  personaId INTEGER NOT NULL REFERENCES persone(id),
  socioId INTEGER REFERENCES soci(id),
  dataInizio TEXT NOT NULL,
  dataFine TEXT,
  attivita TEXT NOT NULL DEFAULT '',
  assicurazioneCompagnia TEXT,
  assicurazionePolizza TEXT,
  assicurazioneScadenza TEXT,
  note TEXT
);

CREATE TABLE donazioni (
  id INTEGER PRIMARY KEY,
  personaId INTEGER NOT NULL REFERENCES persone(id),
  data TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('denaro','beni')),
  importo INTEGER NOT NULL CHECK (importo > 0),
  descrizioneBeni TEXT,
  metodo TEXT,
  contoId INTEGER REFERENCES conti(id),
  movimentoId INTEGER REFERENCES movimenti(id) ON DELETE SET NULL,
  finalita TEXT,
  ricevutaNumero INTEGER,
  ricevutaAnno INTEGER,
  ricevutaData TEXT,
  UNIQUE (ricevutaAnno, ricevutaNumero)
);

CREATE TABLE verbali (
  id INTEGER PRIMARY KEY,
  organo TEXT NOT NULL CHECK (organo IN ('assemblea','consiglio')),
  tipo TEXT NOT NULL CHECK (tipo IN ('convocazione','verbale')),
  numero INTEGER,
  data TEXT NOT NULL,
  luogo TEXT NOT NULL DEFAULT '',
  titolo TEXT NOT NULL,
  testo TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX ix_verbali_numero ON verbali(organo, numero) WHERE numero IS NOT NULL;

CREATE TABLE scadenze (
  id INTEGER PRIMARY KEY,
  titolo TEXT NOT NULL,
  descrizione TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL,
  ricorrenza TEXT NOT NULL DEFAULT 'nessuna',
  categoria TEXT NOT NULL DEFAULT 'altro',
  completata INTEGER NOT NULL DEFAULT 0,
  chiave TEXT
);
CREATE TABLE scadenzeCompletate (chiave TEXT PRIMARY KEY, il TEXT NOT NULL);

CREATE TABLE consensi (
  id INTEGER PRIMARY KEY,
  personaId INTEGER NOT NULL REFERENCES persone(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  prestato INTEGER NOT NULL,
  data TEXT NOT NULL,
  note TEXT
);

CREATE TABLE figurativi (
  esercizioId INTEGER NOT NULL REFERENCES esercizi(id) ON DELETE CASCADE,
  voce TEXT NOT NULL CHECK (voce IN ('CF1','CF2','PF1','PF2')),
  importo INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (esercizioId, voce)
);

CREATE TABLE registro (
  id INTEGER PRIMARY KEY,
  quando TEXT NOT NULL DEFAULT (datetime('now')),
  azione TEXT NOT NULL,
  dettaglio TEXT
);
`,
  },
  {
    versione: 2,
    descrizione: "Primo esercizio dell'ente (per la verifica delle soglie)",
    sql: `ALTER TABLE esercizi ADD COLUMN primoEsercizio INTEGER NOT NULL DEFAULT 0;`,
  },
];

export const VERSIONE_SCHEMA = MIGRAZIONI[MIGRAZIONI.length - 1].versione;

export async function versioneCorrente(db: Db): Promise<number> {
  await db.script('CREATE TABLE IF NOT EXISTS meta (chiave TEXT PRIMARY KEY, valore TEXT)');
  const r = await db.select<{ valore: string }>("SELECT valore FROM meta WHERE chiave = 'versioneSchema'");
  return r.length ? Number(r[0].valore) : 0;
}

/** Applica le migrazioni mancanti. Restituisce le versioni applicate. */
export async function applicaMigrazioni(db: Db, migrazioni: Migrazione[] = MIGRAZIONI): Promise<number[]> {
  const attuale = await versioneCorrente(db);
  if (attuale > migrazioni[migrazioni.length - 1].versione) {
    throw new Error(
      'Questo file è stato creato con una versione più recente di Terzo Gestionale. Aggiorna il programma per aprirlo.',
    );
  }
  const applicate: number[] = [];
  for (const m of migrazioni) {
    if (m.versione <= attuale) continue;
    // schema e numero di versione nella stessa transazione: o tutto o niente
    await db.batch([
      { sql: m.sql },
      {
        sql: "INSERT INTO meta(chiave, valore) VALUES ('versioneSchema', ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore",
        params: [String(m.versione)],
      },
      { sql: "INSERT OR IGNORE INTO meta(chiave, valore) VALUES ('appId', ?)", params: [APP_ID] },
    ]);
    applicate.push(m.versione);
  }
  return applicate;
}
