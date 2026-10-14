// SPDX-License-Identifier: EUPL-1.2
import { validaImputazione, type MovimentoPerAttribuzione } from './attribuzioni';
import { controlliRaccolte, rendicontoRaccolta, type RaccoltaFondi } from './raccolte';
import {
  adempimenti5x1000,
  controlli5x1000,
  situazione5x1000,
  type AnnualitaCinquePerMille,
} from './cinquePerMille';
import { confrontaBudget, indicatori } from './budget';
import { copertura, durataMinuti, orePerVolontario, sovrapposizioni } from './turni';
import { avanzamentoEvento, risultatoEvento } from './eventi';
import { VOCI_5X1000, VOCI_5X1000_SPESA } from './config/cinquePerMille';
import { VOCI_ONERI_RACCOLTA, VOCI_PROVENTI_RACCOLTA } from './config/raccolteFondi';

const mov = (p: Partial<MovimentoPerAttribuzione>): MovimentoPerAttribuzione => ({
  id: 1,
  data: '2026-06-14',
  tipo: 'uscita',
  importo: 10000,
  voceD: 'UC2',
  ...p,
});

describe('attribuzioni dei movimenti', () => {
  const raccolta = { ambito: 'raccolta' as const, tipoRaccolta: 'occasionale' as const, nome: 'Festa' };
  it('non si attribuiscono gli stessi euro due volte nello stesso ambito', () => {
    const e = validaImputazione(
      { ambito: 'raccolta', riferimentoId: 2, importo: 6000, voce: 'beni', daAccantonamento: false },
      mov({}),
      [{ ambito: 'raccolta', riferimentoId: 1, importo: 5000 }],
      raccolta,
    );
    expect(e.errori.join()).toMatch(/al massimo 50,00/);
    // ambiti diversi (evento + raccolta) sullo stesso movimento sono ammessi
    const ok = validaImputazione(
      { ambito: 'raccolta', riferimentoId: 2, importo: 10000, voce: 'beni', daAccantonamento: false },
      mov({}),
      [{ ambito: 'evento', riferimentoId: 1, importo: 10000 }],
      raccolta,
    );
    expect(ok.errori).toEqual([]);
  });
  it('raccolte: solo movimenti della sezione C, con voce dello schema e tipo coerente', () => {
    expect(
      validaImputazione(
        { ambito: 'raccolta', riferimentoId: 1, importo: 100, voce: 'beni', daAccantonamento: false },
        mov({ voceD: 'UA1' }),
        [],
        raccolta,
      ).errori.join(),
    ).toMatch(/sezione C/);
    expect(
      validaImputazione(
        { ambito: 'raccolta', riferimentoId: 1, importo: 100, voce: null, daAccantonamento: false },
        mov({}),
        [],
        raccolta,
      ).errori.join(),
    ).toMatch(/voce del rendiconto/);
    const abituale = validaImputazione(
      { ambito: 'raccolta', riferimentoId: 1, importo: 100, voce: 'beni', daAccantonamento: false },
      mov({ voceD: 'UC1' }),
      [],
      raccolta,
    );
    expect(abituale.errori).toEqual([]);
    expect(abituale.avvisi.join()).toMatch(/abituale/);
    expect(
      validaImputazione(
        { ambito: 'raccolta', riferimentoId: 1, importo: 100, voce: 'beni', daAccantonamento: false },
        mov({ tipo: 'giroconto' }),
        [],
        raccolta,
      ).errori.join(),
    ).toMatch(/giroconti/);
  });
  it('5 per mille: solo uscite, voce del Mod. A e spese entro i termini', () => {
    const ctx = { ambito: 'cinquepermille' as const, annoFinanziario: 2024, dataPercezione: '2025-10-21' };
    expect(
      validaImputazione(
        { ambito: 'cinquepermille', riferimentoId: 1, importo: 100, voce: '2', daAccantonamento: false },
        mov({ tipo: 'entrata' }),
        [],
        ctx,
      ).errori.join(),
    ).toMatch(/spese/);
    expect(
      validaImputazione(
        { ambito: 'cinquepermille', riferimentoId: 1, importo: 100, voce: '4', daAccantonamento: false },
        mov({ data: '2026-01-10' }),
        [],
        ctx,
      ).errori.join(),
    ).toMatch(/voce di spesa/);
    const tardiva = validaImputazione(
      { ambito: 'cinquepermille', riferimentoId: 1, importo: 100, voce: '2', daAccantonamento: false },
      mov({ data: '2026-11-30' }),
      [],
      ctx,
    );
    expect(tardiva.errori).toEqual([]);
    expect(tardiva.avvisi.join()).toMatch(/un anno dalla percezione/);
    const daAcc = validaImputazione(
      { ambito: 'cinquepermille', riferimentoId: 1, importo: 100, voce: '2', daAccantonamento: true },
      mov({ data: '2026-11-30' }),
      [],
      ctx,
    );
    expect(daAcc.avvisi).toEqual([]);
  });
});

