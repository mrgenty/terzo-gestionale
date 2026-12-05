// SPDX-License-Identifier: EUPL-1.2
/** Logica di apertura e sincronizzazione del cloud, con i comandi nativi simulati. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@/data/db';
import type { VoceEnte } from '@/platform';

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  piattaforma: {
    tipo: 'desktop',
    wasmUrl: '',
    nuovoEnte: vi.fn(),
    sostituisciDb: vi.fn(),
    apriDb: vi.fn(),
    esportaBytes: vi.fn(),
  },
  verificaBackup: vi.fn(),
  eseguiBackup: vi.fn(),
  leggiEnte: vi.fn(),
  ascoltatori: new Set<(tabelle: string[]) => void>(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: h.invoke }));
vi.mock('@/platform', () => ({ inTauri: () => true, piattaforma: h.piattaforma }));
vi.mock('@/data/verificaBackup', () => ({ verificaBackup: h.verificaBackup }));
vi.mock('./backup', () => ({ eseguiBackup: h.eseguiBackup }));
vi.mock('@/data/repo/ente', () => ({ leggiEnte: h.leggiEnte }));
vi.mock('@/data/repo/comune', () => ({
  MODIFICA_SOLO_LOCALE: 'solo-locale',
  iscriviModifiche: (fn: (tabelle: string[]) => void) => {
    h.ascoltatori.add(fn);
    return () => h.ascoltatori.delete(fn);
  },
}));

import { aperturaCloud, Sincronizzazione, sincronizzazioneAttiva } from './cloud';

const voce: VoceEnte = {
  id: 'loc1',
  denominazione: 'APS Prova',
  file: 'x',
  ultimoAccesso: null,
  protetto: false,
};

function finto(nome = 'db'): Db & { chiuso: boolean } {
  const d = {
    nome,
    chiuso: false,
    select: vi.fn(async () => {
      if (d.chiuso) throw new Error('chiuso');
      return [];
    }),
    esporta: vi.fn(async () => null),
    close: vi.fn(async () => {
      d.chiuso = true;
    }),
  };
  return d as unknown as Db & { chiuso: boolean };
}

/** Server simulato: risposte per comando (e per percorso nel caso di cloud_richiesta). */
function server(risposte: {
  enti?: Record<string, { ente: string; versione: number; modificato: boolean }>;
  collegato?: boolean;
  acquisisci?: () => unknown;
  forza?: () => unknown;
}) {
  const chiamate: { comando: string; argomenti: Record<string, unknown> }[] = [];
  h.invoke.mockImplementation(async (comando: string, argomenti: Record<string, unknown> = {}) => {
    chiamate.push({ comando, argomenti });
    switch (comando) {
      case 'cloud_stato':
        return {
          collegato: risposte.collegato ?? true,
          server: 'https://api.example.org',
          email: 'a@b.it',
          dispositivo: 'dis_1',
          scade: '',
          passwordInMemoria: false,
          enti: risposte.enti ?? {},
        };
      case 'cloud_richiesta': {
        const p = argomenti.percorso as string;
        if (p.endsWith('/acquisisci')) return risposte.acquisisci!();
        if (p.endsWith('/forza')) return risposte.forza!();
        return {};
      }
      case 'cloud_etichetta':
        return 'PC ufficio';
      case 'cloud_scarica':
        return 'C:/tmp/scaricato.sqlite';
      case 'cloud_leggi_scaricato':
        return new Uint8Array([1, 2, 3]).buffer;
      case 'cloud_percorso_copia':
        return 'C:/tmp/copia.sqlite';
      case 'cloud_carica':
        return { versione: { versione: (argomenti.versioneBase as number) + 1 }, eliminate: [] };
      default:
        return null;
    }
  });
  return chiamate;
}

const presa =
  (corrente: number, epoca = 3) =>
  () => ({
    stato: { epoca, titolare: 'dis_1', dal: null, scade: null, corrente, usato: 0, quota: 1 },
  });
const errore =
  (codice: string, stato: number, dettagli: Record<string, unknown> = {}) =>
  () => {
    throw { codice, messaggio: `errore ${codice}`, stato, dettagli };
  };
const chiedi = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  h.ascoltatori.clear();
  h.verificaBackup.mockResolvedValue({ valido: true, errori: [] });
  h.leggiEnte.mockResolvedValue({ denominazione: 'APS Prova' });
  h.piattaforma.apriDb.mockImplementation(async () => finto('riaperto'));
  h.piattaforma.nuovoEnte.mockImplementation(async (d: string) => ({
    ...voce,
    id: 'copia',
    denominazione: d,
  }));
  h.piattaforma.esportaBytes.mockResolvedValue(new Uint8Array([9]));
});

