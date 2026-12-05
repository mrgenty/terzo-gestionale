// SPDX-License-Identifier: EUPL-1.2
import { calcolaSaldi, verificaQuadratura } from './quadratura';
import {
  dateEsercizio,
  esercizioPerData,
  nomeEsercizio,
  pianificaChiusura,
  problemiBloccanti,
  assicuraModificabile,
  EsercizioChiusoError,
} from './esercizi';
import { prossimoNumero, verificaSequenza } from './numerazione';
import { backupDaEliminare, nomeFileBackup, analizzaNomeBackup } from './backup';
import { applicaAnonimizzazione, pianoAnonimizzazione } from './privacy';
import { suggerisciCategoria } from './suggerimento';
import { codiceFiscalePersonaValido, ibanValido, partitaIvaValida } from './validazione';
import { codiceFiscaleFittizio } from './demo';
import { morosi, situazioneQuote, statoSocioAl } from './soci';
import { verificaAssicurazioni } from './volontari';
import {
  scadenzaDepositoRunts,
  scadenzeAutomatiche,
  prossimeScadenze,
  valoreCampoTotaleEntrate,
} from './scadenze';
import { contenutoRicevuta } from './ricevute';
import type { Persona } from './types';

describe('quadratura dei conti', () => {
  const conti = [
    { id: 1, nome: 'Cassa' },
    { id: 2, nome: 'Banca' },
  ];
  const movimenti = [
    { tipo: 'entrata' as const, importo: 1000, contoId: 1, contoDestinazioneId: null },
    { tipo: 'uscita' as const, importo: 300, contoId: 2, contoDestinazioneId: null },
    { tipo: 'giroconto' as const, importo: 500, contoId: 2, contoDestinazioneId: 1 },
  ];
  it('saldo iniziale + entrate − uscite ± giroconti = saldo finale', () => {
    const s = calcolaSaldi(
      conti,
      movimenti,
      new Map([
        [1, 100],
        [2, 2000],
      ]),
      new Map([[2, 1200]]),
    );
    expect(s[0].saldoFinale).toBe(100 + 1000 + 500);
    expect(s[1].saldoFinale).toBe(2000 - 300 - 500);
    expect(s[1].differenza).toBe(0);
    const q = verificaQuadratura(s, 1000 - 300, new Set([1]));
    expect(q.girocontiBilanciati).toBe(true);
    expect(q.coerenteConAvanzo).toBe(true);
    expect(q.contiNonQuadrati).toHaveLength(0);
  });
  it("segnala differenze con l'estratto conto e cassa negativa", () => {
    const s = calcolaSaldi(
      conti,
      [{ tipo: 'uscita', importo: 900, contoId: 1, contoDestinazioneId: null }],
      new Map([[1, 100]]),
      new Map([[1, 0]]),
    );
    const q = verificaQuadratura(s, -900, new Set([1]));
    expect(q.contiNonQuadrati.map((x) => x.contoId)).toEqual([1]);
    expect(q.cassaNegativa).toHaveLength(1);
  });
  it("un movimento non categorizzato rompe la coerenza con l'avanzo", () => {
    const s = calcolaSaldi(conti, movimenti, new Map());
    expect(verificaQuadratura(s, 0).coerenteConAvanzo).toBe(false);
  });
});

