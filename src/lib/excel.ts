// SPDX-License-Identifier: EUPL-1.2
/** Export e import Excel (.xlsx) con ExcelJS; lettura CSV con PapaParse. */
import ExcelJS from 'exceljs';
import Papa from 'papaparse';
import type { DocumentoRendiconto, Riga } from '@/domain/rendiconto/documento';
import { formatData } from '@/domain/date';
import { NOTA_PROVVISORIO } from './pdf/documenti';
import {
  controllaMatrice,
  controllaZip,
  DIMENSIONE_MASSIMA_FOGLIO,
  LUNGHEZZA_MASSIMA_CELLA,
  RIGHE_MASSIME_FOGLIO,
} from './limitiFile';

const FORMATO_EURO = '#,##0.00;[Red]-#,##0.00';

export interface ColonnaExport<T> {
  titolo: string;
  valore: (r: T) => string | number | null | undefined;
  tipo?: 'testo' | 'euro' | 'data' | 'numero';
  larghezza?: number;
}

async function inBytes(wb: ExcelJS.Workbook): Promise<Uint8Array> {
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

function nuovoWorkbook() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Terzo Gestionale';
  wb.created = new Date();
  return wb;
}

/** Esporta una tabella qualsiasi (elenco soci, movimenti, …). Gli importi sono in centesimi. */
export async function esportaTabella<T>(
  titoloFoglio: string,
  colonne: ColonnaExport<T>[],
  righe: T[],
): Promise<Uint8Array> {
  const wb = nuovoWorkbook();
  const ws = wb.addWorksheet(titoloFoglio.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  ws.columns = colonne.map((c) => ({
    header: c.titolo,
    width: c.larghezza ?? (c.tipo === 'euro' ? 14 : c.tipo === 'data' ? 12 : 24),
    style: c.tipo === 'euro' ? { numFmt: FORMATO_EURO } : c.tipo === 'data' ? { numFmt: 'dd/mm/yyyy' } : {},
  }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3EEE8' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of righe) {
    ws.addRow(
      colonne.map((c) => {
        const v = c.valore(r);
        if (v == null || v === '') return null;
        if (c.tipo === 'euro') return Number(v) / 100;
        if (c.tipo === 'data' && typeof v === 'string') {
          const [a, m, g] = v.split('-').map(Number);
          return new Date(Date.UTC(a, m - 1, g));
        }
        return v;
      }),
    );
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colonne.length } };
  return inBytes(wb);
}

/** Rendiconto (Mod. D o E) con la stessa struttura dell'anteprima e del PDF. */
export async function esportaRendiconto(
  doc: DocumentoRendiconto,
  intestazione: { ente: string; codiceFiscale: string; esercizio: string; precedente: string | null },
): Promise<Uint8Array> {
  const wb = nuovoWorkbook();
  const ws = wb.addWorksheet(`Modello ${doc.modello}`, {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [{ width: 52 }, { width: 14 }, { width: 14 }, { width: 52 }, { width: 14 }, { width: 14 }];
  const bordo: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF999999' } },
    bottom: { style: 'thin', color: { argb: 'FF999999' } },
    left: { style: 'thin', color: { argb: 'FF999999' } },
    right: { style: 'thin', color: { argb: 'FF999999' } },
  };
  let r = 1;
  const testo = (t: string, opz: Partial<ExcelJS.Font> = {}, unisci = 6) => {
    ws.mergeCells(r, 1, r, unisci);
    const c = ws.getCell(r, 1);
    c.value = t;
    c.font = opz;
    c.alignment = { wrapText: true, vertical: 'top' };
    r++;
  };
  testo(`${intestazione.ente} – C.F. ${intestazione.codiceFiscale}`, { bold: true, size: 12 });
  testo(
    `Esercizio ${intestazione.esercizio}${intestazione.precedente ? ` (confronto con ${intestazione.precedente})` : ''}`,
  );
  r++;
  if (doc.stato === 'provvisorio')
    testo(`PROVVISORIO – ${NOTA_PROVVISORIO}`, { bold: true, color: { argb: 'FF9A3412' } });
  testo(doc.intestazione, { bold: true, underline: true, size: 12 });
  testo(doc.titolo, { bold: true, size: 13 });
  testo(doc.sottotitolo, { italic: true });
  r++;

  const cella = (col: number, riga: Riga | null) => {
    const l = ws.getCell(r, col);
    const t = ws.getCell(r, col + 1);
    const t1 = ws.getCell(r, col + 2);
    for (const c of [l, t, t1]) c.border = bordo;
    if (!riga) return;
    l.value = riga.etichetta;
    l.alignment = { wrapText: true, horizontal: riga.destra ? 'right' : 'left', vertical: 'top' };
    l.font = { bold: riga.stile === 'titolo' || riga.stile === 'totaleGenerale' };
    if (riga.t != null) t.value = riga.t / 100;
    if (riga.t1 != null && doc.conPrecedente) t1.value = riga.t1 / 100;
    for (const c of [t, t1]) {
      c.numFmt = FORMATO_EURO;
      c.font = { bold: riga.stile !== 'voce' };
    }
  };
  const intestazioneDoppia = (sx: string, dx: string) => {
    const valori = [sx, doc.colonne[0], doc.colonne[1], dx, doc.colonne[0], doc.colonne[1]];
    valori.forEach((v, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = v;
      c.font = { bold: true };
      c.border = bordo;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3EEE8' } };
      if (i % 3) c.alignment = { horizontal: 'center' };
    });
    r++;
  };

  for (const tab of doc.tabelle) {
    if (tab.tipo === 'doppia') {
      intestazioneDoppia(tab.intestazioneSx, tab.intestazioneDx);
      for (const [sx, dx] of tab.righe) {
        cella(1, sx);
        cella(4, dx);
        r++;
      }
    } else {
      ws.mergeCells(r, 1, r, 4);
      ws.getCell(r, 5).value = doc.colonne[0];
      ws.getCell(r, 6).value = doc.colonne[1];
      for (const c of [5, 6]) {
        ws.getCell(r, c).font = { bold: true };
        ws.getCell(r, c).alignment = { horizontal: 'center' };
        ws.getCell(r, c).border = bordo;
      }
      r++;
      for (const riga of tab.righe) {
        ws.mergeCells(r, 1, r, 4);
        const l = ws.getCell(r, 1);
        l.value = riga.etichetta;
        l.border = bordo;
        l.font = { bold: riga.stile === 'titolo' || riga.stile === 'totaleGenerale' };
        const t = ws.getCell(r, 5);
        const t1 = ws.getCell(r, 6);
        if (riga.t != null) t.value = riga.t / 100;
        if (riga.t1 != null && doc.conPrecedente) t1.value = riga.t1 / 100;
        for (const c of [t, t1]) {
          c.numFmt = FORMATO_EURO;
          c.border = bordo;
        }
        r++;
      }
    }
    r++;
  }
  testo(`${doc.titoloFigurativi} (1)`, { bold: true });
  intestazioneDoppia(doc.figurativi.intestazioneSx, doc.figurativi.intestazioneDx);
  for (const [sx, dx] of doc.figurativi.righe) {
    cella(1, sx);
    cella(4, dx);
    r++;
  }
  r++;
  testo(`(1) ${doc.notaFigurativi}`, { italic: true, size: 9 });
  for (const s of doc.sezioniTesto) {
    r++;
    testo(s.titolo, { bold: true });
    ws.getRow(r).height = 48;
    testo(s.testo);
  }
  r++;
  testo(`Generato con Terzo Gestionale il ${formatData(new Date().toISOString().slice(0, 10))}`, {
    size: 8,
    color: { argb: 'FF888888' },
  });
  return inBytes(wb);
}

/** Legge la prima pagina di un file .xlsx o .csv come matrice di celle (la prima riga sono le intestazioni). */
export async function leggiFoglio(
  nome: string,
  bytes: Uint8Array,
): Promise<{ intestazioni: string[]; righe: unknown[][] }> {
  const est = nome.split('.').pop()?.toLowerCase();
  if (bytes.length > DIMENSIONE_MASSIMA_FOGLIO)
    throw new Error(
      `Il file supera i ${DIMENSIONE_MASSIMA_FOGLIO / 1048576} MB: dividilo in più file e importali uno alla volta.`,
    );
  let matrice: unknown[][];
  if (est === 'csv' || est === 'txt') {
    let testoFile = new TextDecoder('utf-8').decode(bytes);
    if (testoFile.includes('FFFD')) testoFile = new TextDecoder('windows-1252').decode(bytes);
    const p = Papa.parse<string[]>(testoFile.replace(/^FEFF/, ''), {
      skipEmptyLines: 'greedy',
      delimiter: '',
      // si legge al massimo una riga oltre il limite, per poterlo segnalare
      preview: RIGHE_MASSIME_FOGLIO + 2,
    });
    matrice = p.data;
    const errore = controllaMatrice(
      matrice.length - 1,
      matrice.reduce((m, r) => Math.max(m, r.length), 0),
    );
    if (errore) throw new Error(errore);
  } else if (est === 'xlsx') {
    // indice dello ZIP controllato prima di decomprimere: niente "bombe di decompressione"
    const erroreZip = controllaZip(bytes);
    if (erroreZip) throw new Error(erroreZip);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );
    const ws = wb.worksheets[0];
    if (!ws) throw new Error('Il file non contiene fogli.');
    // dimensioni controllate prima di scorrere le celle (getCell crea le celle mancanti)
    const errore = controllaMatrice(ws.actualRowCount - 1, ws.columnCount);
    if (errore) throw new Error(errore);
    matrice = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const valori: unknown[] = [];
      for (let c = 1; c <= ws.columnCount; c++) {
        const v = row.getCell(c).value;
        valori.push(
          v && typeof v === 'object' && !(v instanceof Date)
            ? 'result' in v
              ? v.result
              : 'text' in v
                ? v.text
                : 'richText' in v
                  ? v.richText.map((t) => t.text).join('')
                  : String(v)
            : v,
        );
      }
      matrice.push(valori);
    });
  } else {
    throw new Error(
      'Formato non supportato: usa un file .xlsx o .csv (i vecchi .xls vanno salvati come .xlsx).',
    );
  }
  if (!matrice.length) throw new Error('Il file è vuoto.');
  if (matrice.some((r) => r.some((v) => typeof v === 'string' && v.length > LUNGHEZZA_MASSIMA_CELLA)))
    throw new Error(`Il file contiene celle con più di ${LUNGHEZZA_MASSIMA_CELLA} caratteri.`);
  const [intest, ...righe] = matrice;
  return { intestazioni: intest.map((x) => String(x ?? '').trim()), righe };
}
