// SPDX-License-Identifier: EUPL-1.2
/** Modalità `diretto`: URL firmati S3 di R2, il pacchetto non passa dal Worker. */
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Env } from '../src/env';
import { firmaTrasferimento, verificaTrasferimento } from '../src/trasferimenti';

const diretto: Env = {
  ...env,
  TRASFERIMENTO: 'diretto',
  R2_ENDPOINT: 'https://0123456789abcdef.eu.r2.cloudflarestorage.com',
  R2_BUCKET: 'terzo-gestionale-enti',
  R2_ACCESS_KEY_ID: 'AKIDPROVA',
  R2_SECRET_ACCESS_KEY: 'segreto-s3-di-prova',
};
const chiave = `enti/ente_AAAAAAAAAAAAAAAAAAAAAA/db/1-${crypto.randomUUID()}.bin`;

describe('trasferimento diretto', () => {
  it('firma un URL S3 sull’endpoint UE, valido fino alla scadenza', async () => {
    const t = await firmaTrasferimento(diretto, 'https://api.terzogestionale.app', {
      metodo: 'PUT',
      chiave,
      dimensione: 10,
      scade: Date.now() + 300_000,
    });
    const u = new URL(t.url);
    expect(u.host).toBe('0123456789abcdef.eu.r2.cloudflarestorage.com');
    expect(u.pathname).toBe(`/terzo-gestionale-enti/${chiave}`);
    expect(u.searchParams.get('X-Amz-Expires')).toMatch(/^(299|300)$/);
    expect(u.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(t.url).not.toContain('segreto-s3-di-prova');
    // solo creazione: l'intestazione è firmata, quindi R2 rifiuta un PUT che la omette o la cambia
    expect(t.intestazioni['if-none-match']).toBe('*');
    expect(u.searchParams.get('X-Amz-SignedHeaders')!.split(';')).toContain('if-none-match');
  });

  it('senza credenziali S3 non firma e non accetta indirizzi del Worker', async () => {
    await expect(
      firmaTrasferimento({ ...diretto, R2_SECRET_ACCESS_KEY: undefined }, 'https://x', {
        metodo: 'GET',
        chiave,
        scade: Date.now() + 1000,
      }),
    ).rejects.toThrow(/credenziali/);
    const t = await firmaTrasferimento(env, 'https://api.terzogestionale.app', {
      metodo: 'GET',
      chiave,
      scade: Date.now() + 1000,
    });
    await expect(verificaTrasferimento(diretto, new URL(t.url), 'GET')).rejects.toThrow(/non valido/);
    await expect(verificaTrasferimento(env, new URL(t.url), 'GET')).resolves.toMatchObject({ chiave });
  });
});
