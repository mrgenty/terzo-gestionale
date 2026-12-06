// SPDX-License-Identifier: EUPL-1.2
/** Presa in carico, conflitti, quota e trasferimenti. */
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { oggettoEnte } from '../src/env';
import { describe, expect, it } from 'vitest';
import {
  altroDispositivo,
  api,
  caricaVersione,
  nuovoEnte,
  pacchetto,
  registra,
  trasferisci,
  type Utente,
} from './aiuti';

async function dueDispositivi() {
  const a = await registra();
  const b = await altroDispositivo(a);
  const ente = await nuovoEnte(a);
  return { a, b, ente };
}

const acquisisci = (u: Utente, ente: string) => api('POST', `/v1/enti/${ente}/acquisisci`, {}, u.token);

/** Porta nel passato la scadenza della presa in carico (15 minuti senza segnali). */
async function faiScadere(ente: string) {
  await runInDurableObject(oggettoEnte(env, ente), (_o, stato) => {
    stato.storage.sql.exec('UPDATE stato SET scade = ? WHERE id = 1', Date.now() - 1);
  });
}

describe('presa in carico', () => {
  it('un solo dispositivo alla volta; gli altri vedono chi la tiene', async () => {
    const { a, b, ente } = await dueDispositivi();
    expect((await acquisisci(a, ente)).dati.stato.epoca).toBe(1);
    const r = await acquisisci(b, ente);
    expect(r.stato).toBe(409);
    expect(r.dati).toMatchObject({ errore: 'in_uso', titolare: a.dispositivo });
    expect(r.dati.etichettaTitolare).toEqual(expect.any(String));
    expect(r.dati.scade).toEqual(expect.any(String));
    // lo stesso dispositivo può riacquisire senza cambiare epoca
    expect((await acquisisci(a, ente)).dati.stato.epoca).toBe(1);
  });

  it('acquisizioni contemporanee: una sola riesce', async () => {
    const { a, b, ente } = await dueDispositivi();
    const r = await Promise.all([
      acquisisci(a, ente),
      acquisisci(b, ente),
      acquisisci(a, ente),
      acquisisci(b, ente),
    ]);
    const titolari = new Set(r.filter((x) => x.stato === 200).map((x) => x.dati.stato.titolare));
    expect(titolari.size).toBe(1);
    expect(r.filter((x) => x.stato === 409).length).toBe(2);
  });

  it('il segnale prolunga la presa; dopo il rilascio un altro la prende con una nuova epoca', async () => {
    const { a, b, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    expect((await api('POST', `/v1/enti/${ente}/segnale`, { epoca: 1 }, a.token)).dati.scade).toEqual(
      expect.any(String),
    );
    expect((await api('POST', `/v1/enti/${ente}/rilascia`, { epoca: 1 }, a.token)).dati.rilasciata).toBe(
      true,
    );
    const r = await acquisisci(b, ente);
    expect(r.dati.stato).toMatchObject({ epoca: 2, titolare: b.dispositivo });
    // il vecchio titolare non può più segnalare
    expect(await api('POST', `/v1/enti/${ente}/segnale`, { epoca: 1 }, a.token)).toMatchObject({
      stato: 409,
      dati: { errore: 'presa_persa', titolare: b.dispositivo, epoca: 2 },
    });
  });

  it('scaduta dopo 15 minuti senza segnali: un altro la prende senza forzare', async () => {
    const { a, b, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    await faiScadere(ente);
    // finché nessuno la prende, il titolare può continuare
    expect((await api('POST', `/v1/enti/${ente}/segnale`, { epoca: 1 }, a.token)).stato).toBe(200);
    await faiScadere(ente);
    const r = await acquisisci(b, ente);
    expect(r.dati.stato).toMatchObject({ epoca: 2, titolare: b.dispositivo });
    expect((await api('POST', `/v1/enti/${ente}/segnale`, { epoca: 1 }, a.token)).dati.errore).toBe(
      'presa_persa',
    );
  });

  it('presa forzata: nuova epoca, il dispositivo precedente non può più caricare', async () => {
    const { a, b, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    expect((await caricaVersione(a, ente, 1, 0, pacchetto(10))).stato).toBe(200);
    // A prepara un caricamento, poi B forza la presa
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 1, dimensione: 10 },
      a.token,
    );
    expect(p.stato).toBe(200);
    const f = await api('POST', `/v1/enti/${ente}/forza`, {}, b.token);
    expect(f.stato).toBe(200);
    expect(f.dati.stato).toMatchObject({ epoca: 2, titolare: b.dispositivo, corrente: 1 });
    expect(f.dati.precedente).toBe(a.dispositivo);
    expect(f.dati.etichettaPrecedente).toEqual(expect.any(String));
    expect(f.dati.versione).toMatchObject({ versione: 1 });

    // A non può né confermare il caricamento già preparato né prepararne altri
    await trasferisci(p.dati.trasferimento, pacchetto(10, 1));
    const c = await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 1, caricamento: p.dati.caricamento },
      a.token,
    );
    expect(c).toMatchObject({ stato: 409, dati: { errore: 'presa_persa' } });
    expect(
      (await api('POST', `/v1/enti/${ente}/prepara`, { epoca: 1, versioneBase: 1, dimensione: 10 }, a.token))
        .dati.errore,
    ).toBe('presa_persa');
    // A non può neppure riprendere la presa senza forzare
    expect((await acquisisci(a, ente)).dati.errore).toBe('in_uso');
    // B carica regolarmente
    expect((await caricaVersione(b, ente, 2, 1, pacchetto(20))).dati.versione.versione).toBe(2);
  });

  it('il rilascio con un’epoca superata non toglie la presa al nuovo titolare', async () => {
    const { a, b, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    await api('POST', `/v1/enti/${ente}/forza`, {}, b.token);
    expect((await api('POST', `/v1/enti/${ente}/rilascia`, { epoca: 1 }, a.token)).dati.rilasciata).toBe(
      false,
    );
    expect((await api('GET', `/v1/enti/${ente}`, undefined, a.token)).dati.stato.titolare).toBe(
      b.dispositivo,
    );
  });

  it('l’altro dispositivo può scaricare in sola lettura mentre la presa è occupata', async () => {
    const { a, b, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    await caricaVersione(a, ente, 1, 0, pacchetto(10, 3));
    const s = await api('GET', `/v1/enti/${ente}/versioni/1`, undefined, b.token);
    const g = await trasferisci(s.dati.trasferimento);
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(pacchetto(10, 3));
  });
});

describe('versioni: scrittura condizionale', () => {
  it('rifiuta una versione base vecchia', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    await caricaVersione(a, ente, 1, 0, pacchetto(10));
    await caricaVersione(a, ente, 1, 1, pacchetto(10));
    const r = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 1, dimensione: 10 },
      a.token,
    );
    expect(r).toMatchObject({ stato: 409, dati: { errore: 'versione_superata', corrente: 2 } });
    const c = await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 1, caricamento: crypto.randomUUID() },
      a.token,
    );
    expect(c.stato).toBe(409);
  });

  it('due caricamenti preparati dalla stessa base: vale solo l’ultimo, il primo è annullato', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p1 = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    const p2 = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    expect((await trasferisci(p1.dati.trasferimento, pacchetto(10))).status).toBe(409);
    expect((await trasferisci(p2.dati.trasferimento, pacchetto(10))).status).toBe(200);
    expect(
      (
        await api(
          'POST',
          `/v1/enti/${ente}/conferma`,
          { epoca: 1, versioneBase: 0, caricamento: p1.dati.caricamento },
          a.token,
        )
      ).dati.errore,
    ).toBe('caricamento_sconosciuto');
    expect(
      (
        await api(
          'POST',
          `/v1/enti/${ente}/conferma`,
          { epoca: 1, versioneBase: 0, caricamento: p2.dati.caricamento },
          a.token,
        )
      ).stato,
    ).toBe(200);
  });

  it('conferma senza pacchetto caricato', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    const c = await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 0, caricamento: p.dati.caricamento },
      a.token,
    );
    expect(c).toMatchObject({ stato: 409, dati: { errore: 'oggetto_mancante' } });
  });

  it('dopo la conferma l’indirizzo di caricamento non sovrascrive più il pacchetto', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    await trasferisci(p.dati.trasferimento, pacchetto(10, 1));
    await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 0, caricamento: p.dati.caricamento },
      a.token,
    );
    expect((await trasferisci(p.dati.trasferimento, pacchetto(10, 2))).status).toBe(409);
    const s = await api('GET', `/v1/enti/${ente}/versioni/1`, undefined, a.token);
    expect(new Uint8Array(await (await trasferisci(s.dati.trasferimento)).arrayBuffer())).toEqual(
      pacchetto(10, 1),
    );
  });

  it('un secondo caricamento con lo stesso indirizzo non sostituisce il pacchetto, neppure in contemporanea', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    // due PUT in volo insieme: ne vince esattamente una
    const [x, y] = await Promise.all([
      trasferisci(p.dati.trasferimento, pacchetto(10, 1)),
      trasferisci(p.dati.trasferimento, pacchetto(10, 2)),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const vincitore = x.status === 200 ? 1 : 2;
    // il caricamento è ancora atteso, ma il pacchetto scritto non cambia più
    const r = await trasferisci(p.dati.trasferimento, pacchetto(10, 9));
    expect(r.status).toBe(409);
    expect(((await r.json()) as { errore: string }).errore).toBe('gia_caricato');
    await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 0, caricamento: p.dati.caricamento },
      a.token,
    );
    const s = await api('GET', `/v1/enti/${ente}/versioni/1`, undefined, a.token);
    expect(new Uint8Array(await (await trasferisci(s.dati.trasferimento)).arrayBuffer())).toEqual(
      pacchetto(10, vincitore),
    );
  });

  it('i caricamenti scaduti vengono eliminati da R2', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    await trasferisci(p.dati.trasferimento, pacchetto(10));
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(1);
    const o = oggettoEnte(env, ente);
    await runInDurableObject(o, (_x, stato) => {
      stato.storage.sql.exec('UPDATE caricamenti SET scade = ?', Date.now() - 1);
    });
    expect(await runDurableObjectAlarm(o)).toBe(true);
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(0);
    const c = await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 0, caricamento: p.dati.caricamento },
      a.token,
    );
    expect(c.dati.errore).toBe('caricamento_sconosciuto');
  });
});

