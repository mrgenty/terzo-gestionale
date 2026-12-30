// SPDX-License-Identifier: EUPL-1.2
import {
  aggregaModelloE,
  aggregaPerVoce,
  calcolaColonna,
  type CategoriaPerCalcolo,
  type MovimentoPerCalcolo,
} from './calcolo';
import { colonneEsercizi, documentoModelloD, documentoModelloE, righeDocumento } from './documento';
import { SEZIONI_GESTIONE, SEZIONE_INVESTIMENTI, VOCI_D, codiceVoce } from '../config/modelloD';
import { RIGHE_GESTIONE_E } from '../config/modelloE';
import { PIANO_DEI_CONTI_PREDEFINITO } from '../config/pianoDeiConti';
import { rng } from '../demo';

const categorie: CategoriaPerCalcolo[] = VOCI_D.map((v, i) => ({ id: i + 1, voceD: v.codice }));
const catDi = (codice: string) => categorie.find((c) => c.voceD === codice)!.id;

/** Movimenti casuali su tutte le voci (entrate e uscite, compresi storni). */
function movimentiCasuali(seme: number, n = 400): MovimentoPerCalcolo[] {
  const r = rng(seme);
  return Array.from({ length: n }, (_v, i) => {
    const voce = VOCI_D[Math.floor(r() * VOCI_D.length)];
    const storno = r() < 0.05;
    const tipo = (voce.lato === 'entrate') !== storno ? 'entrata' : 'uscita';
    return { id: i + 1, tipo, importo: 1 + Math.floor(r() * 500000), categoriaId: catDi(voce.codice) };
  });
}

describe('schema Modello D', () => {
  it('ha il numero di voci del DM 5/3/2020', () => {
    const n = (c: string) => SEZIONI_GESTIONE.find((s) => s.codice === c)!;
    expect([n('A').uscite.length, n('A').entrate.length]).toEqual([5, 10]);
    expect([n('B').uscite.length, n('B').entrate.length]).toEqual([5, 6]);
    expect([n('C').uscite.length, n('C').entrate.length]).toEqual([3, 3]);
    expect([n('D').uscite.length, n('D').entrate.length]).toEqual([5, 5]);
    expect([n('E').uscite.length, n('E').entrate.length]).toEqual([5, 2]);
    expect([SEZIONE_INVESTIMENTI.uscite.length, SEZIONE_INVESTIMENTI.entrate.length]).toEqual([4, 4]);
    expect(n('E').uscite[4]).toBe('Altre uscite');
    expect(n('A').uscite[4]).toBe('Uscite diverse di gestione');
  });

  it('ogni categoria del piano predefinito è mappata su una voce esistente e coerente col tipo', () => {
    const codici = new Map(VOCI_D.map((v) => [v.codice, v]));
    for (const c of PIANO_DEI_CONTI_PREDEFINITO) {
      const v = codici.get(c.voceD);
      expect(v, c.nome).toBeDefined();
      expect(v!.lato === 'entrate' ? 'entrata' : 'uscita', c.nome).toBe(c.tipo);
    }
  });
});

describe('aggregazione per voce', () => {
  it('esclude i giroconti e segnala i movimenti senza categoria', () => {
    const r = aggregaPerVoce(
      [
        { id: 1, tipo: 'entrata', importo: 1000, categoriaId: catDi('EA1') },
        { id: 2, tipo: 'giroconto', importo: 5000, categoriaId: null },
        { id: 3, tipo: 'uscita', importo: 300, categoriaId: null },
        { id: 4, tipo: 'uscita', importo: 200, categoriaId: 9999 },
        { id: 5, tipo: 'uscita', importo: 100, categoriaId: catDi('EA1') }, // storno: riduce la voce
      ],
      categorie,
    );
    expect(r.perVoce.EA1).toBe(900);
    expect(r.movimentiPerVoce.EA1).toEqual([1, 5]);
    expect(r.nonCategorizzati).toEqual([3]);
    expect(r.mappaturaNonValida).toEqual([4]);
  });
});

