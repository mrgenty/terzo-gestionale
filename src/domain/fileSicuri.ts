// SPDX-License-Identifier: EUPL-1.2
/**
 * Controlli sui file dell'archivio documentale prima di passarli al sistema operativo.
 * Un backup può arrivare da terzi: nome, tipo e contenuto dei documenti non sono affidabili.
 * Si aprono con il programma predefinito solo formati "passivi" in elenco, il cui contenuto
 * corrisponde davvero all'estensione dichiarata.
 */

export interface FormatoDocumento {
  mime: string;
  /** Verifica la firma del contenuto (primi byte). */
  firma: (b: Uint8Array) => boolean;
}

const inizia = (b: Uint8Array, firma: readonly number[], da = 0) =>
  b.length >= da + firma.length && firma.every((x, i) => b[da + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const MARCHI_HEIF = ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis'];

/**
 * Testo semplice: niente caratteri nulli nei primi 64 KB. In UTF-16 (riconosciuto dal BOM) i caratteri
 * ASCII contengono byte a zero: si controlla il testo decodificato, non i byte.
 */
const testoSemplice = (b: Uint8Array) => {
  const inizio = b.subarray(0, 65536);
  const codifica =
    inizio[0] === 0xff && inizio[1] === 0xfe
      ? 'utf-16le'
      : inizio[0] === 0xfe && inizio[1] === 0xff
        ? 'utf-16be'
        : null;
  if (!codifica) return !inizio.includes(0);
  const testo = new TextDecoder(codifica).decode(inizio.subarray(2, 2 + ((inizio.length - 2) & ~1)));
  return !testo.includes('\u0000');
};

export const FORMATI_DOCUMENTO: Record<string, FormatoDocumento> = {
  // la specifica PDF ammette l'intestazione entro i primi 1024 byte
  pdf: {
    mime: 'application/pdf',
    firma: (b) => {
      const f = ascii('%PDF-');
      for (let i = 0; i <= Math.min(1024, b.length - f.length); i++) if (inizia(b, f, i)) return true;
      return false;
    },
  },
  png: { mime: 'image/png', firma: (b) => inizia(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { mime: 'image/jpeg', firma: (b) => inizia(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', firma: (b) => inizia(b, [0xff, 0xd8, 0xff]) },
  webp: {
    mime: 'image/webp',
    firma: (b) => inizia(b, ascii('RIFF')) && inizia(b, ascii('WEBP'), 8),
  },
  heic: {
    mime: 'image/heic',
    firma: (b) =>
      inizia(b, ascii('ftyp'), 4) &&
      MARCHI_HEIF.includes(String.fromCharCode(...b.subarray(8, 12)).toLowerCase()),
  },
  doc: { mime: 'application/msword', firma: (b) => inizia(b, OLE) },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    firma: (b) => inizia(b, ZIP),
  },
  xlsx: {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    firma: (b) => inizia(b, ZIP),
  },
  odt: { mime: 'application/vnd.oasis.opendocument.text', firma: (b) => inizia(b, ZIP) },
  ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', firma: (b) => inizia(b, ZIP) },
  txt: { mime: 'text/plain', firma: testoSemplice },
};

export const ESTENSIONI_DOCUMENTO = Object.keys(FORMATI_DOCUMENTO);

/** Estensione (minuscola) se il nome è accettabile, altrimenti null. */
export function estensioneConsentita(nome: string): string | null {
  // niente percorsi, caratteri di controllo o nomi che finiscono con punti/spazi (ignorati da Windows)
  if (
    !nome ||
    nome.length > 255 ||
    /[\\/:*?"<>|]/.test(nome) ||
    [...nome].some((c) => c.charCodeAt(0) < 32) ||
    /[. ]$/.test(nome)
  )
    return null;
  const m = /\.([a-z0-9]+)$/i.exec(nome);
  const est = m?.[1].toLowerCase();
  return est && est in FORMATI_DOCUMENTO ? est : null;
}

export type EsitoDocumento =
  | { valido: true; estensione: string; mime: string }
  | { valido: false; motivo: string };

/** Verifica nome e contenuto di un documento: estensione in elenco e firma corrispondente. */
export function verificaDocumento(nome: string, bytes: Uint8Array): EsitoDocumento {
  const est = estensioneConsentita(nome);
  if (!est)
    return {
      valido: false,
      motivo: `Tipo di file non consentito («${nome}»): sono ammessi solo ${ESTENSIONI_DOCUMENTO.join(', ')}.`,
    };
  const f = FORMATI_DOCUMENTO[est];
  if (!f.firma(bytes))
    return { valido: false, motivo: `Il contenuto di «${nome}» non corrisponde a un file .${est}.` };
  return { valido: true, estensione: est, mime: f.mime };
}

/** Nome sicuro per la copia temporanea su disco: caratteri semplici ed estensione già verificata. */
export function nomeFileSicuro(nome: string, estensione: string): string {
  const base =
    nome
      .replace(/\.[^.]*$/, '')
      .normalize('NFKD')
      .replace(/[^\w\- ]+/g, '_')
      .replace(/^[_ ]+|[_ ]+$/g, '')
      .slice(0, 80) || 'documento';
  return `${base}.${estensione}`;
}

/**
 * Riferimento di un allegato del vecchio tipo (file nella cartella dell'ente): solo un nome di file
 * semplice, senza percorsi, con estensione consentita.
 */
export function riferimentoAllegatoValido(rif: string): boolean {
  return !rif.includes('..') && estensioneConsentita(rif) !== null;
}
