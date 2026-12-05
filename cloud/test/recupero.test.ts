// SPDX-License-Identifier: EUPL-1.2
/** Cambio password e recupero con il codice di recupero. */
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { nuovaSessione, ruotaChiavi, statoChiavi } from '../src/account';
import { altroDispositivo, api, b64, nuovoEnte, registra } from './aiuti';

describe('cambio password', () => {
  it('richiede la chiave attuale e le nuove chiavi di tutti gli enti', async () => {
    const u = await registra();
    const [e1, e2] = [await nuovoEnte(u), await nuovoEnte(u)];
    const nuova = b64(32);
    const corpo = (chiaveAccesso: string, enti: { ente: string; chiavePrincipale: string }[]) => ({
      chiaveAccesso,
      nuovaSale: b64(16),
      nuovaChiaveAccesso: nuova,
      enti,
    });
    expect((await api('POST', '/v1/account/password', corpo(b64(32), []), u.token)).stato).toBe(403);
    const parziale = await api(
      'POST',
      '/v1/account/password',
      corpo(u.chiaveAccesso, [{ ente: e1, chiavePrincipale: b64(72) }]),
      u.token,
    );
    expect(parziale).toMatchObject({ stato: 400, dati: { errore: 'richiesta_non_valida' } });

    const altro = await api('POST', '/v1/accesso', {
      email: u.email,
      chiaveAccesso: u.chiaveAccesso,
      etichettaDispositivo: b64(40),
    });
    const k1 = b64(72);
    const ok = await api(
      'POST',
      '/v1/account/password',
      corpo(u.chiaveAccesso, [
        { ente: e1, chiavePrincipale: k1 },
        { ente: e2, chiavePrincipale: b64(72) },
      ]),
      u.token,
    );
    expect(ok.stato).toBe(200);
    // la sessione corrente resta, le altre si chiudono
    expect((await api('GET', '/v1/account', undefined, u.token)).stato).toBe(200);
    expect((await api('GET', '/v1/account', undefined, altro.dati.token)).stato).toBe(401);
    expect(
      (
        await api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: u.chiaveAccesso,
          dispositivo: u.dispositivo,
        })
      ).stato,
    ).toBe(401);
    expect(
      (await api('POST', '/v1/accesso', { email: u.email, chiaveAccesso: nuova, dispositivo: u.dispositivo }))
        .stato,
    ).toBe(200);
    expect((await api('GET', `/v1/enti/${e1}`, undefined, u.token)).dati.chiavePrincipale).toBe(k1);
  });
});