describe('pulizia di R2', () => {
  const righeDaEliminare = (ente: string) =>
    runInDurableObject(oggettoEnte(env, ente), (_o, stato) =>
      stato.storage.sql
        .exec<{ chiave: string; fino: number }>('SELECT chiave, fino FROM da_eliminare')
        .toArray(),
    );

  it('un caricamento annullato ricreato da un indirizzo ancora valido viene eliminato alla pulizia finale', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const pa = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    const chiaveA = new URL(pa.dati.trasferimento.url).searchParams.get('chiave')!;
    // B annulla A ed è confermato prima che l'indirizzo di A scada
    expect((await caricaVersione(a, ente, 1, 0, pacchetto(10))).stato).toBe(200);
    // il promemoria di A resta finché il suo indirizzo potrebbe ancora scrivere
    expect((await righeDaEliminare(ente)).map((r) => r.chiave)).toEqual([chiaveA]);
    // PUT tardivo con l'indirizzo firmato di A (come farebbe un URL S3 diretto)
    await env.ARCHIVIO.put(chiaveA, pacchetto(10));
    const o = oggettoEnte(env, ente);
    await runInDurableObject(o, (_x, stato) => {
      stato.storage.sql.exec('UPDATE da_eliminare SET fino = ?', Date.now() - 1);
    });
    expect(await runDurableObjectAlarm(o)).toBe(true);
    expect(await env.ARCHIVIO.head(chiaveA)).toBeNull();
    expect(await righeDaEliminare(ente)).toEqual([]);
    // la versione confermata resta
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(1);
  });

  it('dopo l’eliminazione dell’ente un caricamento tardivo non lascia pacchetti orfani', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    const chiave = new URL(p.dati.trasferimento.url).searchParams.get('chiave')!;
    expect((await api('DELETE', `/v1/enti/${ente}`, { chiaveAccesso: a.chiaveAccesso }, a.token)).stato).toBe(
      200,
    );
    await env.ARCHIVIO.put(chiave, pacchetto(10));
    const o = oggettoEnte(env, ente);
    // l'ente non esiste più per l'API
    expect((await o.stato()).ok).toBe(false);
    await runInDurableObject(o, (_x, stato) => {
      stato.storage.sql.exec('UPDATE eliminazione SET fino = ?', Date.now() - 1);
    });
    expect(await runDurableObjectAlarm(o)).toBe(true);
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(0);
  });

  it('la riconciliazione quotidiana elimina gli oggetti non tracciati e tiene versioni e caricamenti attesi', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    expect((await caricaVersione(a, ente, 1, 0, pacchetto(10))).stato).toBe(200);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 1, dimensione: 10 },
      a.token,
    );
    await trasferisci(p.dati.trasferimento, pacchetto(10));
    const atteso = new URL(p.dati.trasferimento.url).searchParams.get('chiave')!;
    // PUT lento completato dopo la scadenza del suo promemoria: nessuna traccia rimasta
    const orfano = `enti/${ente}/db/1-${crypto.randomUUID()}.bin`;
    await env.ARCHIVIO.put(orfano, pacchetto(10));
    const o = oggettoEnte(env, ente);
    await runInDurableObject(o, (_x, stato) => {
      stato.storage.sql.exec('UPDATE stato SET riconciliata = ?', Date.now() - 25 * 3600_000);
    });
    expect(await runDurableObjectAlarm(o)).toBe(true);
    const chiavi = (await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects.map((x) => x.key);
    expect(chiavi).not.toContain(orfano);
    expect(chiavi).toContain(atteso);
    expect(chiavi).toHaveLength(2); // versione 1 + caricamento atteso
    // la prossima riconciliazione è programmata
    const allarme = await runInDurableObject(o, (_x, stato) => stato.storage.getAlarm());
    expect(allarme).toEqual(expect.any(Number));
  });

  it('dopo l’eliminazione dell’ente il prefisso si svuota ancora per giorni, poi lo stato sparisce', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const o = oggettoEnte(env, ente);
    await o.elimina();
    // prima pulizia: PUT tardivo rimosso, il promemoria resta
    await env.ARCHIVIO.put(`enti/${ente}/db/1-${crypto.randomUUID()}.bin`, pacchetto(10));
    expect(await runDurableObjectAlarm(o)).toBe(true);
    expect((await env.ARCHIVIO.list({ prefix: `enti/${ente}/` })).objects).toHaveLength(0);
    const resta = await runInDurableObject(
      o,
      (_x, stato) => stato.storage.sql.exec('SELECT * FROM eliminazione').toArray().length,
    );
    expect(resta).toBe(1);
  });

  it('un’eliminazione ripetuta conserva il promemoria e l’allarme della pulizia finale', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const o = oggettoEnte(env, ente);
    expect((await o.elimina()).ok).toBe(true);
    // seconda eliminazione (ripetuta o contemporanea): lo stato vivo non c'è più
    expect(await o.elimina()).toMatchObject({ ok: true, oggetti: 0 });
    const resta = await runInDurableObject(o, async (_x, stato) => ({
      promemoria: stato.storage.sql.exec('SELECT ente FROM eliminazione').toArray().length,
      allarme: await stato.storage.getAlarm(),
    }));
    expect(resta.promemoria).toBe(1);
    expect(resta.allarme).toEqual(expect.any(Number));
  });
});

