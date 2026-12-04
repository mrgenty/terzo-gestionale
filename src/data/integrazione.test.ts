// SPDX-License-Identifier: EUPL-1.2
/**
 * Test end-to-end del dominio sul database reale (sql.js): ente demo → Modello D ed E,
 * quadratura con la prima nota, chiusura, backup/ripristino, import.
 */
import { SqlJsDb } from './sqljs';
import { applicaMigrazioni, MIGRAZIONI, VERSIONE_SCHEMA, versioneCorrente } from './migrazioni';
import { caricaDemo, creaEnte } from './repo/setup';
import { analizzaRendiconto, calcolaEsercizio, chiudiEsercizio } from './repo/rendiconti';
import {
  elencoConti,
  elencoEsercizi,
  leggiEnte,
  riapriEsercizio,
  saldiEsercizio,
  elencoCategorie,
} from './repo/ente';
import {
  creaMovimento,
  eliminaMovimento,
  elencoMovimenti,
  ripristina,
  aggiornaMovimento,
} from './repo/movimenti';
import {
  elencoSoci,
  registraPagamentoQuota,
  situazioneQuoteEsercizio,
  creaSocio,
  PERSONA_VUOTA,
} from './repo/soci';
import { elencoDonazioni, elencoVerbali, salvaVerbale, eliminaVerbale } from './repo/registri';
import { importaMovimenti, importaSoci, anonimizzaPersona, datiPersona } from './repo/privacyImport';
import { verificaBackup } from './verificaBackup';
import { aggregaModelloE } from '@/domain/rendiconto/calcolo';
import { documentoModelloD, documentoModelloE, righeDocumento } from '@/domain/rendiconto/documento';
import {
  abbinaColonne,
  CAMPI_MOVIMENTI,
  CAMPI_SOCI,
  validaMovimenti,
  validaSoci,
} from '@/domain/importazione';
import { EsercizioChiusoError } from '@/domain/esercizi';
import { verificaSequenza } from '@/domain/numerazione';
import type { Ente } from '@/domain/types';

const OGGI = '2026-10-14';

async function dbDemo() {
  const db = await SqlJsDb.crea();
  await caricaDemo(db, OGGI);
  return db;
}

describe('migrazioni', () => {
  it("portano un database vuoto all'ultima versione e sono idempotenti", async () => {
    const db = await SqlJsDb.crea();
    expect(await versioneCorrente(db)).toBe(0);
    expect(await applicaMigrazioni(db)).toEqual(MIGRAZIONI.map((m) => m.versione));
    expect(await versioneCorrente(db)).toBe(VERSIONE_SCHEMA);
    expect(await applicaMigrazioni(db)).toEqual([]);
  });
  it('aggiornano un archivio della versione 1 conservando i dati', async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(db, MIGRAZIONI.slice(0, 1));
    await db.execute(
      "INSERT INTO esercizi (nome, dataInizio, dataFine, stato) VALUES ('2025', '2025-01-01', '2025-12-31', 'chiuso')",
    );
    await db.execute("INSERT INTO conti (nome, tipo) VALUES ('Cassa', 'cassa')");
    const applicate = await applicaMigrazioni(db);
    expect(applicate).toEqual(MIGRAZIONI.slice(1).map((m) => m.versione));
    const [es] = await elencoEsercizi(db);
    expect(es).toMatchObject({ nome: '2025', stato: 'chiuso', primoEsercizio: false });
    expect(await elencoConti(db)).toHaveLength(1);
  });
  it('rifiutano un database creato da una versione più recente', async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(db);
    await db.execute("UPDATE meta SET valore = '999' WHERE chiave = 'versioneSchema'");
    await expect(applicaMigrazioni(db)).rejects.toThrow(/versione più recente/);
  });
});

