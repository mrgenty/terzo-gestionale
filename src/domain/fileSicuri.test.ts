// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import {
  estensioneConsentita,
  nomeFileSicuro,
  riferimentoAllegatoValido,
  verificaDocumento,
} from './fileSicuri';
import { istruzioneInsert, istruzioneUpdate } from '@/data/repo/comune';

const b = (s: string | number[]) => (typeof s === 'string' ? new TextEncoder().encode(s) : new Uint8Array(s));

describe('file dei documenti', () => {
  it('rifiuta estensioni attive, eseguibili o collegamenti', () => {
    for (const nome of [
      'a.exe',
      'a.com',
      'a.bat',
      'a.cmd',
      'a.ps1',
      'a.lnk',
      'a.url',
      'a.scr',
      'a.msi',
      'a.js',
      'a.vbs',
      'a.hta',
      'a.desktop',
      'a.pdf.exe',
      'a.docm',
      'a.html',
      'senza-estensione',
      'a.pdf.',
      'a.pdf ',
      '..\\a.pdf',
      'dir/a.pdf',
      'C:a.pdf',
      'a\u0000.pdf',
    ])
      expect(estensioneConsentita(nome), nome).toBeNull();
  });

  it('accetta i formati passivi in elenco, senza distinguere maiuscole', () => {
    expect(estensioneConsentita('Fattura.PDF')).toBe('pdf');
    expect(estensioneConsentita('foto.jpeg')).toBe('jpeg');
    expect(estensioneConsentita('note.txt')).toBe('txt');
  });

  it('richiede che il contenuto corrisponda all’estensione', () => {
    expect(verificaDocumento('f.pdf', b('%PDF-1.7\n...'))).toMatchObject({
      valido: true,
      mime: 'application/pdf',
    });
    expect(verificaDocumento('f.pdf', b('MZ\u0090\u0000'))).toMatchObject({ valido: false });
    expect(verificaDocumento('f.png', b([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toMatchObject({
      valido: true,
    });
    expect(verificaDocumento('f.png', b('%PDF-'))).toMatchObject({ valido: false });
    expect(verificaDocumento('f.jpg', b([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ valido: true });
    expect(verificaDocumento('f.docx', b([0x50, 0x4b, 0x03, 0x04]))).toMatchObject({ valido: true });
    expect(verificaDocumento('f.txt', b('testo'))).toMatchObject({ valido: true });
    expect(verificaDocumento('f.txt', b([0x4d, 0x5a, 0x00, 0x01]))).toMatchObject({ valido: false });
  });

  it('accetta testo UTF-16 con BOM, ma non un binario travestito', () => {
    const utf16le = (s: string) => {
      const out = [0xff, 0xfe];
      for (const c of s) out.push(c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8);
      return new Uint8Array(out);
    };
    const utf16be = (s: string) => {
      const out = [0xfe, 0xff];
      for (const c of s) out.push(c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff);
      return new Uint8Array(out);
    };
    expect(verificaDocumento('note.txt', utf16le('Verbale assemblea'))).toMatchObject({ valido: true });
    expect(verificaDocumento('note.txt', utf16be('Verbale assemblea'))).toMatchObject({ valido: true });
    expect(verificaDocumento('note.txt', b([0xff, 0xfe, 0x00, 0x00, 0x41, 0x00]))).toMatchObject({
      valido: false,
    });
  });

  it('il nome della copia temporanea ha solo caratteri semplici e l’estensione verificata', () => {
    expect(nomeFileSicuro('Fattura n. 12/2026 (copia).pdf', 'pdf')).toBe('Fattura n_ 12_2026 _copia.pdf');
    expect(nomeFileSicuro('...', 'pdf')).toBe('documento.pdf');
  });

  it('riferimenti degli allegati: solo nomi di file semplici', () => {
    expect(riferimentoAllegatoValido('1712345678-scontrino.jpg')).toBe(true);
    expect(riferimentoAllegatoValido('..\\..\\Windows\\System32\\calc.exe')).toBe(false);
    expect(riferimentoAllegatoValido('C:\\Windows\\notepad.exe')).toBe(false);
    expect(riferimentoAllegatoValido('..a.pdf')).toBe(false);
  });

  it('Annulla: nomi di tabelle e colonne letti dal database devono essere identificatori semplici', () => {
    expect(istruzioneInsert('movimenti', { id: 1, descrizione: 'x' }).sql).toBe(
      'INSERT INTO movimenti (id, descrizione) VALUES (?, ?)',
    );
    expect(() => istruzioneInsert('movimenti', { 'a) VALUES (1); DROP TABLE ente; --': 1 })).toThrow(
      /Nome SQL non valido/,
    );
    expect(() => istruzioneUpdate('movimenti; DROP TABLE ente', 1, { a: 1 })).toThrow(/Nome SQL non valido/);
  });
});