describe('esercizi e chiusura', () => {
  it('calcola date e nomi', () => {
    expect(dateEsercizio('01-01', 2026)).toEqual({ dataInizio: '2026-01-01', dataFine: '2026-12-31' });
    expect(dateEsercizio('07-01', 2025)).toEqual({ dataInizio: '2025-07-01', dataFine: '2026-06-30' });
    expect(dateEsercizio('03-01', 2024).dataFine).toBe('2025-02-28');
    expect(nomeEsercizio('2025-07-01', '2026-06-30')).toBe('2025/2026');
    expect(esercizioPerData('09-01', '2026-03-21').nome).toBe('2025/2026');
    expect(esercizioPerData('09-01', '2026-09-01').nome).toBe('2026/2027');
  });
  it('chiusura: riporta i saldi e crea il nuovo esercizio', () => {
    const p = pianificaChiusura(
      { id: 1, nome: '2025', dataInizio: '2025-01-01', dataFine: '2025-12-31', stato: 'aperto' },
      [
        { contoId: 1, saldoFinale: 1234 },
        { contoId: 2, saldoFinale: -5 },
      ],
      0,
      '2026-01-10',
    );
    expect(p.nuovoEsercizio).toEqual({ nome: '2026', dataInizio: '2026-01-01', dataFine: '2026-12-31' });
    expect(p.saldiRiportati).toEqual([
      { contoId: 1, importo: 1234 },
      { contoId: 2, importo: -5 },
    ]);
    expect(problemiBloccanti(p)).toEqual([]);
  });
  it('chiusura bloccata da movimenti senza categoria; anticipata solo avvisata', () => {
    const p = pianificaChiusura(
      { id: 1, nome: '2026', dataInizio: '2026-01-01', dataFine: '2026-12-31', stato: 'aperto' },
      [],
      3,
      '2026-10-01',
    );
    expect(p.problemi).toHaveLength(2);
    expect(problemiBloccanti(p)).toEqual(['Ci sono 3 movimenti senza categoria.']);
  });
  it('blocca le modifiche su esercizi chiusi', () => {
    expect(() => assicuraModificabile({ stato: 'chiuso', nome: '2025' })).toThrow(EsercizioChiusoError);
    expect(() => assicuraModificabile({ stato: 'aperto', nome: '2026' })).not.toThrow();
  });
});

describe('numerazioni progressive', () => {
  it('massimo + 1, senza riuso', () => {
    expect(prossimoNumero([])).toBe(1);
    expect(prossimoNumero([1, 2, 5, null])).toBe(6);
    expect(prossimoNumero([], 100)).toBe(100);
  });
  it('trova buchi e duplicati', () => {
    expect(verificaSequenza([1, 2, 2, 5])).toEqual({ mancanti: [3, 4], duplicati: [2] });
  });
});

describe('backup', () => {
  it('nomi file e rotazione degli ultimi N automatici', () => {
    const base = new Date(2026, 0, 1, 10, 0, 0);
    const nomi = Array.from({ length: 35 }, (_v, i) =>
      nomeFileBackup(
        'Associazione Demo APS',
        'ente-demo1',
        new Date(base.getTime() + i * 60000),
        i % 2 ? 'apertura' : 'chiusura',
      ),
    );
    nomi.push(nomeFileBackup('Associazione Demo APS', 'ente-demo1', base, 'manuale'));
    nomi.push(nomeFileBackup('Altro ente', 'ente-altro', base, 'apertura'));
    nomi.push('file-estraneo.txt');
    expect(analizzaNomeBackup(nomi[0])).toMatchObject({
      ente: 'associazione-demo-aps',
      idEnte: 'ente-demo1',
      motivo: 'chiusura',
    });
    const da = backupDaEliminare(nomi, 'ente-demo1', 30);
    expect(da).toHaveLength(5);
    expect([...da].sort()).toEqual(nomi.slice(0, 5)); // i più vecchi
    expect(da.some((n) => n.includes('manuale'))).toBe(false);
  });

  it("un ente con denominazione uguale (dopo la normalizzazione) non tocca i backup dell'altro", () => {
    const base = new Date(2026, 0, 1, 10, 0, 0);
    const mio = Array.from({ length: 5 }, (_v, i) =>
      nomeFileBackup('Associazione Demo APS', 'ente-a', new Date(base.getTime() + i * 60000), 'apertura'),
    );
    // denominazione scelta da un backup ripristinato per collidere con quella dell'altro ente
    const altro = Array.from({ length: 5 }, (_v, i) =>
      nomeFileBackup('ASSOCIAZIONE démo, APS!', 'ente-b', new Date(base.getTime() + i * 60000), 'apertura'),
    );
    expect(analizzaNomeBackup(mio[0])!.ente).toBe(analizzaNomeBackup(altro[0])!.ente);
    expect(backupDaEliminare([...mio, ...altro], 'ente-b', 1).sort()).toEqual(altro.slice(0, 4).sort());
    expect(backupDaEliminare([...mio, ...altro], 'ente-b', 1).some((n) => mio.includes(n))).toBe(false);
  });

  it('i backup nel vecchio formato (senza identificativo) non vengono mai eliminati', () => {
    const vecchi = Array.from(
      { length: 40 },
      (_v, i) => `associazione-demo-aps_2025-01-01_10-${String(i).padStart(2, '0')}-00_apertura.tgbak.sqlite`,
    );
    expect(analizzaNomeBackup(vecchi[0])).toMatchObject({ idEnte: null, motivo: 'apertura' });
    expect(backupDaEliminare(vecchi, 'ente-a', 1)).toEqual([]);
  });
});

