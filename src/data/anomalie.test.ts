// SPDX-License-Identifier: EUPL-1.2
import { SqlJsDb } from './sqljs';
import { caricaDemo } from './repo/setup';
import { aggiornaCategoria, creaCategoria, elencoConti, elencoEsercizi } from './repo/ente';
import { creaMovimento } from './repo/movimenti';
import { calcolaEsercizio } from './repo/rendiconti';

describe('categorie usate da movimenti', () => {
  it('non si può cambiare il tipo (entrata/uscita) di una categoria già usata, nemmeno in esercizi aperti', async () => {
    const db = await SqlJsDb.crea();
    await caricaDemo(db, '2026-10-14');
    const [, e26] = await elencoEsercizi(db);
    const id = await creaCategoria(db, {
      nome: 'Spese sagra',
      tipo: 'uscita',
      voceD: 'UC2',
      icona: 'store',
      paroleChiave: '',
    });
    const [conto] = await elencoConti(db);
    await creaMovimento(db, {
      data: '2026-10-01',
      tipo: 'uscita',
      contoId: conto.id,
      contoDestinazioneId: null,
      importo: 10000,
      descrizione: 'Stand',
      controparte: null,
      categoriaId: id,
      allegato: null,
    });
    const prima = await calcolaEsercizio(db, e26.id);
    await expect(aggiornaCategoria(db, id, { tipo: 'entrata', voceD: 'EC2' })).rejects.toThrow(/movimenti/);
    const dopo = await calcolaEsercizio(db, e26.id);
    expect(dopo.colonna.avanzoComplessivo).toBe(prima.colonna.avanzoComplessivo);
  });
});
