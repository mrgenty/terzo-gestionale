// SPDX-License-Identifier: EUPL-1.2
/** Integrazione dei moduli di gestione con la contabilità (ente demo su sql.js). */
import { SqlJsDb } from './sqljs';
import { caricaDemo } from './repo/setup';
import { elencoConti, elencoEsercizi, leggiImpostazione } from './repo/ente';
import {
  aggiornaMovimento,
  creaMovimento,
  eliminaMovimento,
  elencoMovimenti,
  ripristina,
} from './repo/movimenti';
import {
  budgetEsercizio,
  consuntivoEvento,
  elencoCinquePerMille,
  elencoEventi,
  elencoRaccolte,
  elencoTurni,
  imputazioniDi,
  impostaPartecipazione,
  incassiCinquePerMilleLiberi,
  occasionaliNonAttribuiti,
  partecipazioni,
  rendicontoDiRaccolta,
  salvaImputazione,
  salvaTurno,
  situazioneAnnualita,
} from './repo/gestione';
import {
  archiviaDocumento,
  contenutoDocumento,
  documentiCollegati,
  elencoDocumenti,
  usciteSenzaGiustificativo,
} from './repo/documenti';
import { calcolaEsercizio } from './repo/rendiconti';
import { verificaBackup } from './verificaBackup';

const OGGI = '2026-10-15';
let db: SqlJsDb;
beforeEach(async () => {
  db = await SqlJsDb.crea();
  await caricaDemo(db, OGGI);
});

describe('raccolte fondi ed eventi', () => {
  it('il rendiconto della raccolta riusa i movimenti e coincide con la sezione C del rendiconto', async () => {
    const raccolte = await elencoRaccolte(db);
    expect(raccolte.map((r) => r.nome)).toEqual([
      "Raccolta fondi Festa d'estate 2026",
      'Mercatino di Natale 2025',
      "Raccolta fondi Festa d'estate 2025",
    ]);
    const festa25 = raccolte[2];
    const { rendiconto } = await rendicontoDiRaccolta(db, festa25.id);
    expect(rendiconto).toMatchObject({
      danaro: 241000,
      totaleB: 90000,
      beniValore: 18000,
      totaleA: 259000,
      risultato: 169000,
      contanti: 241000,
    });
    // coerenza con la contabilità: le raccolte occasionali 2025 coprono tutta la voce C.2 del 2025
    const [e25] = await elencoEsercizi(db);
    const c = await calcolaEsercizio(db, e25.id);
    const entrateRaccolte = (
      await Promise.all(
        raccolte.filter((r) => r.dataInizio < '2026').map((r) => rendicontoDiRaccolta(db, r.id)),
      )
    ).reduce((t, x) => t + x.rendiconto.danaro, 0);
    expect(entrateRaccolte).toBe(c.colonna.perVoce.EC2);
    expect(await occasionaliNonAttribuiti(db, e25.id)).toEqual([]);
  });

  it('non si può attribuire due volte lo stesso importo né un movimento fuori dalla sezione C', async () => {
    const [r26] = await elencoRaccolte(db);
    const festa25 = (await elencoRaccolte(db)).find(
      (r) => r.nome.endsWith('2025') && r.nome.includes('Festa'),
    )!;
    const imp = await imputazioniDi(db, 'raccolta', r26.id);
    // attribuzione dello stesso movimento a un'altra raccolta: eccede l'importo
    await expect(
      salvaImputazione(db, {
        movimentoId: imp[0].movimentoId,
        ambito: 'raccolta',
        riferimentoId: festa25.id,
        importo: 1,
        voce: 'beni',
        daAccantonamento: false,
      }),
    ).rejects.toThrow(/al massimo/);
    const affitto = (await elencoMovimenti(db, { esercizioId: (await elencoEsercizi(db))[1].id })).find((m) =>
      m.descrizione.startsWith('Affitto sede'),
    )!;
    await expect(
      salvaImputazione(db, {
        movimentoId: affitto.id,
        ambito: 'raccolta',
        riferimentoId: r26.id,
        importo: 100,
        voce: 'beni',
        daAccantonamento: false,
      }),
    ).rejects.toThrow(/sezione C/);
  });

  it("una modifica del movimento non può rendere incoerente l'attribuzione", async () => {
    const [r26] = await elencoRaccolte(db);
    const imp = (await imputazioniDi(db, 'raccolta', r26.id)).find((i) => i.tipo === 'uscita')!;
    await expect(aggiornaMovimento(db, imp.movimentoId, { importo: 100 })).rejects.toThrow(/attribuito/);
    await expect(
      aggiornaMovimento(db, imp.movimentoId, { descrizione: 'Nuova descrizione' }),
    ).resolves.toBeUndefined();
  });

  it('eliminare un movimento e annullare ripristina anche attribuzioni e documenti collegati', async () => {
    const [r26] = await elencoRaccolte(db);
    const imp = await imputazioniDi(db, 'raccolta', r26.id);
    const id = imp[0].movimentoId;
    const doc = await archiviaDocumento(db, {
      titolo: 'Scontrino',
      classe: 'scontrino',
      nomeFile: 's.txt',
      bytes: new TextEncoder().encode('scontrino'),
      collegamenti: [{ ambito: 'movimento', riferimentoId: id }],
    });
    const ist = await eliminaMovimento(db, id);
    expect((await imputazioniDi(db, 'raccolta', r26.id)).some((i) => i.movimentoId === id)).toBe(false);
    expect(await documentiCollegati(db, 'movimento', id)).toEqual([]);
    await ripristina(db, ist);
    expect((await imputazioniDi(db, 'raccolta', r26.id)).length).toBe(imp.length);
    expect((await documentiCollegati(db, 'movimento', id)).map((d) => d.id)).toEqual([doc.id]);
  });

  it('evento: risultato e consuntivo per categoria dalle attribuzioni', async () => {
    const ev = (await elencoEventi(db)).find((e) => e.nome === "Festa d'estate 2025")!;
    const cons = await consuntivoEvento(db, ev.id);
    expect(cons.reduce((t, r) => t + r.importo, 0)).toBe(241000 + 68000 + 22000);
  });
});