describe('privacy', () => {
  const persona: Persona = {
    id: 1,
    tipo: 'fisica',
    nome: 'Mario',
    cognome: 'Rossi',
    ragioneSociale: null,
    codiceFiscale: 'RSSMRA80A01H501U',
    dataNascita: '1980-01-01',
    luogoNascita: 'Roma',
    indirizzo: 'Via Roma 1',
    cap: '00100',
    comune: 'Roma',
    provincia: 'RM',
    email: 'm@r.it',
    telefono: '333',
    note: 'nota',
    anonimizzata: false,
  };
  it('anonimizzazione completa se non ci sono obblighi di conservazione', () => {
    const p = pianoAnonimizzazione({ socio: false, volontario: false, ricevute: false, pagamenti: false });
    const a = applicaAnonimizzazione(persona, p);
    expect(p.completa).toBe(true);
    expect(a).toMatchObject({
      nome: 'Persona',
      cognome: 'anonimizzata',
      codiceFiscale: null,
      email: null,
      anonimizzata: true,
    });
  });
  it('per un socio conserva i dati del libro soci', () => {
    const p = pianoAnonimizzazione({ socio: true, volontario: false, ricevute: false, pagamenti: true });
    const a = applicaAnonimizzazione(persona, p);
    expect(a).toMatchObject({
      nome: 'Mario',
      codiceFiscale: 'RSSMRA80A01H501U',
      indirizzo: 'Via Roma 1',
      email: null,
      telefono: null,
      note: null,
    });
    expect(p.conservati.find((c) => c.campo === 'codiceFiscale')!.motivo).toMatch(/Libro soci/);
  });
  it('per un donatore con ricevute conserva solo identità', () => {
    const a = applicaAnonimizzazione(
      persona,
      pianoAnonimizzazione({ socio: false, volontario: false, ricevute: true, pagamenti: false }),
    );
    expect(a).toMatchObject({ nome: 'Mario', indirizzo: null, dataNascita: null });
  });
});

describe('suggerimento categoria', () => {
  const categorie = [
    { id: 1, tipo: 'uscita' as const, nome: 'Utenze', paroleChiave: 'enel,luce,gas,bolletta', attiva: true },
    { id: 2, tipo: 'uscita' as const, nome: 'Affitto sede', paroleChiave: 'affitto,canone', attiva: true },
    {
      id: 3,
      tipo: 'entrata' as const,
      nome: 'Quote associative',
      paroleChiave: 'quota,tessera',
      attiva: true,
    },
  ];
  it('usa parole chiave e storico', () => {
    expect(suggerisciCategoria('Bolletta Enel marzo', 'uscita', categorie, [])).toBe(1);
    expect(suggerisciCategoria('Affitto aprile', 'uscita', categorie, [])).toBe(2);
    expect(suggerisciCategoria('Quota 2026 Rossi', 'entrata', categorie, [])).toBe(3);
    expect(
      suggerisciCategoria('Pagamento fattura Hera', 'uscita', categorie, [
        { descrizione: 'Fattura Hera acqua', tipo: 'uscita', categoriaId: 1 },
      ]),
    ).toBe(1);
    expect(suggerisciCategoria('xyz', 'uscita', categorie, [])).toBeNull();
  });
});

