// SPDX-License-Identifier: EUPL-1.2
/**
 * Archivio documentale. I file sono salvati nel database (BLOB): finiscono nei backup, viaggiano
 * con l'ente e non dipendono da cartelle esterne. I collegamenti legano un documento a movimenti,
 * persone (anche fornitori), volontari, eventi, raccolte fondi e annualità del 5 per mille.
 */
import type { DataISO } from '@/domain/date';
import {
  estensioneConsentita,
  FORMATI_DOCUMENTO,
  nomeFileSicuro,
  verificaDocumento,
} from '@/domain/fileSicuri';
import type { Db } from '../db';
import { ErroreUtente, notificaModifica, prossimoId } from './comune';

export const DIMENSIONE_MASSIMA_DOCUMENTO = 10 * 1024 * 1024;

export const CLASSI_DOCUMENTO = [
  { valore: 'fattura', etichetta: 'Fattura o ricevuta fiscale' },
  { valore: 'scontrino', etichetta: 'Scontrino' },
  { valore: 'ricevuta', etichetta: 'Ricevuta' },
  { valore: 'contratto', etichetta: 'Contratto o convenzione' },
  { valore: 'polizza', etichetta: 'Polizza assicurativa' },
  { valore: 'verbale', etichetta: 'Verbale o delibera' },
  { valore: 'giustificativo5x1000', etichetta: 'Giustificativo 5 per mille' },
  { valore: 'raccoltafondi', etichetta: 'Documentazione raccolta fondi' },
  { valore: 'identita', etichetta: "Documento d'identità" },
  { valore: 'altro', etichetta: 'Altro' },
] as const;

export type AmbitoDocumento =
  | 'movimento'
  | 'persona'
  | 'volontario'
  | 'evento'
  | 'raccolta'
  | 'cinquepermille';

export interface Documento {
  id: number;
  titolo: string;
  classe: string;
  numero: string | null;
  dataDocumento: DataISO | null;
  scadenza: DataISO | null;
  note: string | null;
  nomeFile: string;
  mime: string;
  dimensione: number;
  sha256: string;
  creatoIl: string;
}

export interface DocumentoConCollegamenti extends Documento {
  collegamenti: { ambito: AmbitoDocumento; riferimentoId: number }[];
}

export const mimeDaNome = (nome: string) => {
  const est = estensioneConsentita(nome);
  return est ? FORMATI_DOCUMENTO[est].mime : 'application/octet-stream';
};

const esadecimale = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, '0');
  return s;
};
const daEsadecimale = (s: string) => {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
};

export async function impronta(bytes: Uint8Array): Promise<string> {
  return esadecimale(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)));
}

export async function elencoDocumenti(db: Db): Promise<DocumentoConCollegamenti[]> {
  const docs = await db.select<Documento>(
    'SELECT id, titolo, classe, numero, dataDocumento, scadenza, note, nomeFile, mime, dimensione, sha256, creatoIl FROM documenti ORDER BY COALESCE(dataDocumento, substr(creatoIl, 1, 10)) DESC, id DESC',
  );
  const coll = await db.select<{ documentoId: number; ambito: AmbitoDocumento; riferimentoId: number }>(
    'SELECT documentoId, ambito, riferimentoId FROM documentiCollegamenti',
  );
  const per = new Map<number, DocumentoConCollegamenti['collegamenti']>();
  for (const c of coll)
    per.set(c.documentoId, [
      ...(per.get(c.documentoId) ?? []),
      { ambito: c.ambito, riferimentoId: c.riferimentoId },
    ]);
  return docs.map((d) => ({ ...d, collegamenti: per.get(d.id) ?? [] }));
}

export async function documentiCollegati(
  db: Db,
  ambito: AmbitoDocumento,
  riferimentoId: number,
): Promise<Documento[]> {
  return db.select<Documento>(
    `SELECT d.id, d.titolo, d.classe, d.numero, d.dataDocumento, d.scadenza, d.note, d.nomeFile, d.mime, d.dimensione, d.sha256, d.creatoIl
       FROM documenti d JOIN documentiCollegamenti c ON c.documentoId = d.id
      WHERE c.ambito = ? AND c.riferimentoId = ? ORDER BY d.id DESC`,
    [ambito, riferimentoId],
  );
}

export interface NuovoDocumento {
  titolo: string;
  classe: string;
  numero?: string | null;
  dataDocumento?: DataISO | null;
  scadenza?: DataISO | null;
  note?: string | null;
  nomeFile: string;
  bytes: Uint8Array;
  collegamenti?: { ambito: AmbitoDocumento; riferimentoId: number }[];
}

/**
 * Controlla che un file si possa archiviare (non vuoto, entro 10 MB, formato consentito e
 * contenuto coerente). Da chiamare anche PRIMA di scritture collegate, per non lasciarle a metà.
 */
export function controllaDocumento(
  nomeFile: string,
  bytes: Uint8Array,
): { estensione: string; mime: string } {
  if (!bytes.length) throw new ErroreUtente('Il file è vuoto.');
  if (bytes.length > DIMENSIONE_MASSIMA_DOCUMENTO) {
    throw new ErroreUtente(
      'Il file supera i 10 MB: riducilo (per esempio scansionando a risoluzione più bassa) e riprova.',
    );
  }
  const verifica = verificaDocumento(nomeFile, bytes);
  if (!verifica.valido) throw new ErroreUtente(verifica.motivo);
  return verifica;
}