describe('recupero', () => {
  it('consegna la chiave protetta col codice di recupero solo a chi ha la prova giusta', async () => {
    const u = await registra();
    const prova = b64(32);
    const ente = await nuovoEnte(u, prova);
    const r = await api('POST', '/v1/recupero/chiave', { email: u.email, ente, prova });
    expect(r.stato).toBe(200);
    expect(r.dati.chiaveRecupero).toEqual(expect.any(String));
    for (const corpo of [
      { email: u.email, ente, prova: b64(32) },
      { email: 'altro@example.org', ente, prova },
    ])
      expect(await api('POST', '/v1/recupero/chiave', corpo)).toMatchObject({
        stato: 403,
        dati: { errore: 'recupero_negato' },
      });
  });

  it('reimposta la password solo con le prove di tutti gli enti e chiude tutte le sessioni', async () => {
    const u = await registra();
    const [p1, p2] = [b64(32), b64(32)];
    const [e1, e2] = [await nuovoEnte(u, p1), await nuovoEnte(u, p2)];
    const nuova = b64(32);
    const corpo = (enti: { ente: string; prova: string; chiavePrincipale: string }[]) => ({
      email: u.email,
      nuovaSale: b64(16),
      nuovaChiaveAccesso: nuova,
      enti,
    });
    expect(
      (
        await api(
          'POST',
          '/v1/recupero/reimposta',
          corpo([{ ente: e1, prova: p1, chiavePrincipale: b64(72) }]),
        )
      ).stato,
    ).toBe(400);
    const provaErrata = await api(
      'POST',
      '/v1/recupero/reimposta',
      corpo([
        { ente: e1, prova: p1, chiavePrincipale: b64(72) },
        { ente: e2, prova: b64(32), chiavePrincipale: b64(72) },
      ]),
    );
    expect(provaErrata).toMatchObject({ stato: 403, dati: { errore: 'recupero_negato' } });
    expect(
      (
        await api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: u.chiaveAccesso,
          dispositivo: u.dispositivo,
        })
      ).stato,
    ).toBe(200);

    const ok = await api(
      'POST',
      '/v1/recupero/reimposta',
      corpo([
        { ente: e2, prova: p2, chiavePrincipale: b64(72) },
        { ente: e1, prova: p1, chiavePrincipale: b64(72) },
      ]),
    );
    expect(ok.stato).toBe(200);
    expect((await api('GET', '/v1/account', undefined, u.token)).stato).toBe(401);
    expect(
      (
        await api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: u.chiaveAccesso,
          dispositivo: u.dispositivo,
        })
      ).stato,
    ).toBe(401);
    expect(
      (await api('POST', '/v1/accesso', { email: u.email, chiaveAccesso: nuova, dispositivo: u.dispositivo }))
        .stato,
    ).toBe(200);
  });

  it('senza una prova valida la risposta non rivela se l’account esiste né quanti enti ha', async () => {
    const u = await registra();
    await nuovoEnte(u, b64(32));
    await nuovoEnte(u, b64(32));
    const conEnti = (email: string, enti: unknown[]) =>
      api('POST', '/v1/recupero/reimposta', { email, nuovaSale: b64(16), nuovaChiaveAccesso: b64(32), enti });
    const voce = () => ({ ente: 'ente_inesistente0000000', prova: b64(32), chiavePrincipale: b64(72) });
    for (const email of [u.email, 'sconosciuto@example.org'])
      for (const enti of [[voce()], [voce(), voce()].map((v, i) => ({ ...v, ente: `${v.ente}${i}` }))]) {
        const r = await conEnti(email, enti);
        expect(r).toMatchObject({ stato: 403, dati: { errore: 'recupero_negato' } });
      }
  });

  it('nega il recupero per indirizzi sconosciuti o account senza enti', async () => {
    const u = await registra();
    for (const email of [u.email, 'sconosciuto@example.org'])
      expect(
        await api('POST', '/v1/recupero/reimposta', {
          email,
          nuovaSale: b64(16),
          nuovaChiaveAccesso: b64(32),
          enti: [],
        }),
      ).toMatchObject({ stato: 403, dati: { errore: 'recupero_negato' } });
  });
});

