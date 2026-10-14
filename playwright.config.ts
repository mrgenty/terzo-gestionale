// SPDX-License-Identifier: EUPL-1.2
import { defineConfig } from '@playwright/test';

/**
 * Test end-to-end dell'interfaccia nel browser (adapter sql.js) e screenshot per la documentazione.
 * `npm run screenshots` avvia Vite e salva le immagini in docs/screenshot/.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:1420',
    viewport: { width: 1366, height: 820 },
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    acceptDownloads: true,
    deviceScaleFactor: 1,
  },
  webServer: {
    command: 'npx vite --port 1420 --strictPort',
    url: 'http://localhost:1420',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