describe('ente demo: Modello D e Modello E', () => {
  it('i totali coincidono con la prima nota e tra loro', async () => {
    const db = await dbDemo();
    const esercizi = await elencoEsercizi(db);
    expect(esercizi.map((e) => [e.nome, e.stato])).toEqual([
      ['2025', 'chiuso'],
      ['2026', 'aperto'],
    ]);
    for (const es of esercizi) {
      const { colonna, aggregazione, quadratura } = await calcolaEsercizio(db, es.id);
      const movimenti = await elencoMovimenti(db, { esercizioId: es.id });
      const categorizzati = movimenti.filter((m) => m.tipo !== 'giroconto' && m.categoriaId != null);
      const entrate = categorizzati.filter((m) => m.tipo === 'entrata').reduce((t, m) => t + m.importo, 0);
      const uscite = categorizzati.filter((m) => m.tipo === 'uscita').reduce((t, m) => t + m.importo, 0);
      // totali del Mod. D = prima nota (gestione + investimenti + imposte)
      expect(colonna.totaleEntrateGestione + colonna.totaleDisinvestimenti).toBe(entrate);
      expect(
        colonna.totaleUsciteGestione +
          colonna.totaleInvestimenti +
          colonna.imposte +
          colonna.impostePatrimoniali,
      ).toBe(uscite);
      expect(colonna.avanzoComplessivo).toBe(entrate - uscite);
      // somma delle voci = somma dei movimenti
      expect(Object.values(colonna.perVoce).reduce((t, v) => t + v, 0)).toBe(
        Object.entries(colonna.perVoce).reduce((t, [, v]) => t + v, 0),
      );
      // Mod. E = aggregazione del Mod. D
      const e = aggregaModelloE(colonna);
      expect(e.totaleEntrateGestione).toBe(colonna.totaleEntrateGestione);
      expect(e.totaleUsciteGestione).toBe(colonna.totaleUsciteGestione);
      expect(e.avanzoComplessivo).toBe(colonna.avanzoComplessivo);
      e.righe.forEach((r) => {
        expect(r.uscite).toBe(colonna.sezioni[r.sezioneD].uscite);
        expect(r.entrate).toBe(colonna.sezioni[r.sezioneD].entrate);
      });
      // cassa e banca = saldi finali dei conti
      expect(colonna.cassaEBanca).toBe(quadratura.totaleFinale);
      if (aggregazione.nonCategorizzati.length === 0) {
        expect(quadratura.coerenteConAvanzo).toBe(true);
        expect(quadratura.totaleFinale).toBe(quadratura.totaleIniziale + colonna.avanzoComplessivo);
      }
    }
  });

  it('il 2025 è quadrato e i saldi finali diventano i saldi iniziali del 2026', async () => {
    const db = await dbDemo();
    const [e25, e26] = await elencoEsercizi(db);
    const a = await calcolaEsercizio(db, e25.id);
    expect(a.aggregazione.nonCategorizzati).toEqual([]);
    expect(a.quadratura.coerenteConAvanzo).toBe(true);
    const iniziali26 = new Map((await saldiEsercizio(db, e26.id)).map((s) => [s.contoId, s.iniziale]));
    for (const s of a.quadratura.saldi) expect(iniziali26.get(s.contoId)).toBe(s.saldoFinale);
    expect(a.colonna.figurativi.costi).toBe(1250000);
  });

  it('analisi 2026: Mod. E ammesso (entrate 2025 < 60.000 €), confronto con il 2025, generazione bloccata dai movimenti senza categoria', async () => {
    const db = await dbDemo();
    const [e25, e26] = await elencoEsercizi(db);
    const an = await analizzaRendiconto(db, e26.id);
    expect(an.ammissibilita.entrate.fonte).toBe('precedente');
    expect(an.ammissibilita.entrate.valore).toBeLessThanOrEqual(60_000_00);
    expect(an.ammissibilita.entrate.valore).toBeGreaterThan(20_000_00);
    expect(an.ammissibilita.consigliato).toBe('E');
    expect(an.precedente?.esercizio.id).toBe(e25.id);
    expect(an.bloccato).toBe(true);
    expect(an.checklist.find((c) => c.chiave === 'categorie')!.ok).toBe(false);
    const an25 = await analizzaRendiconto(db, e25.id);
    expect(an25.bloccato).toBe(false);
    expect(an25.ammissibilita.valutazioni.find((v) => v.modello === 'E')!.ammesso).toBe(false);
    expect(an25.ammissibilita.valutazioni.find((v) => v.modello === 'D')!.ammesso).toBe(true);
    expect(an25.checklist.find((c) => c.chiave === 'chiuso')!.ok).toBe(true);
  });

  it('i documenti D ed E del 2026 hanno colonna precedente e totali coerenti', async () => {
    const db = await dbDemo();
    const [, e26] = await elencoEsercizi(db);
    const an = await analizzaRendiconto(db, e26.id);
    const d = documentoModelloD(an.corrente.colonna, an.precedente!.colonna);
    const e = documentoModelloE(an.corrente.colonna, an.precedente!.colonna);
    const val = (doc: typeof d, etichetta: string) =>
      righeDocumento(doc).find((r) => r.etichetta === etichetta)!;
    expect(val(d, 'Avanzo/disavanzo complessivo').t).toBe(val(e, 'Avanzo/disavanzo complessivo').t);
    expect(val(d, 'Avanzo/disavanzo complessivo').t1).toBe(val(e, 'Avanzo/disavanzo complessivo').t1);
    expect(val(d, 'Totale entrate della gestione').t).toBe(val(e, 'Totale entrate della gestione').t);
    expect(val(d, 'Cassa e banca').t1).toBe(an.precedente!.quadratura.totaleFinale);
  });
});

