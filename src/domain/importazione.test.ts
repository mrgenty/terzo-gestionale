// SPDX-License-Identifier: EUPL-1.2
import { abbinaColonne, CAMPI_MOVIMENTI, CAMPI_SOCI, validaMovimenti, validaSoci } from './importazione';

describe('import soci', () => {
  const intestazioni = [
    'N. Tessera',
    'Cognome',
    'Nome',
    'Codice Fiscale',
    'E-mail',
    'Data iscrizione',
    'Cellulare',
  ];
  it('abbina automaticamente le colonne', () => {
    const m = abbinaColonne(intestazioni, CAMPI_SOCI);
    expect(m).toMatchObject({
      numeroTessera: 0,
      cognome: 1,
      nome: 2,
      codiceFiscale: 3,
      email: 4,
      dataAmmissione: 5,
      telefono: 6,
    });
    expect(m.indirizzo).toBe(-1);
  });
  it('valida righe e segnala errori', () => {
    const m = abbinaColonne(intestazioni, CAMPI_SOCI);
    const righe = [
      [1, 'Rossi', 'Mario', 'RSSMRA80A01H501U', 'm@r.it', '01/02/2020', '333'],
      [2, 'Bianchi', '', '', '', '', ''],
      [3, 'Verdi', 'Anna', 'XXX', 'non-email', '31/02/2020', ''],
      [1, 'Neri', 'Luca', '', '', '', ''],
      ['', '', '', '', '', '', ''],
      [4, 'Gialli', 'Sara', 'RSSMRA80A01H501U', '', '', ''],
      [5, 'Blu', 'Ugo', '', '', new Date(Date.UTC(2021, 4, 3)), ''],
    ];
    const r = validaSoci(righe, m, { tessereEsistenti: new Set([99]), cfEsistenti: new Set() });
    expect(r.valide.map((v) => v.cognome)).toEqual(['Rossi', 'Blu']);
    expect(r.valide[1].dataAmmissione).toBe('2021-05-03');
    expect(r.errori.map((e) => e.riga)).toEqual([3, 4, 5, 7]);
    expect(r.errori[0].messaggi).toContain('Nome mancante');
    expect(r.errori[1].messaggi.join()).toMatch(/Data ammissione non valida/);
    expect(r.errori[2].messaggi.join()).toMatch(/tessera 1 già usato/);
    expect(r.errori[3].messaggi.join()).toMatch(/già presente/);
  });
});