describe('intestazioni delle colonne', () => {
  const es = (dataInizio: string, dataFine: string) => ({ dataInizio, dataFine });

  it("riportano l'anno dell'esercizio e del precedente", () => {
    expect(colonneEsercizi(es('2026-01-01', '2026-12-31'), es('2025-01-01', '2025-12-31'))).toEqual([
      'Es. 2026',
      'Es. 2025',
    ]);
  });

  it('indicano entrambi gli anni a cavallo e ricavano il precedente se manca', () => {
    expect(colonneEsercizi(es('2025-09-01', '2026-08-31'), null)).toEqual(['Es. 2025/2026', 'Es. 2024/2025']);
  });
});

describe('Modello D', () => {
  it('calcola totali di sezione, avanzi e avanzo complessivo', () => {
    const m: MovimentoPerCalcolo[] = [
      { id: 1, tipo: 'entrata', importo: 100000, categoriaId: catDi('EA1') },
      { id: 2, tipo: 'entrata', importo: 50000, categoriaId: catDi('EC2') },
      { id: 3, tipo: 'uscita', importo: 30000, categoriaId: catDi('UA2') },
      { id: 4, tipo: 'uscita', importo: 20000, categoriaId: catDi('UE3') },
      { id: 5, tipo: 'uscita', importo: 5000, categoriaId: catDi('IMP') },
      { id: 6, tipo: 'uscita', importo: 40000, categoriaId: catDi('UINV1') },
      { id: 7, tipo: 'entrata', importo: 10000, categoriaId: catDi('EINV4') },
      { id: 8, tipo: 'uscita', importo: 1000, categoriaId: catDi('IMP_INV') },
    ];
    const agg = aggregaPerVoce(m, categorie);
    const c = calcolaColonna(agg.perVoce, { cassa: 1000, depositi: 2000 }, [{ voce: 'CF1', importo: 700 }]);
    expect(c.sezioni.A).toEqual({ uscite: 30000, entrate: 100000, avanzo: 70000 });
    expect(c.sezioni.C.avanzo).toBe(50000);
    expect(c.sezioni.E.avanzo).toBe(-20000);
    expect(c.totaleEntrateGestione).toBe(150000);
    expect(c.totaleUsciteGestione).toBe(50000);
    expect(c.avanzoPrimaImposte).toBe(100000);
    expect(c.avanzoPrimaInvestimenti).toBe(95000);
    expect(c.avanzoInvestimenti).toBe(10000 - 40000 - 1000);
    expect(c.avanzoComplessivo).toBe(95000 - 31000);
    expect(c.cassaEBanca).toBe(3000);
    expect(c.figurativi.costi).toBe(700);
  });

  it('avanzo complessivo = entrate − uscite di tutti i movimenti categorizzati', () => {
    for (const seme of [1, 2, 3, 42, 2026]) {
      const m = movimentiCasuali(seme);
      const c = calcolaColonna(aggregaPerVoce(m, categorie).perVoce, { cassa: 0, depositi: 0 });
      const atteso = m.reduce((t, x) => t + (x.tipo === 'entrata' ? x.importo : -x.importo), 0);
      expect(c.avanzoComplessivo).toBe(atteso);
    }
  });

  it('il documento contiene esattamente le diciture ufficiali', () => {
    const c = calcolaColonna(aggregaPerVoce([], categorie).perVoce, { cassa: 0, depositi: 0 });
    const doc = documentoModelloD(c, null);
    expect(doc.tabelle[1]).toMatchObject({
      intestazioneSx: SEZIONE_INVESTIMENTI.titoloUscite,
      intestazioneDx: SEZIONE_INVESTIMENTI.titoloEntrate,
    });
    const etichette = righeDocumento(doc).map((r) => r.etichetta);
    for (const s of SEZIONI_GESTIONE) {
      expect(etichette).toContain(s.titoloUscite);
      expect(etichette).toContain(s.titoloEntrate);
      s.uscite.forEach((e, i) => expect(etichette).toContain(`${i + 1}) ${e}`));
      s.entrate.forEach((e, i) => expect(etichette).toContain(`${i + 1}) ${e}`));
    }
    expect(etichette).toContain(
      "Avanzo/disavanzo d'esercizio prima di investimenti e disinvestimenti patrimoniali, e finanziamenti",
    );
    expect(etichette.filter((e) => e === 'Imposte')).toHaveLength(2);
    expect(etichette).toContain('Avanzo/disavanzo complessivo');
    expect(etichette).toContain('Depositi bancari e postali');
    // nessuna riga di avanzo per la sezione E
    expect(etichette.some((e) => /Avanzo\/disavanzo .*supporto generale/.test(e))).toBe(false);
  });
});

