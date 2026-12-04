// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import { esportaTabella, leggiFoglio } from './excel';
import {
  controllaMatrice,
  controllaZip,
  DIMENSIONE_MASSIMA_FOGLIO,
  RIGHE_MASSIME_FOGLIO,
} from './limitiFile';

/** ZIP minimo (solo indice centrale) con le voci indicate: [compressi, espansi]. */
function zipFinto(voci: [number, number][]): Uint8Array {
  const parti: number[] = [];
  const u16 = (n: number) => parti.push(n & 0xff, (n >>> 8) & 0xff);
  const u32 = (n: number) => parti.push(n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff);
  for (const [c, e] of voci) {
    u32(0x02014b50);
    for (let i = 0; i < 6; i++) u16(0); // versioni, flag, metodo, ora, data
    u32(0); // crc
    u32(c);
    u32(e);
    u16(1); // lunghezza nome
    u16(0);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(0);
    parti.push(0x61); // nome "a"
  }
  const dimCd = parti.length;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(voci.length);
  u16(voci.length);
  u32(dimCd);
  u32(0); // inizio dell'indice centrale
  u16(0);
  return new Uint8Array(parti);
}

describe('limiti dei file importati', () => {
  it('rifiuta ZIP con troppi dati espansi, troppe voci o rapporti anomali', () => {
    expect(controllaZip(zipFinto([[1000, 5000]]))).toBeNull();
    expect(controllaZip(zipFinto([[100 * 1024 * 1024, 300 * 1024 * 1024]]))).toMatch(/troppo grande/);
    expect(controllaZip(zipFinto([[1000, 50 * 1024 * 1024]]))).toMatch(/anomalo/);
    expect(controllaZip(zipFinto(Array.from({ length: 2001 }, () => [10, 10])))).toMatch(/troppi/);
    expect(controllaZip(new Uint8Array(100))).toMatch(/non è un \.xlsx valido/);
  });

  it('un vero .xlsx generato dall’app supera il controllo e si legge', async () => {
    const bytes = await esportaTabella(
      'Prova',
      [
        { titolo: 'A', valore: (r: { a: string }) => r.a },
        { titolo: 'B', valore: () => 1 },
      ],
      [{ a: 'x' }, { a: 'y' }],
    );
    expect(controllaZip(bytes)).toBeNull();
    expect((await leggiFoglio('p.xlsx', bytes)).righe.length).toBeGreaterThan(0);
  });

  it('rifiuta fogli troppo grandi, con troppe righe o celle troppo lunghe', async () => {
    await expect(leggiFoglio('a.csv', new Uint8Array(DIMENSIONE_MASSIMA_FOGLIO + 1))).rejects.toThrow(
      /supera/,
    );
    const molte = 'a;b\n' + '1;2\n'.repeat(RIGHE_MASSIME_FOGLIO + 5);
    await expect(leggiFoglio('a.csv', new TextEncoder().encode(molte))).rejects.toThrow(/troppe righe/);
    const lunga = `a;b\n${'x'.repeat(20_000)};1\n`;
    await expect(leggiFoglio('a.csv', new TextEncoder().encode(lunga))).rejects.toThrow(/caratteri/);
    expect(controllaMatrice(10, 1000)).toMatch(/colonne/);
  });
});