describe('quota e dimensioni', () => {
  // nei test: quota 1000 byte, 3 versioni conservate
  it('rifiuta un pacchetto più grande della quota', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const r = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 1001 },
      a.token,
    );
    expect(r).toMatchObject({ stato: 413, dati: { errore: 'quota_superata', quota: 1000 } });
  });

  it('conta le versioni che restano dopo la rotazione', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    expect((await caricaVersione(a, ente, 1, 0, pacchetto(400))).stato).toBe(200);
    expect((await caricaVersione(a, ente, 1, 1, pacchetto(400))).stato).toBe(200);
    // 400 + 400 + 300 > 1000
    const r = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 2, dimensione: 300 },
      a.token,
    );
    expect(r).toMatchObject({ stato: 413, dati: { errore: 'quota_superata', necessario: 1100 } });
    // 400 + 400 + 200 = 1000: entra; alla versione successiva la prima esce dal conto
    expect((await caricaVersione(a, ente, 1, 2, pacchetto(200))).stato).toBe(200);
    expect((await caricaVersione(a, ente, 1, 3, pacchetto(300))).stato).toBe(200);
    const s = await api('GET', `/v1/enti/${ente}`, undefined, a.token);
    expect(s.dati.stato.usato).toBe(900);
  });

  it('rifiuta pacchetti di dimensione diversa da quella dichiarata', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    expect((await trasferisci(p.dati.trasferimento, pacchetto(11))).status).toBe(400);
    // scritto aggirando il Worker: la conferma lo rifiuta e lo elimina
    const chiave = new URL(p.dati.trasferimento.url).searchParams.get('chiave')!;
    await env.ARCHIVIO.put(chiave, pacchetto(500));
    const c = await api(
      'POST',
      `/v1/enti/${ente}/conferma`,
      { epoca: 1, versioneBase: 0, caricamento: p.dati.caricamento },
      a.token,
    );
    expect(c).toMatchObject({
      stato: 409,
      dati: { errore: 'dimensione_errata', dichiarata: 10, caricata: 500 },
    });
    expect(await env.ARCHIVIO.head(chiave)).toBeNull();
  });
});

describe('indirizzi firmati', () => {
  it('rifiuta firme alterate, chiavi cambiate e indirizzi scaduti', async () => {
    const { a, ente } = await dueDispositivi();
    await acquisisci(a, ente);
    const p = await api(
      'POST',
      `/v1/enti/${ente}/prepara`,
      { epoca: 1, versioneBase: 0, dimensione: 10 },
      a.token,
    );
    const t = p.dati.trasferimento;
    const altera = (campo: string, valore: string) => {
      const u = new URL(t.url);
      u.searchParams.set(campo, valore);
      return { ...t, url: u.toString() };
    };
    const altro = await nuovoEnte(a);
    for (const [campo, valore] of [
      ['firma', 'A'.repeat(43)],
      ['chiave', new URL(t.url).searchParams.get('chiave')!.replace(ente, altro)],
      ['dimensione', '11'],
      ['scade', String(Date.now() - 1000)],
      ['metodo', 'GET'],
    ]) {
      const r = await trasferisci(altera(campo, valore), pacchetto(campo === 'dimensione' ? 11 : 10));
      expect(r.status).toBe(403);
    }
    expect((await trasferisci(t, pacchetto(10))).status).toBe(200);
  });
});
