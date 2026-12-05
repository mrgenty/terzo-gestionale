// SPDX-License-Identifier: EUPL-1.2
import type { D1Migration } from 'cloudflare:test';
import type { Env as EnvWorker } from '../src/env';

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import('../src/index');
      durableNamespaces: 'Ente';
    }
    interface Env extends EnvWorker {
      TEST_MIGRAZIONI: D1Migration[];
    }
  }
}
