// SPDX-License-Identifier: EUPL-1.2
import { calcolaColonna } from './rendiconto/calcolo';
import { documentoModelloD, documentoModelloE } from './rendiconto/documento';
import { testoAnnotazioneAttivitaDiverse, verificaAttivitaDiverse } from './attivitaDiverse';
import { formatEuro } from './money';

const saldi = { cassa: 0, depositi: 0 };

describe('attività diverse (DM 107/2021)', () => {
  it('senza ricavi da attività diverse non c’è nulla da verificare', () => {
    expect(verificaAttivitaDiverse(calcolaColonna({ EA1: 1000_00 }, saldi))).toBeNull();
  });

  it('secondarie se i ricavi non superano il 30% delle entrate (limite incluso)', () => {
    const e = verificaAttivitaDiverse(calcolaColonna({ EA1: 700_00, EB1: 300_00, UA1: 2000_00 }, saldi))!;
    expect(e.rispettaEntrate).toBe(true);
    expect(e.secondarie).toBe(true);
  });

  it('oppure se non superano il 66% dei costi, figurativi compresi', () => {
    // 40% delle entrate, ma 400/(500+150) = 61,5% dei costi con i figurativi
    const c = calcolaColonna({ EA1: 600_00, EB1: 400_00, UA1: 500_00 }, saldi, [
      { voce: 'CF1', importo: 150_00 },
    ]);
    const e = verificaAttivitaDiverse(c)!;
    expect(e.rispettaEntrate).toBe(false);
    expect(e.rispettaCosti).toBe(true);
    expect(e.secondarie).toBe(true);
    expect(testoAnnotazioneAttivitaDiverse(e, formatEuro)).toMatch(/66% dei costi complessivi/);
  });

  it('non secondarie se superano entrambi i limiti', () => {
    const e = verificaAttivitaDiverse(calcolaColonna({ EA1: 100_00, EB1: 900_00, UA1: 500_00 }, saldi))!;
    expect(e.secondarie).toBe(false);
    expect(testoAnnotazioneAttivitaDiverse(e, formatEuro)).toMatch(/superano sia il 30%/);
  });
});

describe('riquadri in calce al rendiconto (DM 5/3/2020 e DM 18/2/2026)', () => {
  it('Mod. D ed E riportano l’annotazione art. 13 c. 6 e il rendiconto art. 48 c. 3', () => {
    const c = calcolaColonna({}, saldi);
    for (const doc of [documentoModelloD(c, null), documentoModelloE(c, null)]) {
      expect(doc.sezioniTesto.map((s) => s.titolo)).toEqual([
        "ANNOTAZIONE PREVISTA DALL'ARTICOLO 13, COMMA 6 DEL D.LGS. 117/2017 E S.M.I.",
        "RENDICONTO PREVISTO DALL'ARTICOLO 48, COMMA 3 DEL D.LGS. 117/2017 E S.M.I.",
      ]);
    }
  });
});