describe('5 per mille', () => {
  it("il modulo è attivo nell'ente demo e l'annualità quadra con incasso e spese", async () => {
    expect(await leggiImpostazione(db, 'moduli', { cinquePerMille: false })).toEqual({
      cinquePerMille: true,
    });
    const [a] = await elencoCinquePerMille(db);
    const { situazione, incasso } = await situazioneAnnualita(db, a.id);
    expect(incasso).toMatchObject({ importo: 184520, voceD: 'EA5' });
    expect(situazione).toMatchObject({
      speseDirette: 162000,
      totaleModA: 184520,
      daImpiegare: 0,
      accantonamentoResiduo: 22520,
    });
    expect(await incassiCinquePerMilleLiberi(db)).toEqual([]);
  });

  it('le spese attribuite al 5 per mille devono essere uscite', async () => {
    const [a] = await elencoCinquePerMille(db);
    const entrata = (
      await elencoMovimenti(db, { esercizioId: (await elencoEsercizi(db))[1].id, tipo: 'entrata' })
    )[0];
    await expect(
      salvaImputazione(db, {
        movimentoId: entrata.id,
        ambito: 'cinquepermille',
        riferimentoId: a.id,
        importo: 100,
        voce: '2',
        daAccantonamento: false,
      }),
    ).rejects.toThrow(/uscite/);
  });
});

