// SPDX-License-Identifier: EUPL-1.2
/**
 * Crea un invito per la beta. Nel database finisce solo l'impronta SHA-256 del codice.
 *
 * Uso: node scripts/invito.mjs [email] [--giorni 30] [--remoto]
 *   email      se indicata, l'invito vale solo per questo indirizzo
 *   --giorni   validità (predefinita 30 giorni)
 *   --remoto   scrive nel database su Cloudflare (serve `wrangler login`); altrimenti in quello locale
 */
import { execFileSync } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const argomenti = process.argv.slice(2);
const remoto = argomenti.includes('--remoto');
const iGiorni = argomenti.indexOf('--giorni');
const giorni = iGiorni >= 0 ? Number(argomenti[iGiorni + 1]) : 30;
const email = argomenti.find((a, i) => !a.startsWith('--') && (iGiorni < 0 || i !== iGiorni + 1));
if (!Number.isInteger(giorni) || giorni < 1) throw new Error('--giorni deve essere un intero positivo');
if (email && !/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)) throw new Error('Indirizzo email non valido');

// 4 gruppi di 5 caratteri senza simboli ambigui (0/O, 1/I/L)
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const codice = Array.from({ length: 4 }, () =>
  Array.from({ length: 5 }, () => ALFABETO[randomInt(ALFABETO.length)]).join(''),
).join('-');
const impronta = createHash('sha256').update(codice).digest('hex');
const scade = new Date(Date.now() + giorni * 86_400_000).toISOString();
const sql = `INSERT INTO inviti (impronta, email, scade) VALUES ('${impronta}', ${email ? `'${email.toLowerCase()}'` : 'NULL'}, '${scade}')`;

const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
execFileSync(
  process.execPath,
  [wrangler, 'd1', 'execute', 'DB', remoto ? '--remote' : '--local', '--command', sql],
  {
    stdio: ['ignore', 'ignore', 'inherit'],
  },
);
console.log(
  `Invito ${remoto ? 'nel cloud' : 'locale'}${email ? ` per ${email}` : ''}, valido fino al ${scade.slice(0, 10)}:`,
);
console.log(codice);