describe('import movimenti', () => {
  const ctx = {
    categorie: [
      { id: 1, nome: 'Affitto sede', tipo: 'uscita' as const },
      { id: 2, nome: 'Quote associative', tipo: 'entrata' as const },
    ],
    conti: [
      { id: 10, nome: 'Cassa contanti' },
      { id: 11, nome: 'Banca' },
    ],
    contoPredefinitoId: 11,
    esercizi: [
      { dataInizio: '2025-01-01', dataFine: '2025-12-31', stato: 'chiuso' as const },
      { dataInizio: '2026-01-01', dataFine: '2026-12-31', stato: 'aperto' as const },
    ],
  };
  it('importo con segno', () => {
    const intest = ['Data', 'Causale', 'Importo', 'Categoria', 'Conto'];
    const m = abbinaColonne(intest, CAMPI_MOVIMENTI);
    expect(m).toMatchObject({ data: 0, descrizione: 1, importo: 2, categoria: 3, conto: 4 });
    const r = validaMovimenti(
      [
        ['05/01/2026', 'Affitto gennaio', '-450,00', 'affitto sede', 'Banca'],
        ['10/01/2026', 'Quota Rossi', '30', 'Quote associative', 'cassa contanti'],
        ['10/01/2026', 'Quota Bianchi', 30, 'Affitto sede', 'Cassa'],
        ['10/01/2025', 'Esercizio chiuso', 30, '', ''],
        ['10/01/2030', 'Fuori esercizio', 30, '', ''],
        ['xx', '', 'abc', '', ''],
      ],
      m,
      ctx,
    );
    expect(r.valide).toHaveLength(3);
    expect(r.valide[0]).toMatchObject({
      tipo: 'uscita',
      importo: 45000,
      categoriaId: 1,
      contoId: 11,
      data: '2026-01-05',
    });
    expect(r.valide[1]).toMatchObject({ tipo: 'entrata', importo: 3000, categoriaId: 2, contoId: 10 });
    expect(r.valide[2].categoriaId).toBeNull();
    expect(r.valide[2].avvisi.join()).toMatch(/è di uscita/);
    expect(r.valide[2].avvisi.join()).toMatch(/Conto "Cassa" sconosciuto/);
    expect(r.errori.map((e) => e.riga)).toEqual([5, 6, 7]);
    expect(r.errori[2].messaggi).toEqual(
      expect.arrayContaining(['Data non valida: "xx"', 'Descrizione mancante', 'Importo non valido: "abc"']),
    );
  });
  it('colonne entrate/uscite separate', () => {
    const intest = ['Data', 'Descrizione', 'Entrate', 'Uscite'];
    const m = abbinaColonne(intest, CAMPI_MOVIMENTI);
    const r = validaMovimenti(
      [
        ['01/02/2026', 'Offerta', '50', ''],
        ['02/02/2026', 'Spesa', '', '20,5'],
        ['03/02/2026', 'Doppio', '1', '1'],
      ],
      m,
      ctx,
    );
    expect(r.valide.map((v) => [v.tipo, v.importo])).toEqual([
      ['entrata', 5000],
      ['uscita', 2050],
    ]);
    expect(r.errori[0].messaggi).toEqual(['La riga ha sia entrata sia uscita']);
  });
});

describe('import ripetuto', () => {
  const ctx = {
    categorie: [],
    conti: [{ id: 1, nome: 'Banca' }],
    contoPredefinitoId: 1,
    esercizi: [{ dataInizio: '2026-01-01', dataFine: '2026-12-31', stato: 'aperto' as const }],
  };
  const intest = ['Data', 'Descrizione', 'Importo'];
  const righe = [
    ['05/01/2026', 'Affitto gennaio', '-450,00'],
    ['06/01/2026', 'Offerta', '10'],
    ['06/01/2026', 'Offerta', '10'],
  ];
  it('riconosce i movimenti già presenti, rispettando i duplicati legittimi nel file', () => {
    const m = abbinaColonne(intest, CAMPI_MOVIMENTI);
    const esistenti = [
      { data: '2026-01-05', tipo: 'uscita', importo: 45000, contoId: 1, descrizione: 'AFFITTO gennaio' },
      { data: '2026-01-06', tipo: 'entrata', importo: 1000, contoId: 1, descrizione: 'Offerta' },
    ];
    const r = validaMovimenti(righe, m, { ...ctx, esistenti });
    expect(r.valide.map((v) => v.duplicato)).toEqual([true, true, false]);
    expect(validaMovimenti(righe, m, ctx).valide.every((v) => !v.duplicato)).toBe(true);
  });
  it('legge CSV con punto e virgola e importi italiani', async () => {
    const { leggiFoglio } = await import('@/lib/excel');
    const csv = 'Data;Descrizione;Importo\n05/01/2026;Affitto;-1.234,50\n06/01/2026;"Offerta; festa";10\n';
    const f = await leggiFoglio('movimenti.csv', new TextEncoder().encode(csv));
    const r = validaMovimenti(f.righe, abbinaColonne(f.intestazioni, CAMPI_MOVIMENTI), ctx);
    expect(r.errori).toEqual([]);
    expect(r.valide.map((v) => [v.descrizione, v.importo, v.tipo])).toEqual([
      ['Affitto', 123450, 'uscita'],
      ['Offerta; festa', 1000, 'entrata'],
    ]);
  }, 30_000);
});