describe('budget, turni, documenti', () => {
  it("il budget dell'anno parte dal consuntivo precedente", async () => {
    const [e25, e26] = await elencoEsercizi(db);
    const b = await budgetEsercizio(db, e26.id);
    const c25 = await calcolaEsercizio(db, e25.id);
    expect(b.length).toBeGreaterThan(10);
    const totaleUsciteBudget = b.reduce((t, r) => t + r.importo, 0);
    expect(totaleUsciteBudget).toBeGreaterThan(c25.colonna.totaleUsciteGestione);
  });

  it('turni: ore registrate e niente assegnazioni sovrapposte', async () => {
    const turni = await elencoTurni(db);
    expect(turni.length).toBe(4);
    const p = await partecipazioni(
      db,
      turni.map((t) => t.id),
    );
    expect(p.filter((x) => x.stato === 'presente').length).toBeGreaterThan(0);
    const allestimento = turni.find((t) => t.data === '2026-06-14' && t.titolo.startsWith('Allestimento'))!;
    const vol = p.find((x) => x.turnoId === allestimento.id)!.volontarioId;
    const sovrapposto = await salvaTurno(db, {
      titolo: 'Spesa',
      data: '2026-06-14',
      oraInizio: '16:00',
      oraFine: '17:00',
      luogo: '',
      attivita: '',
      eventoId: null,
      postiRichiesti: 1,
      note: null,
    });
    await expect(
      impostaPartecipazione(db, { turnoId: sovrapposto, volontarioId: vol, stato: 'assegnato' }),
    ).rejects.toThrow(/già impegnato/);
    await expect(
      impostaPartecipazione(db, { turnoId: sovrapposto, volontarioId: vol, stato: 'disponibile' }),
    ).resolves.toBeUndefined();
  });

  it('documenti: archiviati nel database, senza duplicati, integri e inclusi nel backup', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.4 Fattura n. 12 del 2026');
    const a = await archiviaDocumento(db, {
      titolo: 'Fattura 12',
      classe: 'fattura',
      nomeFile: 'fattura-12.pdf',
      bytes,
    });
    const b = await archiviaDocumento(db, {
      titolo: 'Copia',
      classe: 'fattura',
      nomeFile: 'copia.pdf',
      bytes,
      collegamenti: [{ ambito: 'evento', riferimentoId: 1 }],
    });
    expect(b).toEqual({ id: a.id, esistente: true });
    const letto = await contenutoDocumento(db, a.id);
    expect(letto.bytes).toEqual(bytes);
    expect(letto.mime).toBe('application/pdf');
    expect((await elencoDocumenti(db)).find((d) => d.id === a.id)!.collegamenti).toEqual([
      { ambito: 'evento', riferimentoId: 1 },
    ]);
    const backup = await SqlJsDb.crea((await db.esporta())!);
    expect((await contenutoDocumento(backup, a.id)).bytes).toEqual(bytes);
    expect((await verificaBackup((await db.esporta())!)).valido).toBe(true);
    // file danneggiato: rilevato dall'impronta
    await db.execute("UPDATE documenti SET contenuto = unhex('00') WHERE id = ?", [a.id]);
    await expect(contenutoDocumento(db, a.id)).rejects.toThrow(/danneggiato/);
  });

  it('segnala le uscite senza giustificativo', async () => {
    const [, e26] = await elencoEsercizi(db);
    const [conto] = await elencoConti(db);
    const id = await creaMovimento(db, {
      data: '2026-10-01',
      tipo: 'uscita',
      contoId: conto.id,
      contoDestinazioneId: null,
      importo: 1000,
      descrizione: 'Spesa senza scontrino',
      controparte: null,
      categoriaId: null,
      allegato: null,
    });
    expect((await usciteSenzaGiustificativo(db, e26.id)).some((m) => m.id === id)).toBe(true);
  });
});

describe('chiusura guidata', () => {
  it('distingue anomalie bloccanti e avvisi, e impedisce la chiusura finché ci sono bloccanti', async () => {
    const { controlliChiusura, chiudiEsercizioVerificato } = await import('./repo/controlli');
    const [e25, e26] = await elencoEsercizi(db);
    const c25 = await controlliChiusura(db, e25.id, OGGI);
    expect(c25.bloccanti).toBe(0);
    expect(c25.esercizioChiuso).toBe(true);
    const c26 = await controlliChiusura(db, e26.id, OGGI);
    const bloccanti = c26.sezioni.flatMap((s) => s.controlli).filter((c) => c.gravita === 'bloccante');
    expect(bloccanti.map((c) => c.chiave)).toEqual(['categorie', 'quadratura']);
    expect(c26.sezioni.map((s) => s.chiave)).toContain('cinquepermille');
    const avvisi = c26.sezioni
      .flatMap((s) => s.controlli)
      .filter((c) => c.gravita === 'avviso')
      .map((c) => c.chiave);
    expect(avvisi).toEqual(expect.arrayContaining(['morosi', 'giustificativi', 'estratti-mancanti']));
    await expect(chiudiEsercizioVerificato(db, e26.id, { oggi: '2027-01-10' })).rejects.toThrow(
      /anomalie bloccanti/,
    );
  });
});
