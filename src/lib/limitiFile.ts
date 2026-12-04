// SPDX-License-Identifier: EUPL-1.2
/**
 * Limiti per i file scelti dall'utente (che possono arrivare da terzi): dimensioni massime e
 * controllo preventivo degli archivi ZIP (.xlsx) contro le "bombe di decompressione".
 */

const MB = 1024 * 1024;

/** Fogli di calcolo da importare (.xlsx, .csv). */
export const DIMENSIONE_MASSIMA_FOGLIO = 20 * MB;
export const RIGHE_MASSIME_FOGLIO = 50_000;
export const COLONNE_MASSIME_FOGLIO = 200;
export const LUNGHEZZA_MASSIMA_CELLA = 10_000;

export interface LimitiZip {
  maxVoci: number;
  /** Byte totali dopo la decompressione. */
  maxEspansi: number;
  /** Rapporto massimo tra dimensione espansa e compressa di una voce. */
  maxRapporto: number;
}

export const LIMITI_XLSX: LimitiZip = { maxVoci: 2_000, maxEspansi: 200 * MB, maxRapporto: 1000 };

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)) + b[i + 3] * 0x1000000;

/**
 * Legge l'indice centrale di un file ZIP (senza decomprimere nulla) e restituisce un messaggio
 * d'errore se il contenuto dichiarato supera i limiti, altrimenti null.
 */
export function controllaZip(bytes: Uint8Array, limiti: LimitiZip = LIMITI_XLSX): string | null {
  const nonValido = 'Il file non è un .xlsx valido.';
  // record "end of central directory": negli ultimi 22 + 65535 byte (commento facoltativo)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return nonValido;
  const voci = u16(bytes, eocd + 10);
  const inizio = u32(bytes, eocd + 16);
  // ZIP64 (valori a 0xFFFF / 0xFFFFFFFF): non serve per un foglio di calcolo legittimo
  if (voci === 0xffff || inizio === 0xffffffff) return 'Il file è troppo grande per essere importato.';
  if (voci > limiti.maxVoci) return 'Il file contiene troppi elementi per essere importato.';
  let pos = inizio;
  let totale = 0;
  for (let n = 0; n < voci; n++) {
    if (pos + 46 > bytes.length || u32(bytes, pos) !== 0x02014b50) return nonValido;
    const compressi = u32(bytes, pos + 20);
    const espansi = u32(bytes, pos + 24);
    if (compressi === 0xffffffff || espansi === 0xffffffff)
      return 'Il file è troppo grande per essere importato.';
    totale += espansi;
    if (totale > limiti.maxEspansi) return 'Il contenuto del file è troppo grande per essere importato.';
    if (espansi > 1024 * 1024 && espansi / Math.max(compressi, 1) > limiti.maxRapporto)
      return 'Il file è compresso in modo anomalo e non può essere importato.';
    pos += 46 + u16(bytes, pos + 28) + u16(bytes, pos + 30) + u16(bytes, pos + 32);
  }
  return null;
}

/** Controlla le dimensioni della matrice letta da un foglio; restituisce un messaggio o null. */
export function controllaMatrice(righe: number, colonne: number): string | null {
  if (righe > RIGHE_MASSIME_FOGLIO)
    return `Il file ha troppe righe (massimo ${RIGHE_MASSIME_FOGLIO.toLocaleString('it-IT')}): dividilo in più file.`;
  if (colonne > COLONNE_MASSIME_FOGLIO)
    return `Il file ha troppe colonne (massimo ${COLONNE_MASSIME_FOGLIO}).`;
  return null;
}