describe('apertura di un ente con il cloud', () => {
  it('ente non collegato: nessuna presa in carico', async () => {
    const chiamate = server({});
    const db = finto();
    const r = await aperturaCloud(voce, db, chiedi);
    expect(r).toMatchObject({ db, sincronizzazione: null, sostituito: false });
    expect(chiamate.map((c) => c.comando)).toEqual(['cloud_stato']);
  });

  it('versione del cloud uguale a quella vista: si lavora sulla copia locale', async () => {
    server({ enti: { loc1: { ente: 'ente_a', versione: 4, modificato: true } }, acquisisci: presa(4) });
    const db = finto();
    const r = await aperturaCloud(voce, db, chiedi);
    expect(r.db).toBe(db);
    expect(r.sostituito).toBe(false);
    expect(r.sincronizzazione?.istantanea).toMatchObject({ versione: 4, modificato: true });
  });

  it('versione più recente nel cloud: verificata, backup, poi sostituisce la copia locale', async () => {
    const chiamate = server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: presa(6),
    });
    const db = finto();
    const r = await aperturaCloud(voce, db, chiedi);
    expect(h.verificaBackup).toHaveBeenCalled();
    expect(h.eseguiBackup).toHaveBeenCalledWith(db, voce, 'APS Prova', 'prima-ripristino');
    expect(db.chiuso).toBe(true);
    expect(h.piattaforma.sostituisciDb).toHaveBeenCalledWith(voce, new Uint8Array([1, 2, 3]));
    expect(h.piattaforma.nuovoEnte).not.toHaveBeenCalled();
    expect(r.sostituito).toBe(true);
    expect(r.db).not.toBe(db);
    expect(chiamate.find((c) => c.comando === 'cloud_segna')?.argomenti).toMatchObject({
      versione: 6,
      modificato: false,
    });
    expect(r.sincronizzazione?.istantanea).toMatchObject({ versione: 6, modificato: false });
  });

  it('conflitto: modifiche locali mai caricate e cloud più recente → copia locale separata', async () => {
    server({ enti: { loc1: { ente: 'ente_a', versione: 4, modificato: true } }, acquisisci: presa(5) });
    const r = await aperturaCloud(voce, finto(), chiedi);
    expect(h.piattaforma.nuovoEnte).toHaveBeenCalledWith(
      expect.stringMatching(/^APS Prova \(copia locale del /),
    );
    expect(h.piattaforma.sostituisciDb).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ id: 'copia' }),
      new Uint8Array([9]),
    );
    expect(h.piattaforma.sostituisciDb).toHaveBeenNthCalledWith(2, voce, new Uint8Array([1, 2, 3]));
    expect(r.copiaSeparata?.id).toBe('copia');
    expect(r.avviso).toMatch(/copia locale/);
  });

  it('versione del cloud che non supera la verifica: la copia locale resta intatta', async () => {
    const chiamate = server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: presa(5),
    });
    h.verificaBackup.mockResolvedValue({ valido: false, errori: ['Integrità non superata.'] });
    const db = finto();
    const r = await aperturaCloud(voce, db, chiedi);
    expect(r).toMatchObject({ db, sincronizzazione: null, sostituito: false });
    expect(db.chiuso).toBe(false);
    expect(h.piattaforma.sostituisciDb).not.toHaveBeenCalled();
    expect(r.avviso).toMatch(/non supera i controlli/);
    expect(chiamate.some((c) => (c.argomenti.percorso as string)?.endsWith('/rilascia'))).toBe(true);
  });

  it('il cloud ha una versione più vecchia di quella vista: non la usa', async () => {
    server({ enti: { loc1: { ente: 'ente_a', versione: 7, modificato: false } }, acquisisci: presa(5) });
    const r = await aperturaCloud(voce, finto(), chiedi);
    expect(r.sincronizzazione).toBeNull();
    expect(r.avviso).toMatch(/più vecchia/);
    expect(h.piattaforma.sostituisciDb).not.toHaveBeenCalled();
  });

  it('in uso altrove: si può aprire solo in locale', async () => {
    server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: errore('in_uso', 409, { etichettaTitolare: 'xx', dal: '2026-12-05T10:00:00Z' }),
    });
    chiedi.mockResolvedValueOnce('locale');
    const r = await aperturaCloud(voce, finto(), chiedi);
    expect(chiedi).toHaveBeenCalledWith({
      dispositivo: 'PC ufficio',
      dal: '2026-12-05T10:00:00Z',
      scade: null,
    });
    expect(r.sincronizzazione).toBeNull();
    expect(r.avviso).toMatch(/solo su questo PC/);
  });

  it('in uso altrove: presa in carico forzata', async () => {
    server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: errore('in_uso', 409),
      forza: presa(4, 9),
    });
    chiedi.mockResolvedValueOnce('forza');
    const r = await aperturaCloud(voce, finto(), chiedi);
    expect(r.sincronizzazione).not.toBeNull();
  });

  it('rete assente o accesso scaduto: si apre in locale con un avviso', async () => {
    server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: errore('rete', 0),
    });
    expect((await aperturaCloud(voce, finto(), chiedi)).avviso).toMatch(/più avanti/);
    server({ enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } }, collegato: false });
    expect((await aperturaCloud(voce, finto(), chiedi)).avviso).toMatch(/accesso è scaduto/);
  });
});

