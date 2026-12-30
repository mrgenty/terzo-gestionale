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
  {
    versione: 3,
    descrizione: 'Eventi, raccolte fondi, 5 per mille, attribuzioni, budget, archivio documentale, turni',
    sql: `
CREATE TABLE eventi (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  descrizione TEXT NOT NULL DEFAULT '',
  dataInizio TEXT NOT NULL,
  dataFine TEXT,
  luogo TEXT NOT NULL DEFAULT '',
  responsabile TEXT NOT NULL DEFAULT '',
  stato TEXT NOT NULL DEFAULT 'in_preparazione'
    CHECK (stato IN ('idea','in_preparazione','confermato','concluso','annullato')),
  note TEXT,
  CHECK (dataFine IS NULL OR dataFine >= dataInizio)
);

CREATE TABLE eventiAttivita (
  id INTEGER PRIMARY KEY,
  eventoId INTEGER NOT NULL REFERENCES eventi(id) ON DELETE CASCADE,
  titolo TEXT NOT NULL,
  responsabile TEXT NOT NULL DEFAULT '',
  scadenza TEXT,
  fatta INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE raccolteFondi (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('occasionale','abituale')),
  dataInizio TEXT NOT NULL,
  dataFine TEXT,
  occasione TEXT NOT NULL DEFAULT '',
  finalita TEXT NOT NULL DEFAULT '',
  responsabili TEXT NOT NULL DEFAULT '',
  eventoId INTEGER REFERENCES eventi(id) ON DELETE SET NULL,
  relazione TEXT NOT NULL DEFAULT '{}',
  stato TEXT NOT NULL DEFAULT 'aperta' CHECK (stato IN ('aperta','conclusa')),
  CHECK (dataFine IS NULL OR dataFine >= dataInizio)
);

-- liberalità non monetarie (proventi in natura): non sono movimenti di cassa
CREATE TABLE raccolteBeni (
  id INTEGER PRIMARY KEY,
  raccoltaId INTEGER NOT NULL REFERENCES raccolteFondi(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  descrizione TEXT NOT NULL,
  valore INTEGER NOT NULL CHECK (valore > 0),
  criterio TEXT NOT NULL DEFAULT ''
);

CREATE TABLE cinquePerMille (
  id INTEGER PRIMARY KEY,
  annoFinanziario INTEGER NOT NULL UNIQUE,
  dataPercezione TEXT,
  importo INTEGER NOT NULL CHECK (importo >= 0),
  movimentoId INTEGER REFERENCES movimenti(id) ON DELETE SET NULL,
  accantonato INTEGER NOT NULL DEFAULT 0 CHECK (accantonato >= 0),
  deliberaAccantonamento TEXT,
  finalitaAccantonamento TEXT,
  relazione TEXT NOT NULL DEFAULT '{}',
  redattoIl TEXT,
  trasmessoIl TEXT,
  pubblicatoIl TEXT,
  comunicatoIl TEXT,
  note TEXT
);

-- attribuzione (anche parziale) di un movimento a evento, raccolta fondi o 5 per mille:
-- il movimento resta uno solo in prima nota, i prospetti lo riutilizzano
CREATE TABLE imputazioni (
  id INTEGER PRIMARY KEY,
  movimentoId INTEGER NOT NULL REFERENCES movimenti(id) ON DELETE CASCADE,
  ambito TEXT NOT NULL CHECK (ambito IN ('evento','raccolta','cinquepermille')),
  riferimentoId INTEGER NOT NULL,
  importo INTEGER NOT NULL CHECK (importo > 0),
  voce TEXT,
  daAccantonamento INTEGER NOT NULL DEFAULT 0,
  UNIQUE (movimentoId, ambito, riferimentoId)
);
CREATE INDEX ix_imputazioni_rif ON imputazioni(ambito, riferimentoId);
CREATE TRIGGER tr_eventi_imputazioni AFTER DELETE ON eventi BEGIN
  DELETE FROM imputazioni WHERE ambito = 'evento' AND riferimentoId = OLD.id;
END;
CREATE TRIGGER tr_raccolte_imputazioni AFTER DELETE ON raccolteFondi BEGIN
  DELETE FROM imputazioni WHERE ambito = 'raccolta' AND riferimentoId = OLD.id;
END;
CREATE TRIGGER tr_5x1000_imputazioni AFTER DELETE ON cinquePerMille BEGIN
  DELETE FROM imputazioni WHERE ambito = 'cinquepermille' AND riferimentoId = OLD.id;
END;

-- preventivo per categoria, annuale (eventoId NULL) o per evento
CREATE TABLE budget (
  id INTEGER PRIMARY KEY,
  esercizioId INTEGER NOT NULL REFERENCES esercizi(id) ON DELETE CASCADE,
  eventoId INTEGER REFERENCES eventi(id) ON DELETE CASCADE,
  categoriaId INTEGER NOT NULL REFERENCES categorie(id),
  importo INTEGER NOT NULL CHECK (importo >= 0),
  note TEXT
);
CREATE UNIQUE INDEX ux_budget ON budget(esercizioId, COALESCE(eventoId, 0), categoriaId);

-- archivio documentale: i file stanno nel database, quindi finiscono nei backup e viaggiano con l'ente
CREATE TABLE documenti (
  id INTEGER PRIMARY KEY,
  titolo TEXT NOT NULL,
  classe TEXT NOT NULL DEFAULT 'altro',
  numero TEXT,
  dataDocumento TEXT,
  scadenza TEXT,
  note TEXT,
  nomeFile TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  dimensione INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  contenuto BLOB NOT NULL,
  creatoIl TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX ix_documenti_sha ON documenti(sha256);
CREATE TABLE documentiCollegamenti (
  documentoId INTEGER NOT NULL REFERENCES documenti(id) ON DELETE CASCADE,
  ambito TEXT NOT NULL CHECK (ambito IN ('movimento','persona','volontario','evento','raccolta','cinquepermille')),
  riferimentoId INTEGER NOT NULL,
  PRIMARY KEY (documentoId, ambito, riferimentoId)
);
CREATE INDEX ix_doccoll_rif ON documentiCollegamenti(ambito, riferimentoId);
CREATE TRIGGER tr_movimenti_doc AFTER DELETE ON movimenti BEGIN
  DELETE FROM documentiCollegamenti WHERE ambito = 'movimento' AND riferimentoId = OLD.id;
END;
CREATE TRIGGER tr_eventi_doc AFTER DELETE ON eventi BEGIN
  DELETE FROM documentiCollegamenti WHERE ambito = 'evento' AND riferimentoId = OLD.id;
END;
CREATE TRIGGER tr_raccolte_doc AFTER DELETE ON raccolteFondi BEGIN
  DELETE FROM documentiCollegamenti WHERE ambito = 'raccolta' AND riferimentoId = OLD.id;
END;
CREATE TRIGGER tr_volontari_doc AFTER DELETE ON volontari BEGIN
  DELETE FROM documentiCollegamenti WHERE ambito = 'volontario' AND riferimentoId = OLD.id;
END;

CREATE TABLE turni (
  id INTEGER PRIMARY KEY,
  titolo TEXT NOT NULL,
  data TEXT NOT NULL,
  oraInizio TEXT NOT NULL,
  oraFine TEXT NOT NULL,
  luogo TEXT NOT NULL DEFAULT '',
  attivita TEXT NOT NULL DEFAULT '',
  eventoId INTEGER REFERENCES eventi(id) ON DELETE SET NULL,
  postiRichiesti INTEGER NOT NULL DEFAULT 1 CHECK (postiRichiesti >= 1),
  note TEXT,
  CHECK (oraFine > oraInizio)
);
CREATE INDEX ix_turni_data ON turni(data);
CREATE TABLE turniPartecipazioni (
  turnoId INTEGER NOT NULL REFERENCES turni(id) ON DELETE CASCADE,
  volontarioId INTEGER NOT NULL REFERENCES volontari(id) ON DELETE CASCADE,
  stato TEXT NOT NULL DEFAULT 'assegnato' CHECK (stato IN ('disponibile','assegnato','presente','assente')),
  minuti INTEGER CHECK (minuti IS NULL OR minuti >= 0),
  note TEXT,
  PRIMARY KEY (turnoId, volontarioId)
);
`,
  },
  {
    versione: 4,
    descrizione:
      'Registro dei volontari inalterabile: numero di iscrizione, storico concatenato, niente cancellazioni',
    sql: `
ALTER TABLE volontari ADD COLUMN numero INTEGER;
UPDATE volontari SET numero = (
  SELECT COUNT(*) FROM volontari v2
   WHERE v2.dataInizio < volontari.dataInizio OR (v2.dataInizio = volontari.dataInizio AND v2.id <= volontari.id)
);
CREATE UNIQUE INDEX ux_volontari_numero ON volontari(numero);

CREATE TABLE volontariStorico (
  id INTEGER PRIMARY KEY,
  volontarioId INTEGER NOT NULL REFERENCES volontari(id),
  quando TEXT NOT NULL,
  operazione TEXT NOT NULL CHECK (operazione IN ('iscrizione','modifica','cancellazione','riattivazione')),
  dati TEXT NOT NULL,
  impronta TEXT NOT NULL UNIQUE
);
CREATE INDEX ix_volontariStorico_volontario ON volontariStorico(volontarioId);

CREATE TRIGGER tr_volontari_no_delete BEFORE DELETE ON volontari BEGIN
  SELECT RAISE(ABORT, 'Le iscrizioni nel registro dei volontari non si eliminano: indica la data di fine attività.');
END;
CREATE TRIGGER tr_volontari_numero BEFORE UPDATE OF numero ON volontari
  WHEN OLD.numero IS NOT NULL AND NEW.numero IS NOT OLD.numero BEGIN
  SELECT RAISE(ABORT, 'Il numero di iscrizione nel registro dei volontari non si modifica.');
END;
CREATE TRIGGER tr_volontariStorico_no_update BEFORE UPDATE ON volontariStorico BEGIN
  SELECT RAISE(ABORT, 'Lo storico del registro dei volontari non si modifica.');
END;
CREATE TRIGGER tr_volontariStorico_no_delete BEFORE DELETE ON volontariStorico BEGIN
  SELECT RAISE(ABORT, 'Lo storico del registro dei volontari non si cancella.');
END;
`,
  },
  {
    versione: 5,
    descrizione: 'Storni e rimborsi: movimenti che riducono una categoria del tipo opposto',
    sql: `
ALTER TABLE movimenti ADD COLUMN storno INTEGER NOT NULL DEFAULT 0
  CHECK (storno IN (0, 1) AND (storno = 0 OR tipo <> 'giroconto'));
`,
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