describe('generazione delle chiavi dell’account', () => {
  const corpoEnte = () => ({
    nome: b64(48),
    chiavePrincipale: b64(72),
    chiaveRecupero: b64(72),
    provaRecupero: b64(32),
  });

  it('una sessione nata prima di una rotazione non può attivare enti', async () => {
    const u = await registra();
    const altro = await altroDispositivo(u);
    // rotazione avvenuta dopo che la richiesta di «altro» è stata autenticata
    await env.DB.prepare('UPDATE account SET generazione = generazione + 1 WHERE id = ?')
      .bind(u.account)
      .run();
    const r = await api('POST', '/v1/enti', corpoEnte(), altro.token);
    expect(r).toMatchObject({ stato: 409, dati: { errore: 'conflitto_chiavi' } });
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM enti WHERE account_id = ?')
      .bind(u.account)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it('la rotazione fallisce se nel frattempo è stato attivato un ente, e non cambia nulla', async () => {
    const u = await registra();
    const e1 = await nuovoEnte(u);
    const attesa = await statoChiavi(env, u.account);
    // un altro dispositivo attiva un ente tra la lettura e la rotazione
    const e2 = await nuovoEnte(await altroDispositivo(u));
    const prima = await env.DB.prepare('SELECT sale, impronta_accesso, generazione FROM account WHERE id = ?')
      .bind(u.account)
      .first();
    const ok = await ruotaChiavi(env, {
      account: u.account,
      attesa,
      nuovaSale: b64(16),
      nuovaImpronta: 'f'.repeat(64),
      chiavi: new Map([[e1, { chiavePrincipale: b64(72) }]]),
      sessioneDaTenere: null,
    });
    expect(ok).toBe(false);
    expect(
      await env.DB.prepare('SELECT sale, impronta_accesso, generazione FROM account WHERE id = ?')
        .bind(u.account)
        .first(),
    ).toEqual(prima);
    expect((await api('GET', '/v1/account', undefined, u.token)).stato).toBe(200);
    expect((await api('GET', `/v1/enti/${e2}`, undefined, u.token)).stato).toBe(200);
  });

  it('un accesso verificato con le credenziali vecchie non crea una sessione dopo la rotazione', async () => {
    const u = await registra();
    const verificate = (await env.DB.prepare(
      'SELECT generazione, impronta_accesso AS impronta FROM account WHERE id = ?',
    )
      .bind(u.account)
      .first<{ generazione: number; impronta: string }>())!;
    // cambio password completato tra la verifica e la creazione della sessione
    const nuova = b64(32);
    expect(
      (
        await api(
          'POST',
          '/v1/account/password',
          { chiaveAccesso: u.chiaveAccesso, nuovaSale: b64(16), nuovaChiaveAccesso: nuova, enti: [] },
          u.token,
        )
      ).stato,
    ).toBe(200);
    await expect(nuovaSessione(env, u.account, u.dispositivo, verificate)).rejects.toThrow(/appena cambiate/);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessioni WHERE account_id = ?')
      .bind(u.account)
      .first<{ n: number }>();
    expect(n!.n).toBe(1); // solo quella di chi ha cambiato la password
  });

  it('un cambio password verificato prima di un’altra rotazione non la sovrascrive', async () => {
    const u = await registra();
    const altro = await altroDispositivo(u);
    // «altro» verifica la chiave attuale (generazione 0)...
    const verificata = 0;
    // ...ma intanto «u» completa un cambio password (generazione 1)
    const vincente = b64(32);
    expect(
      (
        await api(
          'POST',
          '/v1/account/password',
          { chiaveAccesso: u.chiaveAccesso, nuovaSale: b64(16), nuovaChiaveAccesso: vincente, enti: [] },
          u.token,
        )
      ).stato,
    ).toBe(200);
    const ok = await ruotaChiavi(env, {
      account: u.account,
      attesa: { ...(await statoChiavi(env, u.account)), generazione: verificata },
      nuovaSale: b64(16),
      nuovaImpronta: 'e'.repeat(64),
      chiavi: new Map(),
      sessioneDaTenere: null,
    });
    expect(ok).toBe(false);
    expect((await api('GET', '/v1/account', undefined, altro.token)).stato).toBe(401);
    expect(
      (
        await api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: vincente,
          dispositivo: u.dispositivo,
        })
      ).stato,
    ).toBe(200);
  });

  it('dopo il cambio password la sessione corrente attiva enti con la nuova generazione', async () => {
    const u = await registra();
    const ok = await api(
      'POST',
      '/v1/account/password',
      { chiaveAccesso: u.chiaveAccesso, nuovaSale: b64(16), nuovaChiaveAccesso: b64(32), enti: [] },
      u.token,
    );
    expect(ok.stato).toBe(200);
    expect((await api('POST', '/v1/enti', corpoEnte(), u.token)).stato).toBe(201);
  });
});

describe('eliminazione dell’account', () => {
  it('mentre è in corso, nessun dispositivo può accedere o attivare enti', async () => {
    const u = await registra();
    const altro = await altroDispositivo(u);
    // eliminazione iniziata (segnata) ma non ancora conclusa
    await env.DB.prepare('UPDATE account SET eliminazione = ? WHERE id = ?')
      .bind(new Date().toISOString(), u.account)
      .run();
    const r = await api(
      'POST',
      '/v1/enti',
      { nome: b64(48), chiavePrincipale: b64(72), chiaveRecupero: b64(72), provaRecupero: b64(32) },
      altro.token,
    );
    expect(r).toMatchObject({ stato: 409, dati: { errore: 'account_in_eliminazione' } });
    expect(
      (
        await api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: u.chiaveAccesso,
          dispositivo: u.dispositivo,
        })
      ).stato,
    ).toBe(401);
    // la stessa sessione può ripetere l'eliminazione fino in fondo
    expect((await api('DELETE', '/v1/account', { chiaveAccesso: u.chiaveAccesso }, u.token)).stato).toBe(200);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM account WHERE id = ?')
      .bind(u.account)
      .first<{ n: number }>();
    expect(n!.n).toBe(0);
  });
});
