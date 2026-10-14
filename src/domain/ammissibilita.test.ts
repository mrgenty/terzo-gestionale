// SPDX-License-Identifier: EUPL-1.2
import {
  modelloEInVigore,
  scegliEntrateRiferimento,
  valutaAmmissibilita,
  avvisoScelta,
  type EntrateRiferimento,
} from './ammissibilita';
import { NORMATIVA_PREDEFINITA } from './config/normativa';
import { dateEsercizio } from './esercizi';

const associazione = {
  personalitaGiuridica: false,
  impresaSociale: false,
  attivitaCommercialePrevalente: false,
};
const fondazione = { ...associazione, personalitaGiuridica: true };
const entrate = (euro: number): EntrateRiferimento => ({
  valore: euro * 100,
  fonte: 'precedente',
  esercizio: 'X',
});
const ammessi = (esito: ReturnType<typeof valutaAmmissibilita>) =>
  esito.valutazioni.filter((v) => v.ammesso && v.modello !== 'ORDINARIO').map((v) => v.modello);

describe('decorrenza Modello E (esercizi in corso al 21/03/2026)', () => {
  it.each([
    ['01-01', 2025, false], // solare 2025: chiuso il 31/12/2025
    ['01-01', 2026, true], // solare 2026
    ['07-01', 2025, true], // 1/7/2025 – 30/6/2026: in corso al 21/03/2026
    ['09-01', 2025, true], // 1/9/2025 – 31/8/2026
    ['03-22', 2025, true], // 22/3/2025 – 21/3/2026: termina proprio il 21/03/2026 → in corso quel giorno
    ['03-21', 2025, false], // 21/3/2025 – 20/3/2026: già chiuso
    ['04-01', 2024, false], // 1/4/2024 – 31/3/2025
    ['10-01', 2026, true], // esercizi futuri
  ])('esercizio che inizia %s del %i → Mod. E in vigore: %s', (mmgg, anno, atteso) => {
    expect(modelloEInVigore(dateEsercizio(mmgg, anno))).toBe(atteso);
  });
});

describe('soglie', () => {
  const es2026 = dateEsercizio('01-01', 2026);
  const es2025 = dateEsercizio('01-01', 2025);

  it('associazione sotto 60.000 €: E e D', () => {
    const e = valutaAmmissibilita(associazione, es2026, entrate(45000));
    expect(ammessi(e)).toEqual(['E', 'D']);
    expect(e.consigliato).toBe('E');
  });

  it('soglia di 60.000 € inclusa ("non superiori a")', () => {
    expect(ammessi(valutaAmmissibilita(associazione, es2026, entrate(60000)))).toContain('E');
    const sopra = valutaAmmissibilita(associazione, es2026, {
      valore: 6000001,
      fonte: 'precedente',
      esercizio: 'X',
    });
    expect(ammessi(sopra)).toEqual(['D']);
  });

  it('soglia di 300.000 € inclusa per il Mod. D', () => {
    expect(ammessi(valutaAmmissibilita(associazione, es2026, entrate(300000)))).toEqual(['D']);
    const sopra = valutaAmmissibilita(associazione, es2026, {
      valore: 30000001,
      fonte: 'precedente',
      esercizio: 'X',
    });
    expect(ammessi(sopra)).toEqual([]);
    expect(sopra.consigliato).toBe('ORDINARIO');
  });

  it('esercizio 2025 (chiuso prima del 21/03/2026): niente Mod. E', () => {
    expect(ammessi(valutaAmmissibilita(associazione, es2025, entrate(20000)))).toEqual(['D']);
  });

  it('ente con personalità giuridica sopra 60.000 €: solo bilancio ordinario', () => {
    expect(ammessi(valutaAmmissibilita(fondazione, es2026, entrate(100000)))).toEqual([]);
  });

  it('ente con personalità giuridica sotto 60.000 € nel 2026: Mod. E, non Mod. D (scelta prudente)', () => {
    expect(ammessi(valutaAmmissibilita(fondazione, es2026, entrate(30000)))).toEqual(['E']);
  });

  it('Circ. 6/2026: ente con personalità giuridica sotto 60.000 € con esercizio chiuso al 21/03/2026 → Mod. D', () => {
    const e = valutaAmmissibilita(fondazione, es2025, entrate(30000));
    expect(ammessi(e)).toEqual(['D']);
    expect(e.valutazioni.find((v) => v.modello === 'D')!.motivi.join(' ')).toMatch(/Circolare n\. 6\/2026/);
  });

  it('esercizio non solare chiuso al 30/06/2026 con personalità giuridica: Mod. E', () => {
    const es = dateEsercizio('07-01', 2025);
    expect(ammessi(valutaAmmissibilita(fondazione, es, entrate(30000)))).toEqual(['E']);
  });

  it('esercizio non solare 1/4/2024 – 31/3/2025 con personalità giuridica: Mod. D (Circ. 6/2026)', () => {
    const es = dateEsercizio('04-01', 2024); // 1/4/2024 – 31/3/2025
    expect(ammessi(valutaAmmissibilita(fondazione, es, entrate(30000)))).toEqual(['D']);
  });

  it('parametro configurabile: Mod. D per enti con personalità giuridica sotto 60.000 €', () => {
    const p = { ...NORMATIVA_PREDEFINITA, consentiModelloDPerPersonalitaGiuridicaSottoSogliaE: true };
    expect(ammessi(valutaAmmissibilita(fondazione, es2026, entrate(30000), p))).toEqual(['E', 'D']);
  });

  it('imprese sociali e attività commerciale prevalente escluse', () => {
    expect(
      ammessi(valutaAmmissibilita({ ...associazione, impresaSociale: true }, es2026, entrate(10000))),
    ).toEqual([]);
    expect(
      ammessi(
        valutaAmmissibilita({ ...associazione, attivitaCommercialePrevalente: true }, es2026, entrate(10000)),
      ),
    ).toEqual([]);
  });

  it('avviso non bloccante se la scelta non è conforme', () => {
    const e = valutaAmmissibilita(associazione, es2025, entrate(20000));
    expect(avvisoScelta(e, 'E')).toMatch(/non sembra utilizzabile/);
    expect(avvisoScelta(e, 'D')).toBeNull();
  });
});

