// SPDX-License-Identifier: EUPL-1.2
/** Registro dei volontari inalterabile (art. 17 CTS, DM 6/10/2021 art. 3, art. 2215-bis c.c.). */
import { SqlJsDb } from './sqljs';
import { caricaDemo } from './repo/setup';
import { applicaMigrazioni, MIGRAZIONI } from './migrazioni';
import {
  elencoVolontari,
  salvaVolontario,
  storicoVolontario,
  verificaRegistroVolontari,
} from './repo/registri';
import { aggiornaPersona } from './repo/soci';
import { anonimizzaPersona } from './repo/privacyImport';

const OGGI = '2026-10-15';

describe('registro dei volontari', () => {
  let db: SqlJsDb;
  beforeEach(async () => {
    db = await SqlJsDb.crea();
    await caricaDemo(db, OGGI);
  });

  it('numera le iscrizioni in modo progressivo e stabile', async () => {
    const prima = await elencoVolontari(db);
    expect(prima.map((v) => v.numero)).toEqual(prima.map((_, i) => i + 1));
    const v = prima[0];
    await salvaVolontario(db, { ...v, attivita: 'Doposcuola e biblioteca' });
    await salvaVolontario(db, {
      personaId: v.personaId,
      socioId: null,
      dataInizio: '2026-10-01',
      dataFine: null,
      attivita: 'Nuovo',
      assicurazioneCompagnia: null,
      assicurazionePolizza: null,
      assicurazioneScadenza: null,
      note: null,
    });
    const dopo = await elencoVolontari(db);
    expect(dopo).toHaveLength(prima.length + 1);
    expect(dopo.find((x) => x.id === v.id)!.numero).toBe(v.numero);
    expect(dopo.at(-1)!.numero).toBe(prima.length + 1);
  });

  it('non consente di eliminare iscrizioni, cambiare numero o toccare lo storico', async () => {
    const [v] = await elencoVolontari(db);
    await expect(db.execute('DELETE FROM volontari WHERE id = ?', [v.id])).rejects.toThrow(
      /non si eliminano/,
    );
    await expect(db.execute('UPDATE volontari SET numero = 999 WHERE id = ?', [v.id])).rejects.toThrow(
      /non si modifica/,
    );
    await expect(db.execute("UPDATE volontariStorico SET dati = '{}'")).rejects.toThrow(/non si modifica/);
    await expect(db.execute('DELETE FROM volontariStorico')).rejects.toThrow(/non si cancella/);
  });

  it('registra iscrizione, modifica, cancellazione e riattivazione nello storico concatenato', async () => {
    const [v] = await elencoVolontari(db);
    await salvaVolontario(db, { ...v, note: 'Corretta la polizza' });
    await salvaVolontario(db, { ...v, note: 'Corretta la polizza', dataFine: '2026-10-10' });
    await salvaVolontario(db, { ...v, note: 'Corretta la polizza', dataFine: null });
    // salvataggio senza modifiche: nessuna voce
    await salvaVolontario(db, { ...v, note: 'Corretta la polizza', dataFine: null });
    const s = await storicoVolontario(db, v.id);
    expect(s.map((x) => x.operazione)).toEqual(['iscrizione', 'modifica', 'cancellazione', 'riattivazione']);
    const esito = await verificaRegistroVolontari(db);
    expect(esito.integro).toBe(true);
    expect(esito.ultimaImpronta).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rileva le modifiche fatte fuori dal programma', async () => {
    const [v] = await elencoVolontari(db);
    expect((await verificaRegistroVolontari(db)).integro).toBe(true);
    await db.execute("UPDATE volontari SET attivita = 'alterata' WHERE id = ?", [v.id]);
    const esito = await verificaRegistroVolontari(db);
    expect(esito.integro).toBe(false);
    expect(esito.problemi.join(' ')).toMatch(new RegExp(`n\\. ${v.numero} modificata fuori dal programma`));
  });

  it('mantiene una sola catena con operazioni contemporanee', async () => {
    const [a, b] = await elencoVolontari(db);
    await Promise.all([
      elencoVolontari(db),
      salvaVolontario(db, { ...a, note: 'uno' }),
      salvaVolontario(db, { ...b, note: 'due' }),
      verificaRegistroVolontari(db),
      salvaVolontario(db, { ...a, note: 'tre' }),
    ]);
    const esito = await verificaRegistroVolontari(db);
    expect(esito.problemi).toEqual([]);
    expect((await storicoVolontario(db, a.id)).map((x) => x.operazione)).toEqual([
      'iscrizione',
      'modifica',
      'modifica',
    ]);
  });

  it('registra nello storico le modifiche all’anagrafica del volontario', async () => {
    const [v] = await elencoVolontari(db);
    await aggiornaPersona(db, v.personaId, { indirizzo: 'Via Nuova 1' });
    // email e telefono non sono stampati nel registro: nessuna voce
    await aggiornaPersona(db, v.personaId, { email: 'nuova@example.org' });
    expect((await storicoVolontario(db, v.id)).map((x) => x.operazione)).toEqual(['iscrizione', 'modifica']);
    expect((await verificaRegistroVolontari(db)).integro).toBe(true);
  });

  it('registra l’anonimizzazione e rileva le modifiche all’anagrafica fatte fuori dal programma', async () => {
    const [v, w] = await elencoVolontari(db);
    // l'anonimizzazione (completa o parziale) non deve lasciare il registro disallineato
    await anonimizzaPersona(db, v.personaId);
    expect((await verificaRegistroVolontari(db)).integro).toBe(true);
    await db.execute("UPDATE persone SET cognome = 'Alterato' WHERE id = ?", [w.personaId]);
    const esito = await verificaRegistroVolontari(db);
    expect(esito.problemi.join(' ')).toMatch(new RegExp(`n\\. ${w.numero} modificata fuori dal programma`));
  });

  it('rileva voci dello storico ricostruite senza ricalcolare la catena', async () => {
    // simulazione di un file manomesso: storico ricreato senza i trigger
    await db.script(`
      DROP TRIGGER tr_volontariStorico_no_update;
      UPDATE volontariStorico SET quando = '2020-01-01T00:00:00.000Z' WHERE id = 1;
    `);
    const esito = await verificaRegistroVolontari(db);
    expect(esito.integro).toBe(false);
    expect(esito.problemi[0]).toMatch(/Voce 1 dello storico alterata/);
  });
});

describe('migrazione del registro dei volontari', () => {
  it('numera per data di inizio le iscrizioni esistenti e crea lo storico iniziale', async () => {
    const db = await SqlJsDb.crea();
    await applicaMigrazioni(
      db,
      MIGRAZIONI.filter((m) => m.versione <= 3),
    );
    await db.script(`
      INSERT INTO persone (id, tipo, nome, cognome) VALUES (1, 'fisica', 'Anna', 'Neri'), (2, 'fisica', 'Bruno', 'Verdi');
      INSERT INTO volontari (id, personaId, dataInizio, attivita) VALUES (10, 1, '2025-05-01', 'B'), (11, 2, '2024-01-01', 'A');
    `);
    await applicaMigrazioni(db);
    const v = await elencoVolontari(db);
    expect(v.map((x) => [x.id, x.numero])).toEqual([
      [11, 1],
      [10, 2],
    ]);
    expect((await storicoVolontario(db, 10)).map((s) => s.operazione)).toEqual(['iscrizione']);
    expect((await verificaRegistroVolontari(db)).integro).toBe(true);
  });
});