describe('sincronizzazione durante il lavoro', () => {
  it('carica le modifiche e tiene conto di quelle arrivate durante il caricamento', async () => {
    const chiamate = server({});
    const db = finto();
    const s = new Sincronizzazione(voce, db, 'ente_a', 3, 4, false);
    s.avvia();
    expect(sincronizzazioneAttiva()).toBe(s);
    // il registro del backup da solo non conta come modifica
    for (const a of h.ascoltatori) a(['solo-locale']);
    expect(s.istantanea.modificato).toBe(false);
    for (const a of h.ascoltatori) a(['soci']);
    expect(s.istantanea.modificato).toBe(true);
    expect(chiamate.find((c) => c.comando === 'cloud_segna')?.argomenti).toMatchObject({ modificato: true });

    // una modifica durante il caricamento: resta da caricare
    (db.esporta as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      for (const a of h.ascoltatori) a(['movimenti']);
      return null;
    });
    await s.caricaOra();
    expect(s.istantanea).toMatchObject({ versione: 5, modificato: true, fase: 'attiva' });
    expect(chiamate.find((c) => c.comando === 'cloud_carica')?.argomenti).toMatchObject({
      epoca: 3,
      versioneBase: 4,
    });
    await s.caricaOra();
    expect(s.istantanea).toMatchObject({ versione: 6, modificato: false });

    await s.chiudi();
    expect(sincronizzazioneAttiva()).toBeNull();
    expect(chiamate.at(-1)?.argomenti.percorso).toBe('/v1/enti/ente_a/rilascia');
  });

  it('presa persa: smette di caricare e non rilascia', async () => {
    const chiamate = server({});
    h.invoke.mockImplementation(async (comando: string, argomenti: Record<string, unknown> = {}) => {
      chiamate.push({ comando, argomenti });
      if (comando === 'cloud_carica') throw { codice: 'presa_persa', messaggio: 'persa', stato: 409 };
      return comando === 'cloud_percorso_copia' ? 'C:/tmp/c' : null;
    });
    const s = new Sincronizzazione(voce, finto(), 'ente_a', 3, 4, true);
    s.avvia();
    await s.caricaOra().catch(() => undefined);
    expect(s.istantanea.fase).toBe('persa');
    expect(sincronizzazioneAttiva()).toBeNull();
    const n = chiamate.length;
    await s.chiudi();
    expect(chiamate.slice(n).some((c) => (c.argomenti.percorso as string)?.endsWith('/rilascia'))).toBe(
      false,
    );
  });
});

describe('modifiche senza sincronizzazione', () => {
  it('aperto «solo su questo PC»: la prima modifica vera segna l’ente come modificato', async () => {
    const chiamate = server({
      enti: { loc1: { ente: 'ente_a', versione: 4, modificato: false } },
      acquisisci: errore('in_uso', 409, { etichettaTitolare: 'x' }),
    });
    chiedi.mockResolvedValueOnce('locale');
    const r = await aperturaCloud(voce, finto(), chiedi);
    expect(r.sincronizzazione).toBeNull();
    const segna = () => chiamate.filter((c) => c.comando === 'cloud_segna');
    for (const a of h.ascoltatori) a(['solo-locale']);
    expect(segna()).toHaveLength(0);
    for (const a of h.ascoltatori) a(['movimenti']);
    expect(segna()[0]?.argomenti).toMatchObject({ idLocale: 'loc1', modificato: true });
    // basta una volta
    for (const a of h.ascoltatori) a(['movimenti']);
    expect(segna()).toHaveLength(1);
  });

  it('chiusura durante un caricamento: le modifiche arrivate nel frattempo vengono caricate prima del rilascio', async () => {
    const chiamate = server({});
    const db = finto();
    const s = new Sincronizzazione(voce, db, 'ente_a', 3, 4, false);
    s.avvia();
    for (const a of h.ascoltatori) a(['soci']);
    (db.esporta as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
      for (const a of h.ascoltatori) a(['soci']);
      return null;
    });
    const inCorso = s.caricaOra();
    await s.chiudi();
    await inCorso;
    const caricamenti = chiamate.filter((c) => c.comando === 'cloud_carica');
    expect(caricamenti).toHaveLength(2);
    expect(chiamate.at(-1)?.argomenti.percorso).toBe('/v1/enti/ente_a/rilascia');
  });
});