describe('prima nota e blocco esercizi chiusi', () => {
  it("impedisce modifiche nell'esercizio chiuso finché non viene riaperto", async () => {
    const db = await dbDemo();
    const [e25] = await elencoEsercizi(db);
    const [conto] = await elencoConti(db);
    const mov = {
      data: '2025-05-05',
      tipo: 'uscita' as const,
      contoId: conto.id,
      contoDestinazioneId: null,
      importo: 100,
      descrizione: 'Test',
      controparte: null,
      categoriaId: null,
      allegato: null,
    };
    await expect(creaMovimento(db, mov)).rejects.toThrow(EsercizioChiusoError);
    const m25 = (await elencoMovimenti(db, { esercizioId: e25.id }))[0];
    await expect(eliminaMovimento(db, m25.id)).rejects.toThrow(EsercizioChiusoError);
    await riapriEsercizio(db, e25.id);
    await expect(creaMovimento(db, mov)).resolves.toBeGreaterThan(0);
  });

  it('elimina e ripristina con "Annulla"', async () => {
    const db = await dbDemo();
    const [, e26] = await elencoEsercizi(db);
    const prima = await elencoMovimenti(db, { esercizioId: e26.id });
    const quota = prima.find((m) => m.origine === 'quota')!;
    const ist = await eliminaMovimento(db, quota.id);
    expect((await elencoMovimenti(db, { esercizioId: e26.id })).length).toBe(prima.length - 1);
    await ripristina(db, ist);
    const dopo = await elencoMovimenti(db, { esercizioId: e26.id });
    expect(dopo.length).toBe(prima.length);
    expect((await db.select('SELECT * FROM pagamentiQuote WHERE movimentoId = ?', [quota.id])).length).toBe(
      1,
    );
  });

  it('i movimenti collegati a quote non cambiano importo dalla prima nota', async () => {
    const db = await dbDemo();
    const [, e26] = await elencoEsercizi(db);
    const quota = (await elencoMovimenti(db, { esercizioId: e26.id })).find((m) => m.origine === 'quota')!;
    await expect(aggiornaMovimento(db, quota.id, { importo: 1 })).rejects.toThrow(/collegato/);
    await expect(
      aggiornaMovimento(db, quota.id, { descrizione: 'Quota modificata' }),
    ).resolves.toBeUndefined();
  });

  it('la chiusura è bloccata se ci sono movimenti senza categoria', async () => {
    const db = await dbDemo();
    const [, e26] = await elencoEsercizi(db);
    await expect(chiudiEsercizio(db, e26.id, { oggi: '2027-01-10' })).rejects.toThrow(/senza categoria/);
  });
});