describe('entrate di riferimento', () => {
  const precedente = { nome: '2025', entrate: 100 };
  const corrente = { nome: '2026', entrate: 200 };
  it("usa l'esercizio precedente se disponibile", () => {
    expect(scegliEntrateRiferimento({ precedente, dichiarate: 50, corrente })).toMatchObject({
      valore: 100,
      fonte: 'precedente',
      esercizio: '2025',
    });
  });
  it('poi le entrate dichiarate, poi il corrente', () => {
    expect(scegliEntrateRiferimento({ precedente: null, dichiarate: 50, corrente }).fonte).toBe('dichiarate');
    expect(scegliEntrateRiferimento({ precedente: null, dichiarate: null, corrente }).fonte).toBe('corrente');
  });
  it('con parametro "corrente" usa l\'esercizio corrente', () => {
    const p = { ...NORMATIVA_PREDEFINITA, esercizioRiferimentoSoglia: 'corrente' as const };
    expect(scegliEntrateRiferimento({ precedente, dichiarate: null, corrente }, p).valore).toBe(200);
  });
  it('avvisa quando non ci sono dati precedenti', () => {
    const e = valutaAmmissibilita(associazione, dateEsercizio('01-01', 2026), {
      valore: 100,
      fonte: 'corrente',
      esercizio: '2026',
    });
    expect(e.avvisi.join(' ')).toMatch(/Dato mancante/);
  });
});

describe('dati dell’esercizio precedente incompleti o mancanti', () => {
  const es2026 = dateEsercizio('01-01', 2026);
  it('un archivio precedente parziale e aperto non prevale sulle entrate dichiarate', () => {
    // app adottata a novembre 2025: in archivio solo due mesi (8.000 €), ma l'anno intero era 90.000 €
    const e = scegliEntrateRiferimento({
      precedente: {
        nome: '2025',
        entrate: 8_000_00,
        chiuso: false,
        dataInizio: '2025-01-01',
        primoMovimento: '2025-11-03',
      },
      dichiarate: 90_000_00,
      corrente: { nome: '2026', entrate: 40_000_00 },
    });
    expect(e).toMatchObject({ valore: 90_000_00, fonte: 'dichiarate' });
    expect(valutaAmmissibilita(associazione, es2026, e).consigliato).toBe('D');
  });
  it('archivio precedente aperto senza dichiarazione: valore provvisorio con avviso', () => {
    const e = scegliEntrateRiferimento({
      precedente: {
        nome: '2025',
        entrate: 8_000_00,
        chiuso: false,
        dataInizio: '2025-01-01',
        primoMovimento: '2025-11-03',
      },
      dichiarate: null,
      corrente: null,
    });
    expect(e.affidabilita).toBe('provvisoria');
    const esito = valutaAmmissibilita(associazione, es2026, e);
    expect(esito.avvisi.join(' ')).toMatch(/non è ancora chiuso/);
    expect(esito.avvisi.join(' ')).toMatch(/primo movimento registrato è del 03\/11\/2025/);
  });
  it('esercizio precedente chiuso: dato certo', () => {
    const e = scegliEntrateRiferimento({
      precedente: {
        nome: '2025',
        entrate: 30_000_00,
        chiuso: true,
        dataInizio: '2025-01-01',
        primoMovimento: '2025-01-05',
      },
      dichiarate: null,
      corrente: null,
    });
    expect(e).toMatchObject({ fonte: 'precedente', affidabilita: 'certa' });
    expect(valutaAmmissibilita(associazione, es2026, e).avvisi).toEqual([]);
  });
  it('nessun dato precedente: la valutazione non è affidabile e lo dice', () => {
    const e = scegliEntrateRiferimento({
      precedente: null,
      dichiarate: null,
      corrente: { nome: '2026', entrate: 5_000_00 },
    });
    expect(e.affidabilita).toBe('mancante');
    const esito = valutaAmmissibilita(associazione, es2026, e);
    expect(esito.avvisi.join(' ')).toMatch(/Indica le entrate dell'esercizio precedente/);
  });
  it('primo esercizio dell’ente: si usano le entrate dell’esercizio stesso, come stima', () => {
    const e = scegliEntrateRiferimento({
      precedente: null,
      dichiarate: null,
      corrente: { nome: '2026', entrate: 5_000_00 },
      primoEsercizio: true,
    });
    expect(e).toMatchObject({ fonte: 'corrente', affidabilita: 'stimata' });
    expect(valutaAmmissibilita(associazione, es2026, e).avvisi.join(' ')).toMatch(/primo esercizio/i);
  });
});
