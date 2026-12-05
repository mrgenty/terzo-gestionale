-- SPDX-License-Identifier: EUPL-1.2
-- Account, dispositivi, sessioni, inviti ed enti. Nessun dato in chiaro degli enti: nomi,
-- etichette e chiavi sono cifrati sul PC; delle chiavi di accesso si conserva solo l'impronta.

CREATE TABLE account (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  sale TEXT NOT NULL,                 -- base64, sale di Argon2id scelto dal programma
  impronta_accesso TEXT NOT NULL,     -- SHA-256 esadecimale della chiave di accesso
  generazione INTEGER NOT NULL DEFAULT 0, -- cambia a ogni cambio password o recupero
  eliminazione TEXT,                  -- valorizzata quando inizia l'eliminazione dell'account
  creato TEXT NOT NULL
);

CREATE TABLE inviti (
  impronta TEXT PRIMARY KEY,          -- SHA-256 esadecimale del codice di invito
  email TEXT,                         -- se valorizzata, l'invito vale solo per questo indirizzo
  scade TEXT NOT NULL,
  usato_da TEXT REFERENCES account (id) ON DELETE SET NULL,
  usato_il TEXT                       -- valorizzato all'uso: resta anche se l'account viene eliminato
);

CREATE TABLE dispositivi (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  etichetta TEXT NOT NULL,            -- base64, cifrata (es. «PC ufficio»)
  creato TEXT NOT NULL,
  ultimo_uso TEXT NOT NULL
);
CREATE INDEX dispositivi_account ON dispositivi (account_id);

CREATE TABLE sessioni (
  impronta TEXT PRIMARY KEY,          -- SHA-256 esadecimale del token
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  dispositivo_id TEXT NOT NULL REFERENCES dispositivi (id) ON DELETE CASCADE,
  scade TEXT NOT NULL,
  generazione INTEGER NOT NULL        -- generazione delle chiavi dell'account alla creazione
);
CREATE INDEX sessioni_account ON sessioni (account_id);

CREATE TABLE enti (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES account (id) ON DELETE CASCADE,
  nome TEXT NOT NULL,                 -- base64, cifrato
  chiave_principale TEXT NOT NULL,    -- base64, chiave dell'ente protetta con la chiave principale
  chiave_recupero TEXT NOT NULL,      -- base64, chiave dell'ente protetta con la chiave di recupero
  impronta_recupero TEXT NOT NULL,    -- SHA-256 esadecimale della prova di recupero
  creato TEXT NOT NULL
);
CREATE INDEX enti_account ON enti (account_id);