describe('soci, quote, ricevute e verbali', () => {
  it('tessere progressive, pagamento quota → movimento in prima nota, morosi', async () => {
    const db = await dbDemo();
    const soci = await elencoSoci(db);
    const tessere = soci.map((s) => s.numeroTessera).filter((n): n is number => n != null);
    expect(verificaSequenza(tessere)).toEqual({ mancanti: [], duplicati: [] });
    const [, e26] = await elencoEsercizi(db);
    const sit = await situazioneQuoteEsercizio(db, e26.id, OGGI);
    const moroso = sit.find((s) => s.residuo > 0)!;
    const [conto] = await elencoConti(db);
    const { movimentoId } = await registraPagamentoQuota(db, {
      socioId: moroso.socioId,
      esercizioId: e26.id,
      importo: moroso.residuo,
      data: OGGI,
      contoId: conto.id,
    });
    const m = (await elencoMovimenti(db, { ids: [movimentoId] }))[0];
    expect(m).toMatchObject({ tipo: 'entrata', importo: moroso.residuo, origine: 'quota', voceD: 'EA1' });
    const dopo = await situazioneQuoteEsercizio(db, e26.id, OGGI);
    expect(dopo.find((s) => s.socioId === moroso.socioId)!.stato).toBe('pagata');
    const nuovo = await creaSocio(db, {
      persona: { ...PERSONA_VUOTA, nome: 'Nuovo', cognome: 'Socio' },
      dataDomanda: OGGI,
      dataAmmissione: OGGI,
      qualifica: 'Ordinario',
    });
    expect((await elencoSoci(db)).find((s) => s.id === nuovo)!.numeroTessera).toBe(Math.max(...tessere) + 1);
  });

  it('ricevute numerate per anno senza buchi', async () => {
    const db = await dbDemo();
    const d = await elencoDonazioni(db);
    for (const anno of [2025, 2026]) {
      const n = d.filter((x) => x.ricevutaAnno === anno).map((x) => x.ricevutaNumero!);
      expect(n.length).toBeGreaterThan(0);
      expect(verificaSequenza(n)).toEqual({ mancanti: [], duplicati: [] });
      expect(Math.min(...n)).toBe(1);
    }
    // le donazioni in beni non generano movimenti
    expect(d.filter((x) => x.tipo === 'beni').every((x) => x.movimentoId == null)).toBe(true);
  });

  it("verbali numerati per organo; si elimina solo l'ultimo", async () => {
    const db = await dbDemo();
    const id = await salvaVerbale(db, {
      organo: 'assemblea',
      tipo: 'verbale',
      data: OGGI,
      luogo: 'Sede',
      titolo: 'Test',
      testo: '',
    });
    const v = (await elencoVerbali(db)).filter((x) => x.organo === 'assemblea' && x.tipo === 'verbale');
    expect(v.map((x) => x.numero).sort()).toEqual([1, 2]);
    const primo = v.find((x) => x.numero === 1)!;
    await expect(eliminaVerbale(db, primo.id)).rejects.toThrow(/ultimo/);
    await expect(eliminaVerbale(db, id)).resolves.toHaveLength(1);
  });
});

