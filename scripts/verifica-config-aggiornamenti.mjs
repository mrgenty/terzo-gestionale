// SPDX-License-Identifier: EUPL-1.2
/**
 * Controllo prima della build di rilascio: la chiave pubblica dell'updater è impostata in
 * src-tauri/tauri.conf.json e la chiave privata è disponibile. Senza, l'updater integrato
 * rifiuterebbe ogni aggiornamento (o la build non firmerebbe i pacchetti).
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Restituisce l'elenco dei problemi (vuoto se la configurazione è corretta). */
export function problemiConfigAggiornamenti(config, chiavePrivata) {
  const problemi = [];
  const updater = config?.plugins?.updater;
  const pubkey = typeof updater?.pubkey === 'string' ? updater.pubkey.trim() : '';
  let decodificata = '';
  try {
    decodificata = Buffer.from(pubkey, 'base64').toString('utf8');
  } catch {
    /* gestito sotto */
  }
  if (!pubkey || pubkey.startsWith('DA_IMPOSTARE') || !decodificata.startsWith('untrusted comment:'))
    problemi.push(
      'plugins.updater.pubkey in src-tauri/tauri.conf.json non è una chiave pubblica di `tauri signer generate`.',
    );
  const endpoint = updater?.endpoints;
  if (!Array.isArray(endpoint) || !endpoint.length || !endpoint.every((e) => /^https:\/\//.test(e)))
    problemi.push('plugins.updater.endpoints deve contenere solo indirizzi https.');
  if (!chiavePrivata?.trim()) problemi.push('Il secret TAURI_SIGNING_PRIVATE_KEY non è impostato.');
  return problemi;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  const problemi = problemiConfigAggiornamenti(config, process.env.TAURI_SIGNING_PRIVATE_KEY);
  for (const p of problemi) console.log(`::error::${p} Vedi docs/AGGIORNAMENTI.md.`);
  process.exit(problemi.length ? 1 : 0);
}
