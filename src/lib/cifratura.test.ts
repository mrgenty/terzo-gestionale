// SPDX-License-Identifier: EUPL-1.2
import { cifra, decifra, eCifrato } from './cifratura';
import { SqlJsDb } from '@/data/sqljs';
import { caricaDemo } from '@/data/repo/setup';
import { verificaBackup } from '@/data/verificaBackup';

describe('backup cifrati', () => {
  it('cifra e decifra un backup reale, che resta valido', async () => {
    const db = await SqlJsDb.crea();
    await caricaDemo(db, '2026-10-14');
    const chiaro = (await db.esporta())!;
    const cifrato = await cifra(chiaro, 'una password lunga');
    expect(eCifrato(cifrato)).toBe(true);
    // i dati personali non sono leggibili nel file cifrato
    expect(new TextDecoder('latin1').decode(cifrato)).not.toContain('Associazione Demo APS');
    const decifrato = await decifra(cifrato, 'una password lunga');
    expect(decifrato).toEqual(chiaro);
    expect((await verificaBackup(decifrato)).valido).toBe(true);
  });
  it('rifiuta password errate, file alterati e password troppo corte', async () => {
    const c = await cifra(new Uint8Array([1, 2, 3, 4]), 'password-giusta');
    await expect(decifra(c, 'password-sbagliata')).rejects.toThrow(/Password errata/);
    const alterato = c.slice();
    alterato[alterato.length - 1] ^= 0xff;
    await expect(decifra(alterato, 'password-giusta')).rejects.toThrow();
    await expect(cifra(new Uint8Array([1]), 'corta')).rejects.toThrow(/8 caratteri/);
    expect(eCifrato(new Uint8Array([1, 2, 3]))).toBe(false);
  });
});