/**
 * Archivia un file. Se lo stesso file (stessa impronta SHA-256) è già in archivio non lo duplica:
 * aggiunge solo i nuovi collegamenti al documento esistente.
 */
export async function archiviaDocumento(
  db: Db,
  d: NuovoDocumento,
): Promise<{ id: number; esistente: boolean }> {
  const verifica = controllaDocumento(d.nomeFile, d.bytes);
  const sha = await impronta(d.bytes);
  const gia = (
    await db.select<{ id: number }>('SELECT id FROM documenti WHERE sha256 = ? LIMIT 1', [sha])
  )[0];
  const id = gia?.id ?? (await prossimoId(db, 'documenti'));
  const istruzioni = [];
  if (!gia) {
    istruzioni.push({
      sql: `INSERT INTO documenti (id, titolo, classe, numero, dataDocumento, scadenza, note, nomeFile, mime, dimensione, sha256, contenuto)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unhex(?))`,
      params: [
        id,
        d.titolo.trim() || d.nomeFile,
        d.classe,
        d.numero ?? null,
        d.dataDocumento ?? null,
        d.scadenza ?? null,
        d.note ?? null,
        d.nomeFile,
        verifica.mime,
        d.bytes.length,
        sha,
        esadecimale(d.bytes),
      ],
    });
  }
  for (const c of d.collegamenti ?? []) {
    istruzioni.push({
      sql: 'INSERT OR IGNORE INTO documentiCollegamenti (documentoId, ambito, riferimentoId) VALUES (?, ?, ?)',
      params: [id, c.ambito, c.riferimentoId],
    });
  }
  if (istruzioni.length) await db.batch(istruzioni);
  notificaModifica('documenti');
  return { id, esistente: !!gia };
}

export async function contenutoDocumento(
  db: Db,
  id: number,
): Promise<{ nomeFile: string; mime: string; bytes: Uint8Array }> {
  const r = (
    await db.select<{ nomeFile: string; mime: string; hex: string; sha256: string }>(
      'SELECT nomeFile, mime, hex(contenuto) AS hex, sha256 FROM documenti WHERE id = ?',
      [id],
    )
  )[0];
  if (!r) throw new ErroreUtente('Documento inesistente.');
  const bytes = daEsadecimale(r.hex);
  // verifica di integrità: il file letto deve avere la stessa impronta di quando è stato archiviato
  if ((await impronta(bytes)) !== String(r.sha256).toLowerCase())
    throw new ErroreUtente('Il documento risulta danneggiato.');
  // il database può venire da un backup di terzi: nome e tipo memorizzati non sono affidabili.
  // Si ricavano di nuovo da nome e contenuto, e si apre solo un formato consentito e coerente.
  const verifica = verificaDocumento(String(r.nomeFile), bytes);
  if (!verifica.valido) throw new ErroreUtente(`Il documento non può essere aperto. ${verifica.motivo}`);
  return {
    nomeFile: nomeFileSicuro(String(r.nomeFile), verifica.estensione),
    mime: verifica.mime,
    bytes,
  };
}

export async function aggiornaDocumento(
  db: Db,
  id: number,
  v: Partial<Pick<Documento, 'titolo' | 'classe' | 'numero' | 'dataDocumento' | 'scadenza' | 'note'>>,
) {
  const campi = Object.entries(v).filter(([, x]) => x !== undefined);
  if (!campi.length) return;
  await db.execute(`UPDATE documenti SET ${campi.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, [
    ...campi.map(([, x]) => (x as string | null) ?? null),
    id,
  ]);
  notificaModifica('documenti');
}

export async function collegaDocumento(
  db: Db,
  documentoId: number,
  ambito: AmbitoDocumento,
  riferimentoId: number,
) {
  await db.execute(
    'INSERT OR IGNORE INTO documentiCollegamenti (documentoId, ambito, riferimentoId) VALUES (?, ?, ?)',
    [documentoId, ambito, riferimentoId],
  );
  notificaModifica('documenti');
}

export async function scollegaDocumento(
  db: Db,
  documentoId: number,
  ambito: AmbitoDocumento,
  riferimentoId: number,
) {
  await db.execute(
    'DELETE FROM documentiCollegamenti WHERE documentoId = ? AND ambito = ? AND riferimentoId = ?',
    [documentoId, ambito, riferimentoId],
  );
  notificaModifica('documenti');
}

/** Eliminazione definitiva (irreversibile: va confermata nell'interfaccia). */
export async function eliminaDocumento(db: Db, id: number) {
  await db.batch([
    { sql: 'DELETE FROM documentiCollegamenti WHERE documentoId = ?', params: [id] },
    { sql: 'DELETE FROM documenti WHERE id = ?', params: [id] },
  ]);
  notificaModifica('documenti');
}

/** Uscite dell'esercizio senza alcun giustificativo collegato (né archivio né allegato del vecchio tipo). */
export async function usciteSenzaGiustificativo(db: Db, esercizioId: number) {
  return db.select<{ id: number; data: string; descrizione: string; importo: number }>(
    `SELECT m.id, m.data, m.descrizione, m.importo FROM movimenti m
      WHERE m.esercizioId = ? AND m.tipo = 'uscita' AND m.allegato IS NULL
        AND NOT EXISTS (SELECT 1 FROM documentiCollegamenti c WHERE c.ambito = 'movimento' AND c.riferimentoId = m.id)
      ORDER BY m.data`,
    [esercizioId],
  );
}
