// SPDX-License-Identifier: EUPL-1.2
import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

await applyD1Migrations(env.DB, env.TEST_MIGRAZIONI);