describe('validazioni', () => {
  it('codice fiscale, partita IVA, IBAN', () => {
    expect(codiceFiscalePersonaValido('RSSMRA80A01H501U')).toBe(true);
    expect(codiceFiscalePersonaValido('RSSMRA80A01H501X')).toBe(false);
    expect(partitaIvaValida('01234567897')).toBe(true);
    expect(partitaIvaValida('01234567890')).toBe(false);
    expect(ibanValido('IT60 X054 2811 1010 0000 0123 456')).toBe(true);
    expect(ibanValido('IT60X0542811101000000123457')).toBe(false);
  });
  it('i codici fiscali dei dati demo sono validi', () => {
    for (let i = 0; i < 50; i++)
      expect(
        codiceFiscalePersonaValido(codiceFiscaleFittizio('Giulia', "D'Angelo", '1980-05-17', i % 2 === 0, i)),
      ).toBe(true);
  });
});

describe('soci e quote', () => {
  const soci = [
    { id: 1, dataAmmissione: '2020-01-01', dataCessazione: null, stato: 'attivo' as const },
    { id: 2, dataAmmissione: '2026-02-01', dataCessazione: null, stato: 'attivo' as const },
    { id: 3, dataAmmissione: '2020-01-01', dataCessazione: '2025-12-31', stato: 'cessato' as const },
    { id: 4, dataAmmissione: null, dataCessazione: null, stato: 'in_attesa' as const },
  ];
  it('stato dalla data', () => {
    expect(statoSocioAl(soci[1], '2026-01-15')).toBe('in_attesa');
    expect(statoSocioAl(soci[1], '2026-02-01')).toBe('attivo');
    expect(statoSocioAl(soci[2], '2026-01-01')).toBe('cessato');
  });
  it('morosi dopo la scadenza', () => {
    const es = { id: 9, dataInizio: '2026-01-01', dataFine: '2026-12-31' };
    const pag = [
      { socioId: 1, esercizioId: 9, importo: 1000 },
      { socioId: 2, esercizioId: 9, importo: 3000 },
    ];
    const s = situazioneQuote(soci, pag, es, { importo: 3000, scadenza: '2026-03-31' }, '2026-04-01');
    expect(s.map((x) => [x.socioId, x.stato])).toEqual([
      [1, 'parziale'],
      [2, 'pagata'],
    ]);
    expect(morosi(s).map((x) => x.socioId)).toEqual([1]);
    expect(
      morosi(situazioneQuote(soci, pag, es, { importo: 3000, scadenza: '2026-03-31' }, '2026-03-01')),
    ).toEqual([]);
  });
});

describe('volontari', () => {
  it('avvisa per volontari attivi senza assicurazione', () => {
    const v = [
      {
        id: 1,
        dataInizio: '2024-01-01',
        dataFine: null,
        assicurazionePolizza: null,
        assicurazioneCompagnia: null,
        assicurazioneScadenza: null,
      },
      {
        id: 2,
        dataInizio: '2024-01-01',
        dataFine: '2025-01-01',
        assicurazionePolizza: null,
        assicurazioneCompagnia: null,
        assicurazioneScadenza: null,
      },
      {
        id: 3,
        dataInizio: '2024-01-01',
        dataFine: null,
        assicurazionePolizza: 'X',
        assicurazioneCompagnia: 'Y',
        assicurazioneScadenza: '2026-01-01',
      },
      {
        id: 4,
        dataInizio: '2024-01-01',
        dataFine: null,
        assicurazionePolizza: 'X',
        assicurazioneCompagnia: 'Y',
        assicurazioneScadenza: '2026-11-01',
      },
    ];
    expect(
      verificaAssicurazioni(v, '2026-10-14', '2026-11-13').map((x) => [x.volontario.id, x.problema]),
    ).toEqual([
      [1, 'mancante'],
      [3, 'scaduta'],
      [4, 'in_scadenza'],
    ]);
  });
});