describe('rendiconto della raccolta occasionale (Allegato 1 DM 9/6/2022)', () => {
  it('ha le voci ufficiali', () => {
    expect(VOCI_PROVENTI_RACCOLTA.map((v) => v.etichetta)).toEqual([
      'liberalità monetarie',
      'valore di mercato liberalità non monetarie',
      'altri proventi',
    ]);
    expect(VOCI_ONERI_RACCOLTA).toHaveLength(7);
    expect(VOCI_ONERI_RACCOLTA[5].etichetta).toBe('oneri per rimborsi a volontari');
  });
  it('somma entrate, beni in natura e oneri; ripartisce contanti e banca', () => {
    const r = rendicontoRaccolta(
      [
        { tipo: 'entrata', importo: 241000, voce: 'liberalita', tipoConto: 'cassa' },
        { tipo: 'entrata', importo: 5000, voce: 'altriProventi', tipoConto: 'banca' },
        { tipo: 'uscita', importo: 68000, voce: 'beni', tipoConto: 'cassa' },
        { tipo: 'uscita', importo: 22000, voce: 'noleggi', tipoConto: 'banca' },
      ],
      [{ valore: 45000 }],
    );
    expect(r).toMatchObject({
      totaleA: 291000,
      totaleB: 90000,
      risultato: 201000,
      danaro: 246000,
      contanti: 241000,
      bancario: 5000,
      beniValore: 45000,
    });
    expect(r.proventi.nonMonetarie).toBe(45000);
  });
  it('segnala movimenti C.2 non attribuiti e relazioni incomplete', () => {
    const base: RaccoltaFondi = {
      id: 1,
      nome: 'Festa',
      tipo: 'occasionale',
      dataInizio: '2026-06-14',
      dataFine: null,
      occasione: '',
      finalita: '',
      responsabili: '',
      eventoId: null,
      relazione: {},
      stato: 'conclusa',
    };
    const c = controlliRaccolte({
      raccolte: [
        {
          ...base,
          rendiconto: rendicontoRaccolta(
            [{ tipo: 'uscita', importo: 100, voce: 'beni', tipoConto: 'cassa' }],
            [],
          ),
          movimenti: 1,
        },
      ],
      occasionaliNonAttribuiti: [{ id: 9, descrizione: 'Mercatino', residuo: 92000 }],
    });
    const testo = c.map((x) => x.messaggio).join(' | ');
    expect(testo).toMatch(/non sono attribuiti/);
    expect(testo).toMatch(/celebrazione, ricorrenza/);
    expect(testo).toMatch(/impiego dei fondi/);
    expect(testo).toMatch(/motivazioni/);
    // le raccolte abituali non richiedono il rendiconto specifico
    expect(
      controlliRaccolte({
        raccolte: [{ ...base, tipo: 'abituale', rendiconto: rendicontoRaccolta([], []), movimenti: 0 }],
        occasionaliNonAttribuiti: [],
      }),
    ).toEqual([]);
  });
});

