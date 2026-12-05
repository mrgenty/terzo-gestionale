// SPDX-License-Identifier: EUPL-1.2
/**
 * Crea latest.json, il manifesto letto dall'updater integrato (tauri-plugin-updater), dai file di
 * una release: per ogni piattaforma l'URL del pacchetto e la sua firma (.sig, creata da Tauri con
 * la chiave privata TAURI_SIGNING_PRIVATE_KEY durante la build).
 *
 * Uso: node scripts/latest-json.mjs <cartella-release> <tag> <owner/repo> [note]
 * I nomi dei file sono quelli pubblicati da GitHub (spazi già sostituiti da punti).
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Per ogni chiave dell'updater: come riconoscere il pacchetto tra i file della release. */
const PIATTAFORME = [
  { chiavi: ['windows-x86_64', 'windows-x86_64-nsis'], cerca: /_x64-setup\.exe$/ },
  { chiavi: ['windows-x86_64-msi'], cerca: /_x64_[A-Za-z-]+\.msi$/ },
  // build universale: lo stesso pacchetto per Apple Silicon e Intel
  { chiavi: ['darwin-aarch64', 'darwin-x86_64'], cerca: /\.app\.tar\.gz$/ },
  { chiavi: ['linux-x86_64'], cerca: /_amd64\.AppImage$/ },
];

export function creaLatestJson(file, { tag, repo, note, data }) {
  const versione = tag.replace(/^v/, '');
  const nomi = new Set(file.map((f) => f.nome));
  const platforms = {};
  const mancanti = [];
  for (const p of PIATTAFORME) {
    const trovati = file.filter((f) => p.cerca.test(f.nome) && nomi.has(`${f.nome}.sig`));
    if (trovati.length !== 1) {
      mancanti.push(`${p.chiavi[0]} (${trovati.length} pacchetti firmati trovati)`);
      continue;
    }
    const pacchetto = trovati[0];
    const firma = file.find((f) => f.nome === `${pacchetto.nome}.sig`).contenuto.trim();
    if (!firma) mancanti.push(`${p.chiavi[0]} (firma vuota)`);
    for (const k of p.chiavi)
      platforms[k] = {
        signature: firma,
        url: `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(pacchetto.nome)}`,
      };
  }
  if (mancanti.length) throw new Error(`Pacchetti di aggiornamento mancanti: ${mancanti.join(', ')}`);
  return { version: versione, notes: note, pub_date: data, platforms };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cartella, tag, repo, note = ''] = process.argv.slice(2);
  if (!cartella || !tag || !repo) {
    console.error('Uso: node scripts/latest-json.mjs <cartella-release> <tag> <owner/repo> [note]');
    process.exit(2);
  }
  const file = readdirSync(cartella).map((nome) => ({
    nome,
    contenuto: nome.endsWith('.sig') ? readFileSync(join(cartella, nome), 'utf8') : '',
  }));
  const json = creaLatestJson(file, { tag, repo, note, data: new Date().toISOString() });
  writeFileSync(join(cartella, 'latest.json'), `${JSON.stringify(json, null, 2)}\n`);
  console.log(JSON.stringify(json, null, 2));
}
