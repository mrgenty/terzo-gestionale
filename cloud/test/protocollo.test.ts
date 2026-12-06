// SPDX-License-Identifier: EUPL-1.2
import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import {
  altroDispositivo,
  api,
  b64,
  caricaVersione,
  invito,
  nuovoEnte,
  pacchetto,
  registra,
  trasferisci,
} from './aiuti';

describe('registrazione con invito', () => {
  const corpo = async (codice: string, email = 'nuovo@example.org') => ({
    invito: codice,
    email,
    sale: b64(16),
    chiaveAccesso: b64(32),
    etichettaDispositivo: b64(40),
  });

  it('crea account, dispositivo e sessione; l’invito vale una sola volta', async () => {
    const codice = await invito();
    const r = await api('POST', '/v1/registrazione', await corpo(codice));
    expect(r.stato).toBe(201);
    expect(r.dati.account).toMatch(/^acc_/);
    expect(r.dati.dispositivo).toMatch(/^dis_/);
    expect(r.dati.token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const riuso = await api('POST', '/v1/registrazione', await corpo(codice, 'altro@example.org'));
    expect(riuso).toMatchObject({ stato: 403, dati: { errore: 'invito_non_valido' } });
    const account = await env.DB.prepare('SELECT COUNT(*) AS n FROM account WHERE email = ?')
      .bind('altro@example.org')
      .first<{ n: number }>();
    expect(account!.n).toBe(0);
  });

  it('rifiuta inviti sconosciuti, scaduti o destinati a un altro indirizzo', async () => {
    for (const codice of [
      'codice-inesistente-123456',
      await invito({ scade: '2020-01-01T00:00:00.000Z' }),
      await invito({ email: 'destinatario@example.org' }),
    ]) {
      const r = await api('POST', '/v1/registrazione', await corpo(codice, 'intruso@example.org'));
      expect(r).toMatchObject({ stato: 403, dati: { errore: 'invito_non_valido' } });
    }
    const giusto = await api(
      'POST',
      '/v1/registrazione',
      await corpo(await invito({ email: 'destinatario@example.org' }), 'Destinatario@Example.org'),
    );
    expect(giusto.stato).toBe(201);
  });

  it('non registra due volte lo stesso indirizzo e lascia l’invito valido', async () => {
    await registra('doppio@example.org');
    const codice = await invito();
    const r = await api('POST', '/v1/registrazione', await corpo(codice, 'doppio@example.org'));
    // stessa risposta di un invito non valido: non si scopre chi è registrato
    expect(r).toMatchObject({ stato: 403, dati: { errore: 'invito_non_valido' } });
    expect((await api('POST', '/v1/registrazione', await corpo(codice, 'terzo@example.org'))).stato).toBe(
      201,
    );
  });

  it('un invito resta consumato anche dopo l’eliminazione dell’account', async () => {
    const codice = await invito();
    const c = await corpo(codice, 'eliminato@example.org');
    const r = await api('POST', '/v1/registrazione', c);
    expect(r.stato).toBe(201);
    const del = await api('DELETE', '/v1/account', { chiaveAccesso: c.chiaveAccesso }, r.dati.token);
    expect(del.stato).toBe(200);
    for (const email of ['eliminato@example.org', 'altro-ancora@example.org'])
      expect(await api('POST', '/v1/registrazione', await corpo(codice, email))).toMatchObject({
        stato: 403,
        dati: { errore: 'invito_non_valido' },
      });
  });

  it('valida i campi', async () => {
    const r = await api('POST', '/v1/registrazione', {
      ...(await corpo(await invito())),
      chiaveAccesso: b64(16),
    });
    expect(r).toMatchObject({ stato: 400, dati: { errore: 'richiesta_non_valida' } });
  });
});

describe('accesso', () => {
  it('restituisce il sale reale, o uno finto ma stabile per gli indirizzi sconosciuti', async () => {
    const sale = b64(16);
    await api('POST', '/v1/registrazione', {
      invito: await invito(),
      email: 'sale@example.org',
      sale,
      chiaveAccesso: b64(32),
      etichettaDispositivo: b64(40),
    });
    expect((await api('POST', '/v1/accesso/sale', { email: 'sale@example.org' })).dati.sale).toBe(sale);
    const a = await api('POST', '/v1/accesso/sale', { email: 'nessuno@example.org' });
    const b = await api('POST', '/v1/accesso/sale', { email: 'nessuno@example.org' });
    const c = await api('POST', '/v1/accesso/sale', { email: 'altri@example.org' });
    expect(a.dati.sale).toBe(b.dati.sale);
    expect(a.dati.sale).not.toBe(c.dati.sale);
    expect(atob(a.dati.sale)).toHaveLength(16);
  });

  it('accetta solo la chiave di accesso giusta; riconosce i dispositivi', async () => {
    const u = await registra();
    expect(
      await api('POST', '/v1/accesso', {
        email: u.email,
        chiaveAccesso: b64(32),
        dispositivo: u.dispositivo,
      }),
    ).toMatchObject({
      stato: 401,
      dati: { errore: 'credenziali_errate' },
    });
    const stesso = await api('POST', '/v1/accesso', {
      email: u.email,
      chiaveAccesso: u.chiaveAccesso,
      dispositivo: u.dispositivo,
    });
    expect(stesso.stato).toBe(200);
    expect(stesso.dati.dispositivo).toBe(u.dispositivo);

    const altro = await altroDispositivo(u);
    expect(altro.dispositivo).not.toBe(u.dispositivo);
    const elenco = await api('GET', '/v1/dispositivi', undefined, u.token);
    expect(elenco.dati.dispositivi).toHaveLength(2);

    // dispositivo rimosso: le sue sessioni non valgono più e va registrato di nuovo
    expect((await api('DELETE', `/v1/dispositivi/${altro.dispositivo}`, undefined, u.token)).stato).toBe(200);
    expect((await api('GET', '/v1/account', undefined, altro.token)).stato).toBe(401);
    expect(
      await api('POST', '/v1/accesso', {
        email: u.email,
        chiaveAccesso: u.chiaveAccesso,
        dispositivo: altro.dispositivo,
      }),
    ).toMatchObject({ stato: 404, dati: { errore: 'dispositivo_sconosciuto' } });
  });

  it('il limite di dispositivi regge anche con accessi in parallelo', async () => {
    const u = await registra();
    const r = await Promise.all(
      Array.from({ length: 14 }, () =>
        api('POST', '/v1/accesso', {
          email: u.email,
          chiaveAccesso: u.chiaveAccesso,
          etichettaDispositivo: b64(40),
        }),
      ),
    );
    expect(r.filter((x) => x.stato === 200)).toHaveLength(9);
    expect(r.filter((x) => x.stato === 409).every((x) => x.dati.errore === 'troppi_dispositivi')).toBe(true);
    expect((await api('GET', '/v1/dispositivi', undefined, u.token)).dati.dispositivi).toHaveLength(10);
  });

  it('richiede la sessione e la chiude all’uscita', async () => {
    const u = await registra();
    expect((await api('GET', '/v1/account')).stato).toBe(401);
    expect((await api('GET', '/v1/account', undefined, 'x'.repeat(43))).stato).toBe(401);
    expect((await api('GET', '/v1/account', undefined, u.token)).dati).toMatchObject({
      email: u.email,
      id: u.account,
    });
    expect((await api('POST', '/v1/uscita', undefined, u.token)).stato).toBe(200);
    expect((await api('GET', '/v1/account', undefined, u.token)).stato).toBe(401);
  });

  it('limita i tentativi di accesso dallo stesso indirizzo IP', async () => {
    const stati: number[] = [];
    for (let i = 0; i < 12; i++)
      stati.push(
        (
          await api(
            'POST',
            '/v1/accesso',
            { email: 'x@example.org', chiaveAccesso: b64(32) },
            undefined,
            '192.0.2.1',
          )
        ).stato,
      );
    expect(stati.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(stati.at(-1)).toBe(429);
  });

  it('conserva solo l’impronta della chiave di accesso e del token', async () => {
    const u = await registra();
    const riga = await env.DB.prepare('SELECT * FROM account WHERE id = ?')
      .bind(u.account)
      .first<Record<string, string>>();
    expect(JSON.stringify(riga)).not.toContain(u.chiaveAccesso);
    const sessioni = await env.DB.prepare('SELECT impronta FROM sessioni WHERE account_id = ?')
      .bind(u.account)
      .all();
    expect(JSON.stringify(sessioni.results)).not.toContain(u.token);
  });
});

describe('enti e versioni', () => {
  it('un account vede solo i propri enti', async () => {
    const u = await registra();
    const v = await registra();
    const ente = await nuovoEnte(u);
    expect((await api('GET', '/v1/enti', undefined, u.token)).dati.enti).toHaveLength(1);
    expect((await api('GET', '/v1/enti', undefined, v.token)).dati.enti).toHaveLength(0);
    for (const [m, p] of [
      ['GET', `/v1/enti/${ente}`],
      ['POST', `/v1/enti/${ente}/acquisisci`],
      ['GET', `/v1/enti/${ente}/versioni`],
    ])
      expect(await api(m, p, m === 'POST' ? {} : undefined, v.token)).toMatchObject({
        stato: 404,
        dati: { errore: 'ente_non_trovato' },
      });
  });

  it('limita il numero di enti per account', async () => {
    const u = await registra();
    for (let i = 0; i < 3; i++) await nuovoEnte(u);
    const r = await api(
      'POST',
      '/v1/enti',
      { nome: b64(48), chiavePrincipale: b64(72), chiaveRecupero: b64(72), provaRecupero: b64(32) },
      u.token,
    );
    expect(r).toMatchObject({ stato: 409, dati: { errore: 'troppi_enti' } });
  });

  it('il limite di enti regge anche con attivazioni in parallelo', async () => {
    const u = await registra();
    const corpo = () => ({
      nome: b64(48),
      chiavePrincipale: b64(72),
      chiaveRecupero: b64(72),
      provaRecupero: b64(32),
    });
    const r = await Promise.all(Array.from({ length: 8 }, () => api('POST', '/v1/enti', corpo(), u.token)));
    expect(r.filter((x) => x.stato === 201)).toHaveLength(3);
    expect(r.filter((x) => x.stato === 409).every((x) => x.dati.errore === 'troppi_enti')).toBe(true);
    expect((await api('GET', '/v1/enti', undefined, u.token)).dati.enti).toHaveLength(3);
  });

  it('ciclo completo: presa in carico, caricamento, conferma, elenco e scaricamento', async () => {
    const u = await registra();
    const ente = await nuovoEnte(u);
    const a = await api('POST', `/v1/enti/${ente}/acquisisci`, {}, u.token);
    expect(a.stato).toBe(200);
    expect(a.dati.stato).toMatchObject({
      epoca: 1,
      titolare: u.dispositivo,
      corrente: 0,
      usato: 0,
      quota: 1000,
    });
    expect(a.dati.versione).toBeNull();

    const dati = pacchetto(100, 42);
    const c = await caricaVersione(u, ente, 1, 0, dati);
    expect(c.stato).toBe(200);
    expect(c.dati.versione).toMatchObject({ versione: 1, dimensione: 100, dispositivo: u.dispositivo });

    const elenco = await api('GET', `/v1/enti/${ente}/versioni`, undefined, u.token);
    expect(elenco.dati.corrente).toBe(1);
    expect(elenco.dati.versioni.map((v: { versione: number }) => v.versione)).toEqual([1]);

    const s = await api('GET', `/v1/enti/${ente}/versioni/1`, undefined, u.token);
    expect(s.stato).toBe(200);
    const g = await trasferisci(s.dati.trasferimento);
    expect(g.status).toBe(200);
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(dati);

    const stato = await api('GET', `/v1/enti/${ente}`, undefined, u.token);
    expect(stato.dati.stato).toMatchObject({ corrente: 1, usato: 100, titolare: u.dispositivo });
    expect(stato.dati.stato.etichettaTitolare).toEqual(expect.any(String));

    expect((await api('POST', `/v1/enti/${ente}/rilascia`, { epoca: 1 }, u.token)).dati).toEqual({
      rilasciata: true,
    });
    expect((await api('GET', `/v1/enti/${ente}/versioni/2`, undefined, u.token)).stato).toBe(404);
  });

  it('conserva le ultime versioni ed elimina da R2 le più vecchie', async () => {
    const u = await registra();
    const ente = await nuovoEnte(u);
    await api('POST', `/v1/enti/${ente}/acquisisci`, {}, u.token);
    for (let v = 0; v < 4; v++)
      expect((await caricaVersione(u, ente, 1, v, pacchetto(10 + v))).stato).toBe(200);
    const elenco = await api('GET', `/v1/enti/${ente}/versioni`, undefined, u.token);
    expect(elenco.dati.versioni.map((v: { versione: number }) => v.versione)).toEqual([4, 3, 2]);
    const oggetti = await env.ARCHIVIO.list({ prefix: `enti/${ente}/` });
    expect(oggetti.objects.map((o) => o.key.split('/').pop()!.split('-')[0]).sort()).toEqual(['2', '3', '4']);
  });

  it('elimina l’ente con tutti i pacchetti, solo con la chiave di accesso', async () => {
    const u = await registra();
    const ente = await nuovoEnte(u);
    await api('POST', `/v1/enti/${ente}/acquisisci`, {}, u.token);
    await caricaVersione(u, ente, 1, 0, pacchetto(10));
    expect((await api('DELETE', `/v1/enti/${ente}`, { chiaveAccesso: b64(32) }, u.token)).stato).toBe(403);
    const r = await api('DELETE', `/v1/enti/${ente}`, { chiaveAccesso: u.chiaveAccesso }, u.token);
    expect(r.dati).toEqual({ ok: true, oggetti: 1 });
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(0);
    expect((await api('GET', `/v1/enti/${ente}`, undefined, u.token)).stato).toBe(404);
  });

  it('elimina l’account con enti, pacchetti e dispositivi', async () => {
    const u = await registra();
    const ente = await nuovoEnte(u);
    await api('POST', `/v1/enti/${ente}/acquisisci`, {}, u.token);
    await caricaVersione(u, ente, 1, 0, pacchetto(10));
    const r = await api('DELETE', '/v1/account', { chiaveAccesso: u.chiaveAccesso }, u.token);
    expect(r.dati).toEqual({ ok: true, enti: 1 });
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(0);
    for (const t of ['account', 'enti', 'dispositivi', 'sessioni']) {
      const campo = t === 'account' ? 'id' : 'account_id';
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${campo} = ?`)
        .bind(u.account)
        .first<{ n: number }>();
      expect(n!.n).toBe(0);
    }
  });

  it('rifiuta i corpi JSON troppo grandi anche senza Content-Length, senza leggerli tutti', async () => {
    let inviati = 0;
    const corpo = new ReadableStream<Uint8Array>({
      pull(c) {
        // flusso potenzialmente infinito: si ferma solo se il server smette di leggere
        if (inviati >= 10 * 1024 * 1024) return c.close();
        inviati += 16 * 1024;
        c.enqueue(new Uint8Array(16 * 1024).fill(32));
      },
    });
    const r = await exports.default.fetch(
      new Request('https://api.terzogestionale.app/v1/accesso', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.7' },
        body: corpo,
        duplex: 'half',
      } as RequestInit),
    );
    expect(r.status).toBe(413);
    expect(((await r.json()) as { errore: string }).errore).toBe('richiesta_troppo_grande');
    expect(inviati).toBeLessThan(1024 * 1024);
  });

  it('risponde con errori JSON per indirizzi e metodi sconosciuti', async () => {
    expect(await api('GET', '/v1/inesistente')).toMatchObject({
      stato: 404,
      dati: { errore: 'non_trovato' },
    });
    expect(await api('PATCH', '/v1/enti')).toMatchObject({
      stato: 405,
      dati: { errore: 'metodo_non_consentito' },
    });
    expect((await api('GET', '/v1/stato')).dati).toMatchObject({
      protocollo: 1,
      quota: 1000,
      maxVersioni: 3,
    });
  });
});

describe('modulo principale', () => {
  it('esporta solo il gestore e il Durable Object (workerd rifiuta altri export)', async () => {
    expect(Object.keys(await import('../src/index')).sort()).toEqual(['EnteUe', 'default']);
  });
});
