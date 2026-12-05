// SPDX-License-Identifier: EUPL-1.2
/** Cambio password e recupero con il codice di recupero. */
import { describe, expect, it } from 'vitest';
import { api, b64, nuovoEnte, registra } from './aiuti';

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