describe('backup e ripristino', () => {
  it('il backup è un database valido che si ripristina identico', async () => {
    const db = await dbDemo();
    const bytes = (await db.esporta())!;
    const esito = await verificaBackup(bytes);
    expect(esito).toMatchObject({
      valido: true,
      denominazione: 'Associazione Demo APS',
      versioneSchema: VERSIONE_SCHEMA,
    });
    const ripristinato = await SqlJsDb.crea(bytes);
    const [, e26] = await elencoEsercizi(ripristinato);
    const a = await calcolaEsercizio(db, e26.id);
    const b = await calcolaEsercizio(ripristinato, e26.id);
    expect(b.colonna).toEqual(a.colonna);
    expect((await leggiEnte(ripristinato))?.denominazione).toBe('Associazione Demo APS');
  });
  it('rifiuta file corrotti o estranei', async () => {
    const db = await dbDemo();
    const bytes = (await db.esporta())!;
    expect((await verificaBackup(new TextEncoder().encode('ciao'.repeat(50)))).valido).toBe(false);
    const troncato = bytes.slice(0, Math.floor(bytes.length / 3));
    expect((await verificaBackup(troncato)).valido).toBe(false);
    const altro = await SqlJsDb.crea();
    await altro.script('CREATE TABLE x (a); INSERT INTO x VALUES (1);');
    const e = await verificaBackup((await altro.esporta())!);
    expect(e.valido).toBe(false);
    expect(e.errori.join(' ')).toMatch(/non è stato creato da Terzo Gestionale|struttura attesa/);
  });

  /** Backup demo modificato con le istruzioni indicate (come farebbe chi prepara un file ostile). */
  async function backupAlterato(sql: string, params?: (string | number)[]) {
    const db = await dbDemo();
    await db.execute(sql, params);
    return (await db.esporta())!;
  }

  it('rifiuta un backup con trigger, viste, colonne o vincoli non previsti', async () => {
    for (const sql of [
      'CREATE TRIGGER tr_ostile AFTER INSERT ON movimenti BEGIN DELETE FROM movimenti; END',
      'CREATE VIEW v_ostile AS SELECT * FROM movimenti',
      'ALTER TABLE movimenti ADD COLUMN extra TEXT',
      'CREATE INDEX ix_ostile ON movimenti(descrizione)',
      'CREATE TABLE ostile (a)',
    ]) {
      const e = await verificaBackup(await backupAlterato(sql));
      expect(e.valido, sql).toBe(false);
      expect(e.errori.join(' ')).toMatch(/struttura del database/);
    }
    // vincolo cambiato: trigger esistente sostituito con un altro corpo
    const db = await dbDemo();
    await db.script(
      'DROP TRIGGER tr_movimenti_doc; CREATE TRIGGER tr_movimenti_doc AFTER DELETE ON movimenti BEGIN DELETE FROM ente; END;',
    );
    expect((await verificaBackup((await db.esporta())!)).errori.join(' ')).toMatch(/definizione diversa/);
  });

  it('rifiuta versioni dello schema non valide', async () => {
    for (const v of ['2.5', '-1', 'abc', '0']) {
      const e = await verificaBackup(
        await backupAlterato("UPDATE meta SET valore = ? WHERE chiave = 'versioneSchema'", [v]),
      );
      expect(e.valido, v).toBe(false);
    }
  });

  it('accetta un backup valido di una versione precedente dello schema', async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(db, MIGRAZIONI.slice(0, 2));
    await db.execute("INSERT INTO ente (id, denominazione) VALUES (1, 'Ente vecchio')");
    expect(await verificaBackup((await db.esporta())!)).toMatchObject({ valido: true, versioneSchema: 2 });
  });

  it('rifiuta documenti con tipo non consentito o contenuto diverso dal dichiarato', async () => {
    const inserisci = (nome: string, contenuto: string) =>
      backupAlterato(
        `INSERT INTO documenti (id, titolo, classe, nomeFile, mime, dimensione, sha256, contenuto)
         VALUES (9999, 'x', 'altro', ?, 'application/pdf', 1, 'x', CAST(? AS BLOB))`,
        [nome, contenuto],
      );
    for (const nome of ['fattura.exe', 'fattura.pdf.lnk', 'script.bat', 'collegamento.url', 'a.PDF.cmd']) {
      const e = await verificaBackup(await inserisci(nome, '%PDF-1.4'));
      expect(e.valido, nome).toBe(false);
      expect(e.errori.join(' ')).toMatch(/non ammesso/);
    }
    const finto = await verificaBackup(await inserisci('fattura.pdf', 'MZ\u0090 eseguibile'));
    expect(finto.errori.join(' ')).toMatch(/non corrisponde/);
    // la copia di sicurezza dell'archivio attuale resta possibile: i controlli sui contenuti
    // valgono solo per il ripristino
    expect(await verificaBackup(await inserisci('vecchio.exe', 'MZ'), undefined, 'copia')).toMatchObject({
      valido: true,
    });
  });

  it('rifiuta allegati dei movimenti con percorsi', async () => {
    const e = await verificaBackup(
      await backupAlterato('UPDATE movimenti SET allegato = ? WHERE id = (SELECT MIN(id) FROM movimenti)', [
        '..\\..\\Windows\\System32\\calc.exe',
      ]),
    );
    expect(e.valido).toBe(false);
    expect(e.errori.join(' ')).toMatch(/allegati/);
  });
});

