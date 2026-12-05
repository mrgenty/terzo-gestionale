// SPDX-License-Identifier: EUPL-1.2
import {
  analizzaManifesto,
  cartellaPuntoValida,
  confrontaVersioni,
  nomeCartellaPunto,
  puntiDaEliminare,
  sha256Esadecimale,
  type ManifestoPunto,
} from './puntiRipristino';
// @ts-expect-error script Node senza tipi
import { creaLatestJson } from '../../scripts/latest-json.mjs';
// @ts-expect-error script Node senza tipi
import { problemiConfigAggiornamenti } from '../../scripts/verifica-config-aggiornamenti.mjs';

const manifesto = (): ManifestoPunto => ({
  formato: 1,
  creato: '2026-12-05T10:00:00.000Z',
  motivo: 'aggiornamento',
  versioneApp: '0.2.1',
  versioneNuova: '0.3.0',
  enti: [
    {
      id: 'ente-m1abc2',
      denominazione: 'Associazione Demo APS',
      file: 'associazione-demo-aps_ente-m1abc2_2026-12-05_11-00-00_prima-aggiornamento.tgbak.sqlite',
      sha256: 'a'.repeat(64),
      dimensione: 4096,
      versioneSchema: 4,
    },
  ],
});

describe('punti di ripristino', () => {
  it('nomi delle cartelle ordinabili e riconoscibili', () => {
    const n = nomeCartellaPunto(new Date(2026, 11, 5, 9, 7, 3), '0.2.1');
    expect(n).toBe('2026-12-05_09-07-03_v0.2.1');
    expect(cartellaPuntoValida(n)).toBe(true);
    expect(cartellaPuntoValida('../altro')).toBe(false);
  });

  it('accetta un manifesto corretto', () => {
    expect(analizzaManifesto(JSON.stringify(manifesto()))).toEqual(manifesto());
  });

  it('rifiuta manifesti alterati: percorsi, impronte, versioni, file duplicati', () => {
    const casi: ((m: ManifestoPunto) => void)[] = [
      (m) => (m.enti[0].file = '../../enti/ente.sqlite'),
      (m) => (m.enti[0].file = 'C:\\enti\\x.tgbak.sqlite'),
      (m) => (m.enti[0].sha256 = 'zz'),
      (m) => (m.enti[0].dimensione = 0),
      (m) => (m.enti[0].versioneSchema = 0),
      (m) => m.enti.push({ ...m.enti[0], id: 'altro' }),
      (m) => ((m as { formato: number }).formato = 2),
    ];
    for (const altera of casi) {
      const m = manifesto();
      altera(m);
      expect(analizzaManifesto(JSON.stringify(m))).toBeNull();
    }
    expect(analizzaManifesto('non json')).toBeNull();
  });

  it('rotazione: tiene gli ultimi tre, elimina gli incompleti, non tocca i protetti', () => {
    const c = (nome: string, completo = true) => ({ nome, completo });
    const cartelle = [
      c('2026-01-01_00-00-00_v0.1.0'),
      c('2026-02-01_00-00-00_v0.1.0'),
      c('2026-03-01_00-00-00_v0.2.0'),
      c('2026-04-01_00-00-00_v0.2.0', false),
      c('2026-05-01_00-00-00_v0.2.1'),
      c('cartella-estranea'),
    ];
    expect(puntiDaEliminare(cartelle, ['2026-05-01_00-00-00_v0.2.1']).sort()).toEqual([
      '2026-01-01_00-00-00_v0.1.0',
      '2026-04-01_00-00-00_v0.2.0',
    ]);
    // ripristino del punto più vecchio: resta, e conta nel limite
    expect(
      puntiDaEliminare(cartelle, ['2026-05-01_00-00-00_v0.2.1', '2026-01-01_00-00-00_v0.1.0']).sort(),
    ).toEqual(['2026-02-01_00-00-00_v0.1.0', '2026-04-01_00-00-00_v0.2.0']);
  });

  it('impronta SHA-256 e confronto delle versioni', async () => {
    expect(await sha256Esadecimale(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(confrontaVersioni('0.2.1', '0.10.0')).toBe(-1);
    expect(confrontaVersioni('1.0.0', '1.0.0-beta')).toBe(0);
    expect(confrontaVersioni('0.3.0', '0.2.9')).toBe(1);
  });
});

describe('manifesto per l’updater (latest.json)', () => {
  const sig = (nome: string) => ({ nome: `${nome}.sig`, contenuto: `firma-${nome}\n` });
  const file = [
    'Terzo.Gestionale_0.3.0_x64-setup.exe',
    'Terzo.Gestionale_0.3.0_x64_it-IT.msi',
    'Terzo.Gestionale.app.tar.gz',
    'Terzo.Gestionale_0.3.0_amd64.AppImage',
  ].flatMap((n) => [{ nome: n, contenuto: '' }, sig(n)]);

  it('associa a ogni piattaforma il pacchetto e la sua firma', () => {
    const j = creaLatestJson([...file, { nome: 'Terzo.Gestionale_0.3.0_amd64.deb', contenuto: '' }], {
      tag: 'v0.3.0',
      repo: 'mrgenty/terzo-gestionale',
      note: 'n',
      data: '2026-12-05T00:00:00Z',
    });
    expect(j.version).toBe('0.3.0');
    expect(Object.keys(j.platforms).sort()).toEqual([
      'darwin-aarch64',
      'darwin-x86_64',
      'linux-x86_64',
      'windows-x86_64',
      'windows-x86_64-msi',
      'windows-x86_64-nsis',
    ]);
    expect(j.platforms['windows-x86_64']).toEqual({
      signature: 'firma-Terzo.Gestionale_0.3.0_x64-setup.exe',
      url: 'https://github.com/mrgenty/terzo-gestionale/releases/download/v0.3.0/Terzo.Gestionale_0.3.0_x64-setup.exe',
    });
  });

  it('si ferma se manca la firma di una piattaforma', () => {
    const senzaFirma = file.filter((f) => f.nome !== 'Terzo.Gestionale.app.tar.gz.sig');
    expect(() => creaLatestJson(senzaFirma, { tag: 'v0.3.0', repo: 'a/b', note: '', data: '' })).toThrow(
      /darwin-aarch64/,
    );
  });

  it('controlla la configurazione prima della build di rilascio', () => {
    const chiave = Buffer.from('untrusted comment: minisign public key: ABC\nRWQ...').toString('base64');
    const config = (pubkey: string) => ({
      plugins: { updater: { pubkey, endpoints: ['https://example.org/latest.json'] } },
    });
    expect(problemiConfigAggiornamenti(config(chiave), 'privata')).toEqual([]);
    expect(problemiConfigAggiornamenti(config('DA_IMPOSTARE: ...'), 'privata')).toHaveLength(1);
    expect(problemiConfigAggiornamenti(config(chiave), '')).toHaveLength(1);
  });
});