describe('scadenze', () => {
  it('deposito RUNTS entro 180 giorni dalla chiusura (L. 104/2024)', () => {
    expect(scadenzaDepositoRunts('2025-12-31')).toBe('2026-06-29');
    expect(scadenzaDepositoRunts('2027-12-31')).toBe('2028-06-28'); // 2028 bisestile
    expect(scadenzaDepositoRunts('2026-06-30')).toBe('2026-12-27');
    expect(scadenzaDepositoRunts('2026-03-31')).toBe('2026-09-27');
  });
  it('campo «Totale ricavi/entrate» del deposito: intero arrotondato per eccesso', () => {
    expect(valoreCampoTotaleEntrate(125_000_16)).toBe(125_001);
    expect(valoreCampoTotaleEntrate(125_000_00)).toBe(125_000);
    expect(valoreCampoTotaleEntrate(0)).toBe(0);
  });
  it('trasparenza dei contributi pubblici dai 10.000 € (L. 124/2017)', () => {
    const s = scadenzeAutomatiche({
      esercizi: [],
      scadenzaCariche: null,
      incassi5xMille: [],
      scadenzePolizze: [],
      quote: [],
      contributiPubblici: [
        { esercizio: '2025', dataFine: '2025-12-31', importo: 10_000_00 },
        { esercizio: '2024', dataFine: '2024-12-31', importo: 9_999_99 },
      ],
    });
    expect(s.map((x) => [x.chiave, x.data])).toEqual([['trasparenza-2025', '2026-06-30']]);
  });
  it('genera e ordina le scadenze', () => {
    const s = scadenzeAutomatiche({
      esercizi: [{ nome: '2025', dataInizio: '2025-01-01', dataFine: '2025-12-31' }],
      scadenzaCariche: '2027-04-30',
      incassi5xMille: [{ data: '2025-10-21', importo: 1 }],
      scadenzePolizze: [{ data: '2026-12-31', compagnia: 'X' }],
      quote: [],
    });
    expect(s.find((x) => x.chiave === 'approvazione-2025')!.data).toBe('2026-04-30');
    expect(s.find((x) => x.chiave === '5xmille-2025-10-21')!.data).toBe('2026-10-21');
    const p = prossimeScadenze(
      s.map((x) => ({ ...x, completata: false })),
      '2026-10-14',
      3,
    ).map((x) => x.data);
    expect(p).toEqual(['2026-10-21', '2026-12-31', '2027-04-30']);
  });
});

describe('ricevute', () => {
  const ente = {
    denominazione: 'Ass. X',
    codiceFiscale: '97000000012',
    indirizzo: 'Via A 1',
    cap: '40100',
    comune: 'Bologna',
    provincia: 'BO',
    sezioneRunts: null,
    numeroRepertorio: '1',
    formaGiuridica: 'APS' as const,
  };
  const donatore = {
    tipo: 'fisica' as const,
    nome: 'Mario',
    cognome: 'Rossi',
    ragioneSociale: null,
    codiceFiscale: 'RSSMRA80A01H501U',
    indirizzo: null,
    cap: null,
    comune: null,
    provincia: null,
  };
  it('segnala i pagamenti in contanti come non tracciabili', () => {
    const r = contenutoRicevuta(ente, donatore, {
      data: '2026-05-01',
      tipo: 'denaro',
      importo: 5000,
      descrizioneBeni: null,
      metodo: 'contanti',
      finalita: null,
      ricevutaNumero: 3,
      ricevutaAnno: 2026,
      ricevutaData: '2026-05-02',
    });
    expect(r.numero).toBe('3/2026');
    expect(r.tracciabile).toBe(false);
    expect(r.avvertenze[0]).toMatch(/NON danno diritto/);
    expect(r.paragrafi[0]).toMatch(/cinquanta\/00/);
  });
  it('bonifico tracciabile, nessuna avvertenza', () => {
    const r = contenutoRicevuta(ente, donatore, {
      data: '2026-05-01',
      tipo: 'denaro',
      importo: 5000,
      descrizioneBeni: null,
      metodo: 'bonifico',
      finalita: null,
      ricevutaNumero: 1,
      ricevutaAnno: 2026,
      ricevutaData: null,
    });
    expect(r.tracciabile).toBe(true);
    expect(r.avvertenze).toEqual([]);
  });
});
