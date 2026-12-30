// SPDX-License-Identifier: EUPL-1.2
/** Storni e rimborsi: riducono la voce a cui si riferiscono senza toccare l'altro lato del rendiconto. */
import { effettoSullaVoce, latoMovimento } from '@/domain/storni';
import { SqlJsDb } from './sqljs';
import { applicaMigrazioni, MIGRAZIONI } from './migrazioni';
import { creaEnte } from './repo/setup';
import { elencoCategorie, elencoConti } from './repo/ente';
import { aggiornaMovimento, creaMovimento, leggiMovimento, storicoDescrizioni } from './repo/movimenti';
import { analizzaRendiconto, andamentoMensile, calcolaEsercizio } from './repo/rendiconti';
import { rendicontoDiRaccolta, salvaImputazione } from './repo/gestione';
import { verificaBackup } from './verificaBackup';

async function preparaEnte() {
  const db = await SqlJsDb.crea();
  const es = await creaEnte(db, {
    ente: {
      denominazione: 'Associazione Prova APS',
      codiceFiscale: '',
      partitaIva: null,
      indirizzo: '',
      cap: '',
      comune: '',
      provincia: '',
      email: null,
      telefono: null,
      formaGiuridica: 'APS',
      sezioneRunts: null,
      numeroRepertorio: null,
      personalitaGiuridica: false,
      impresaSociale: false,
      attivitaCommercialePrevalente: false,
      inizioEsercizio: '01-01',
      logo: null,
    },
    dataRiferimento: '2026-01-01',
    conti: [{ nome: 'Banca', tipo: 'banca', iban: null, saldoIniziale: 100000 }],
    quota: null,
  });
  const [conto] = await elencoConti(db);
  const categorie = await elencoCategorie(db);
  const cat = (voceD: string) => categorie.find((c) => c.voceD === voceD)!.id;
  const registra = (tipo: 'entrata' | 'uscita', importo: number, voceD: string, storno = false) =>
    creaMovimento(db, {
      data: '2026-03-10',
      tipo,
      contoId: conto.id,
      contoDestinazioneId: null,
      importo,
      descrizione: storno ? 'Rimborso' : 'Movimento',
      controparte: null,
      categoriaId: cat(voceD),
      storno,
      allegato: null,
    });
  return { db, es, cat, registra };
}

