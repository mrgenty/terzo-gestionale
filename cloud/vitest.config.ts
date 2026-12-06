// SPDX-License-Identifier: EUPL-1.2
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          SEGRETO_SERVER: 'segreto-di-prova-lungo-almeno-trentadue-caratteri',
          GIURISDIZIONE_ENTI: '',
          QUOTA_BYTE: '1000',
          MAX_VERSIONI: '3',
          TEST_MIGRAZIONI: await readD1Migrations('./migrations'),
        },
      },
    })),
  ],
  test: { include: ['test/**/*.test.ts'], setupFiles: ['./test/preparazione.ts'] },
});