describe('Modello E come aggregazione del Modello D', () => {
  it('totali Modello E = somme delle corrispondenti voci del Modello D', () => {
    for (const seme of [7, 8, 9, 10, 11]) {
      const d = calcolaColonna(aggregaPerVoce(movimentiCasuali(seme), categorie).perVoce, {
        cassa: 123,
        depositi: 456,
      });
      const e = aggregaModelloE(d);
      RIGHE_GESTIONE_E.forEach((riga, i) => {
        const s = [...SEZIONI_GESTIONE].find((x) => x.codice === riga.sezioneD)!;
        const sommaU = s.uscite.reduce((t, _x, k) => t + d.perVoce[codiceVoce('uscite', s.codice, k + 1)], 0);
        const sommaE = s.entrate.reduce(
          (t, _x, k) => t + d.perVoce[codiceVoce('entrate', s.codice, k + 1)],
          0,
        );
        expect(e.righe[i].uscite).toBe(sommaU);
        expect(e.righe[i].entrate).toBe(sommaE);
        expect(e.righe[i].uscite).toBe(d.sezioni[riga.sezioneD].uscite);
        expect(e.righe[i].entrate).toBe(d.sezioni[riga.sezioneD].entrate);
      });
      expect(e.investimenti.uscite).toBe(d.totaleInvestimenti);
      expect(e.investimenti.entrate).toBe(d.totaleDisinvestimenti);
      expect(e.totaleUsciteGestione).toBe(d.totaleUsciteGestione);
      expect(e.totaleEntrateGestione).toBe(d.totaleEntrateGestione);
      expect(e.avanzoPrimaImposte).toBe(d.avanzoPrimaImposte);
      expect(e.avanzoPrimaInvestimenti).toBe(d.avanzoPrimaInvestimenti);
      expect(e.avanzoInvestimenti).toBe(d.avanzoInvestimenti);
      expect(e.avanzoComplessivo).toBe(d.avanzoComplessivo);
      expect(e.cassaEBanca).toBe(d.cassaEBanca);
    }
  });

  it('il documento E ha una riga per sezione, le sezioni testuali e nessuna voce numerata', () => {
    const d = calcolaColonna(aggregaPerVoce(movimentiCasuali(5), categorie).perVoce, {
      cassa: 0,
      depositi: 0,
    });
    const doc = documentoModelloE(d, d);
    const etichette = righeDocumento(doc).map((r) => r.etichetta);
    expect(etichette).toContain('A) Uscite da attività di interesse generale');
    expect(etichette).toContain(
      'Entrate da disinvestimenti in immobilizzazioni o da flussi di capitale di terzi',
    );
    expect(etichette.some((x) => /^\d\)/.test(x))).toBe(false);
    expect(etichette.filter((e) => e === 'Imposte')).toHaveLength(2);
    expect(doc.sezioniTesto.map((s) => s.titolo)).toEqual([
      "ANNOTAZIONE PREVISTA DALL'ARTICOLO 13, COMMA 6 DEL D.LGS. 117/2017 E S.M.I.",
      "RENDICONTO PREVISTO DALL'ARTICOLO 48, COMMA 3 DEL D.LGS. 117/2017 E S.M.I.",
    ]);
    expect(doc.conPrecedente).toBe(true);
  });
});