describe('storni', () => {
  it('agiscono sul lato opposto, con effetto negativo', () => {
    expect(latoMovimento({ tipo: 'entrata', storno: true })).toBe('uscita');
    expect(latoMovimento({ tipo: 'uscita', storno: true })).toBe('entrata');
    expect(latoMovimento({ tipo: 'uscita' })).toBe('uscita');
    expect(latoMovimento({ tipo: 'giroconto', storno: true })).toBe('giroconto');
    expect(effettoSullaVoce({ importo: 500, storno: true })).toBe(-500);
    expect(effettoSullaVoce({ importo: 500 })).toBe(500);
  });

  it('riducono la voce e i totali del rendiconto; saldi e quadratura restano corretti', async () => {
    const { db, es, registra } = await preparaEnte();
    await registra('entrata', 50000, 'EA10');
    await registra('uscita', 30000, 'UA2');
    await registra('entrata', 4000, 'UA2', true);
    await registra('uscita', 1500, 'EA10', true);
    const r = await calcolaEsercizio(db, es.id);
    expect(r.colonna.perVoce.UA2).toBe(26000);
    expect(r.colonna.perVoce.EA10).toBe(48500);
    expect(r.colonna.totaleUsciteGestione).toBe(26000);
    expect(r.colonna.totaleEntrateGestione).toBe(48500);
    expect(r.colonna.avanzoComplessivo).toBe(22500);
    expect(r.colonna.depositi).toBe(122500);
    expect(r.quadratura.coerenteConAvanzo).toBe(true);
    const a = await analizzaRendiconto(db, es.id);
    expect(a.bloccato).toBe(false);
    expect(a.incoerenti.tipoCategoria).toEqual([]);
    expect(await andamentoMensile(db, es.id)).toEqual([{ mese: '2026-03', entrate: 48500, uscite: 26000 }]);
  });

  it('richiedono una categoria del tipo opposto; senza indicarlo la categoria opposta resta un errore', async () => {
    const { db, es, cat, registra } = await preparaEnte();
    await expect(registra('entrata', 100, 'UA2')).rejects.toThrow(/per le uscite/);
    await expect(registra('entrata', 100, 'EA10', true)).rejects.toThrow(/storno riduce/);
    const id = await registra('entrata', 100, 'UA2', true);
    expect((await leggiMovimento(db, id))!.storno).toBe(true);
    await expect(aggiornaMovimento(db, id, { storno: false })).rejects.toThrow(/per le uscite/);
    await aggiornaMovimento(db, id, { storno: false, categoriaId: cat('EA10') });
    expect((await leggiMovimento(db, id))!.storno).toBe(false);
    // dato incoerente scritto senza passare dai controlli: resta segnalato
    await db.execute('UPDATE movimenti SET storno = 1 WHERE id = ?', [id]);
    expect((await analizzaRendiconto(db, es.id)).incoerenti.tipoCategoria).toEqual([id]);
  });

  it('non influenzano il suggerimento della categoria', async () => {
    const { db, registra } = await preparaEnte();
    await registra('entrata', 100, 'UA2', true);
    expect(await storicoDescrizioni(db)).toEqual([]);
  });

  it('riducono il rendiconto della raccolta fondi a cui sono attribuiti', async () => {
    const { db, registra } = await preparaEnte();
    await db.execute(
      "INSERT INTO raccolteFondi (id, nome, tipo, dataInizio) VALUES (1, 'Festa', 'occasionale', '2026-03-01')",
    );
    const attribuisci = (movimentoId: number, importo: number, voce: string) =>
      salvaImputazione(db, {
        movimentoId,
        ambito: 'raccolta',
        riferimentoId: 1,
        importo,
        voce,
        daAccantonamento: false,
      });
    await attribuisci(await registra('uscita', 9000, 'UC2'), 9000, 'beni');
    const rimborso = await registra('entrata', 1000, 'UC2', true);
    await expect(attribuisci(rimborso, 1000, 'liberalita')).rejects.toThrow(/oneri/);
    await attribuisci(rimborso, 1000, 'beni');
    const { rendiconto } = await rendicontoDiRaccolta(db, 1);
    expect(rendiconto.oneri.beni).toBe(8000);
    expect(rendiconto.totaleA).toBe(0);
  });

  it("l'aggiornamento di un archivio precedente conserva i movimenti come normali", async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(db, MIGRAZIONI.slice(0, 4));
    await db.script(`
      INSERT INTO esercizi (id, nome, dataInizio, dataFine, stato) VALUES (1, '2026', '2026-01-01', '2026-12-31', 'aperto');
      INSERT INTO conti (id, nome, tipo) VALUES (1, 'Cassa', 'cassa'), (2, 'Banca', 'banca');
      INSERT INTO movimenti (id, esercizioId, data, tipo, contoId, contoDestinazioneId, importo, descrizione)
        VALUES (1, 1, '2026-01-01', 'giroconto', 1, 2, 100, 'Versamento'), (2, 1, '2026-01-01', 'uscita', 1, NULL, 100, 'Spesa');
    `);
    expect(await applicaMigrazioni(db)).toEqual([5]);
    expect((await leggiMovimento(db, 2))!.storno).toBe(false);
    await expect(db.execute('UPDATE movimenti SET storno = 1 WHERE id = 1')).rejects.toThrow();
  });

  it('un archivio con storni supera la verifica dei backup', async () => {
    const { db, registra } = await preparaEnte();
    await registra('entrata', 100, 'UA2', true);
    expect(await verificaBackup(await db.esporta())).toMatchObject({ valido: true });
  });
});