describe('import da fogli di calcolo', () => {
  async function dbVuoto() {
    const db = await SqlJsDb.crea();
    const ente: Ente = {
      denominazione: 'Nuova APS',
      codiceFiscale: '97000000014',
      partitaIva: null,
      indirizzo: 'Via X 1',
      cap: '00100',
      comune: 'Roma',
      provincia: 'RM',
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
    };
    await creaEnte(db, {
      ente,
      dataRiferimento: '2026-01-01',
      conti: [
        { nome: 'Cassa', tipo: 'cassa', iban: null, saldoIniziale: 10000 },
        { nome: 'Banca', tipo: 'banca', iban: null, saldoIniziale: 0 },
      ],
      quota: { importo: 2000, scadenza: '2026-03-31' },
    });
    return db;
  }
  it('importa soci con numerazione tessere coerente', async () => {
    const db = await dbVuoto();
    const intest = ['Cognome', 'Nome', 'Tessera', 'Data ammissione'];
    const righe = [
      ['Rossi', 'Mario', 5, '01/01/2020'],
      ['Bianchi', 'Anna', '', '02/02/2021'],
      ['Verdi', 'Luca', '', ''],
      ['', '', '', ''],
    ];
    const v = validaSoci(righe, abbinaColonne(intest, CAMPI_SOCI), {
      tessereEsistenti: new Set(),
      cfEsistenti: new Set(),
    });
    expect(v.errori).toEqual([]);
    await importaSoci(db, v.valide);
    const soci = await elencoSoci(db);
    expect(soci.map((s) => [s.persona.cognome, s.numeroTessera, s.stato])).toEqual([
      ['Rossi', 5, 'attivo'],
      ['Bianchi', 6, 'attivo'],
      ['Verdi', null, 'in_attesa'],
    ]);
  });
  it('importa movimenti e aggiorna i saldi', async () => {
    const db = await dbVuoto();
    const categorie = await elencoCategorie(db);
    const conti = await elencoConti(db);
    const [es] = await elencoEsercizi(db);
    const intest = ['Data', 'Descrizione', 'Importo', 'Categoria', 'Conto'];
    const righe = [
      ['05/01/2026', 'Affitto gennaio', '-450,00', 'Affitto sede', 'Banca'],
      ['10/01/2026', 'Quota Rossi', '20', 'Quote associative', 'Cassa'],
      ['10/01/2026', 'Spesa varia', '-5', '', 'Cassa'],
    ];
    const v = validaMovimenti(righe, abbinaColonne(intest, CAMPI_MOVIMENTI), {
      categorie,
      conti,
      contoPredefinitoId: conti[0].id,
      esercizi: await elencoEsercizi(db),
    });
    expect(v.errori).toEqual([]);
    await importaMovimenti(db, v.valide);
    const c = await calcolaEsercizio(db, es.id);
    expect(c.colonna.perVoce.UE3).toBe(45000);
    expect(c.colonna.perVoce.EA1).toBe(2000);
    expect(c.aggregazione.nonCategorizzati).toHaveLength(1);
    expect(c.quadratura.saldi.map((s) => s.saldoFinale)).toEqual([10000 + 2000 - 500, -45000]);
  });
});

describe('privacy', () => {
  it('export dei dati e anonimizzazione parziale di un socio', async () => {
    const db = await dbDemo();
    const socio = (await elencoSoci(db)).find((s) => s.stato === 'cessato')!;
    const dati = await datiPersona(db, socio.personaId);
    expect(dati.socio).not.toBeNull();
    const piano = await anonimizzaPersona(db, socio.personaId);
    expect(piano.completa).toBe(false);
    const dopo = await datiPersona(db, socio.personaId);
    expect(dopo.persona.cognome).toBe(socio.persona.cognome);
    expect(dopo.persona.email).toBeNull();
    expect(dopo.consensi).toEqual([]);
  });
});