describe('5 per mille', () => {
  const annualita: AnnualitaCinquePerMille = {
    id: 1,
    annoFinanziario: 2024,
    dataPercezione: '2025-10-21',
    importo: 184520,
    movimentoId: 5,
    accantonato: 50000,
    deliberaAccantonamento: null,
    finalitaAccantonamento: null,
    relazione: {},
    redattoIl: null,
    trasmessoIl: null,
    pubblicatoIl: null,
    comunicatoIl: null,
    note: null,
  };
  it('ha le voci ufficiali del Mod. A', () => {
    expect(VOCI_5X1000.map((v) => v.codice)).toEqual(['1', '2', '3', '4', '4.1', '4.2', '4.3', '4.4', '4.5']);
    expect(VOCI_5X1000_SPESA.map((v) => v.codice)).not.toContain('4');
  });
  it('calcola utilizzo, accantonamento e residui', () => {
    const s = situazione5x1000(annualita, [
      {
        movimentoId: 1,
        data: '2026-01-31',
        descrizione: 'Assicurazione',
        importo: 62000,
        voce: '2',
        daAccantonamento: false,
      },
      {
        movimentoId: 2,
        data: '2026-03-10',
        descrizione: 'Materiali',
        importo: 72520,
        voce: '4.1',
        daAccantonamento: false,
      },
      {
        movimentoId: 3,
        data: '2027-03-10',
        descrizione: 'PC',
        importo: 20000,
        voce: '3',
        daAccantonamento: true,
      },
    ]);
    expect(s).toMatchObject({
      speseDirette: 134520,
      totaleModA: 184520,
      daImpiegare: 0,
      speseDaAccantonamento: 20000,
      accantonamentoResiduo: 30000,
      modalita: 'modelli',
    });
    expect(s.perVoce['4.1']).toBe(72520);
    expect(s.perVoceAccantonamento['3']).toBe(20000);
  });
  it('obblighi diversi sotto e sopra 20.000 €', () => {
    const sotto = adempimenti5x1000(annualita);
    expect(sotto.map((a) => a.chiave)).toEqual(['5xmille-2024-redazione', '5xmille-2024-accantonamento']);
    expect(sotto[0].data).toBe('2026-10-21');
    expect(sotto[1].data).toBe('2028-10-21');
    const sopra = adempimenti5x1000({ ...annualita, importo: 20_000_00, accantonato: 0 });
    expect(sopra.map((a) => a.chiave)).toEqual([
      '5xmille-2024-redazione',
      '5xmille-2024-trasmissione',
      '5xmille-2024-pubblicazione',
    ]);
    expect(sopra[1].data).toBe('2026-11-20');
    expect(situazione5x1000({ importo: 20_000_00, accantonato: 0 }, []).modalita).toBe('piattaforma');
  });
  it("controlla coerenza con l'incasso e con l'importo percepito", () => {
    const s = situazione5x1000(annualita, [
      {
        movimentoId: 1,
        data: '2026-01-31',
        descrizione: 'x',
        importo: 200000,
        voce: '2',
        daAccantonamento: false,
      },
    ]);
    const c = controlli5x1000(
      annualita,
      s,
      { importo: 184000, data: '2025-10-21', voceD: 'EA5' },
      '2026-12-01',
    );
    const testo = c.map((x) => `${x.gravita}: ${x.messaggio}`).join(' | ');
    expect(testo).toMatch(/bloccante: .*non coincide/);
    expect(testo).toMatch(/bloccante: .*superano l'importo percepito/);
    expect(testo).toMatch(/finalità dell'accantonamento/);
    expect(testo).toMatch(/delibera/);
  });
});

describe('budget e indicatori', () => {
  const categorie = [
    { id: 1, nome: 'Quote', tipo: 'entrata' as const, voceD: 'EA1' },
    { id: 2, nome: 'Affitto', tipo: 'uscita' as const, voceD: 'UE3' },
    { id: 3, nome: 'Utenze', tipo: 'uscita' as const, voceD: 'UE2' },
  ];
  it('confronta preventivo e consuntivo e segnala gli scostamenti critici', () => {
    const c = confrontaBudget(
      categorie,
      [
        { categoriaId: 1, importo: 100000 },
        { categoriaId: 2, importo: 540000 },
        { categoriaId: 3, importo: 100000 },
      ],
      [
        { categoriaId: 1, importo: 80000 },
        { categoriaId: 2, importo: 540000 },
        { categoriaId: 3, importo: 130000 },
      ],
    );
    expect(c.righe.map((r) => [r.nome, r.critica, r.realizzazione])).toEqual([
      ['Quote', true, 80],
      ['Affitto', false, 100],
      ['Utenze', true, 130],
    ]);
    expect(c.risultato).toEqual({ preventivo: -540000, consuntivo: -590000 });
  });
  it('indicatori dalle voci del rendiconto', () => {
    const i = indicatori({ EA1: 1000, EC2: 3000, EA8: 6000, UA1: 2000, UE2: 2000, UC2: 1500 });
    expect(i).toMatchObject({
      autofinanziamento: 40,
      dipendenzaPubblica: 60,
      incidenzaSupportoGenerale: 36.4,
      costoRaccolta: 50,
    });
    expect(indicatori({}).autofinanziamento).toBeNull();
  });
});

describe('turni, eventi', () => {
  const t = { id: 1, data: '2026-06-14', oraInizio: '09:00', oraFine: '12:30', titolo: 'Allestimento' };
  it('durata, sovrapposizioni, copertura e ore', () => {
    expect(durataMinuti(t)).toBe(210);
    expect(
      sovrapposizioni(t, [
        { id: 2, data: '2026-06-14', oraInizio: '12:00', oraFine: '15:00', titolo: 'Stand' },
      ]),
    ).toHaveLength(1);
    expect(
      sovrapposizioni(t, [
        { id: 3, data: '2026-06-14', oraInizio: '12:30', oraFine: '15:00', titolo: 'Stand' },
      ]),
    ).toHaveLength(0);
    expect(
      copertura({ postiRichiesti: 3 }, [
        { stato: 'assegnato' },
        { stato: 'disponibile' },
        { stato: 'presente' },
      ]),
    ).toEqual({ occupati: 2, mancanti: 1, completo: false });
    const ore = orePerVolontario(
      [t],
      [
        { turnoId: 1, volontarioId: 7, stato: 'presente', minuti: null, note: null },
        { turnoId: 1, volontarioId: 8, stato: 'presente', minuti: 60, note: null },
        { turnoId: 1, volontarioId: 9, stato: 'assente', minuti: null, note: null },
      ],
      '2026-01-01',
      '2026-12-31',
    );
    expect(ore.get(7)).toEqual({ minuti: 210, presenze: 1, assenze: 0 });
    expect(ore.get(8)!.minuti).toBe(60);
    expect(ore.get(9)).toEqual({ minuti: 0, presenze: 0, assenze: 1 });
  });
  it('risultato e avanzamento dell’evento', () => {
    expect(
      risultatoEvento([
        { tipo: 'entrata', importo: 300 },
        { tipo: 'uscita', importo: 100 },
      ]),
    ).toEqual({ entrate: 300, uscite: 100, risultato: 200 });
    expect(
      avanzamentoEvento(
        [
          { fatta: true, scadenza: null },
          { fatta: false, scadenza: '2026-01-01' },
        ],
        '2026-02-01',
      ),
    ).toEqual({ totali: 2, fatte: 1, scadute: 1, percentuale: 50 });
  });
});
