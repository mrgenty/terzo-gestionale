// SPDX-License-Identifier: EUPL-1.2
/**
 * Indirizzi firmati per caricare e scaricare i pacchetti cifrati, validi pochi minuti.
 *
 * - `diretto`: URL firmati S3 di R2 (il file non passa dal Worker). Richiede le credenziali S3
 *   R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY, R2_ENDPOINT e R2_BUCKET.
 * - `worker`: URL del Worker firmati con HMAC (SEGRETO_SERVER); il Worker scrive o legge R2 tramite
 *   il binding. È la modalità predefinita, per lo sviluppo locale e per il self-hosting senza
 *   credenziali S3.
 */
import { AwsClient } from 'aws4fetch';
import type { Env } from './env';
import { base64url, daBase64, ErroreApi, hmac, verificaHmac } from './util';

export const VALIDITA_URL_MS = 5 * 60_000;

export interface Trasferimento {
  metodo: 'PUT' | 'GET';
  url: string;
  scade: string;
  /** Intestazioni da inviare con la richiesta. */
  intestazioni: Record<string, string>;
}

interface Richiesta {
  metodo: 'PUT' | 'GET';
  chiave: string;
  /** Per PUT: dimensione esatta del corpo. */
  dimensione?: number;
  scade: number;
}

const messaggio = (r: Richiesta) =>
  ['trasferimento', r.metodo, r.chiave, r.dimensione ?? '', r.scade].join('\n');

function diretto(env: Env): AwsClient | null {
  if (env.TRASFERIMENTO !== 'diretto') return null;
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_ENDPOINT || !env.R2_BUCKET)
    throw new ErroreApi(500, 'configurazione', 'Trasferimento diretto senza credenziali R2.');
  return new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  });
}

export async function firmaTrasferimento(env: Env, origine: string, r: Richiesta): Promise<Trasferimento> {
  const intestazioni: Record<string, string> = {};
  if (r.metodo === 'PUT') {
    intestazioni['content-type'] = 'application/octet-stream';
    // solo creazione: un pacchetto già scritto (e magari già confermato) non si sovrascrive mai
    intestazioni['if-none-match'] = '*';
  }
  const aws = diretto(env);
  if (aws) {
    const secondi = Math.max(1, Math.floor((r.scade - Date.now()) / 1000));
    const url = new URL(`${env.R2_ENDPOINT!.replace(/\/$/, '')}/${env.R2_BUCKET}/${r.chiave}`);
    url.searchParams.set('X-Amz-Expires', String(secondi));
    // if-none-match è tra le intestazioni firmate: R2 rifiuta la richiesta senza
    const firmata = await aws.sign(url.toString(), {
      method: r.metodo,
      headers: intestazioni,
      aws: { signQuery: true },
    });
    return { metodo: r.metodo, url: firmata.url, scade: new Date(r.scade).toISOString(), intestazioni };
  }
  const url = new URL('/v1/trasferimenti', origine);
  url.searchParams.set('metodo', r.metodo);
  url.searchParams.set('chiave', r.chiave);
  if (r.dimensione != null) url.searchParams.set('dimensione', String(r.dimensione));
  url.searchParams.set('scade', String(r.scade));
  url.searchParams.set('firma', base64url(await hmac(env.SEGRETO_SERVER, messaggio(r))));
  return { metodo: r.metodo, url: url.toString(), scade: new Date(r.scade).toISOString(), intestazioni };
}

/** Verifica un URL firmato in modalità `worker`; restituisce la richiesta autorizzata. */
export async function verificaTrasferimento(env: Env, url: URL, metodo: string): Promise<Richiesta> {
  const p = url.searchParams;
  const negato = () =>
    new ErroreApi(403, 'firma_non_valida', 'Indirizzo di trasferimento non valido o scaduto.');
  if (env.TRASFERIMENTO === 'diretto') throw negato();
  const r: Richiesta = {
    metodo: p.get('metodo') === 'PUT' ? 'PUT' : 'GET',
    chiave: p.get('chiave') ?? '',
    dimensione: p.has('dimensione') ? Number(p.get('dimensione')) : undefined,
    scade: Number(p.get('scade')),
  };
  if (r.metodo !== metodo || !/^enti\/[A-Za-z0-9_-]+\/db\/[0-9]+-[0-9a-f-]{36}\.bin$/.test(r.chiave))
    throw negato();
  if (!Number.isFinite(r.scade) || r.scade < Date.now()) throw negato();
  if (r.metodo === 'PUT' && !(Number.isInteger(r.dimensione) && r.dimensione! > 0)) throw negato();
  let firma: Uint8Array;
  try {
    firma = daBase64((p.get('firma') ?? '').replace(/-/g, '+').replace(/_/g, '/').padEnd(44, '='));
  } catch {
    throw negato();
  }
  if (!(await verificaHmac(env.SEGRETO_SERVER, messaggio(r), firma))) throw negato();
  return r;
}

/** Ente a cui appartiene la chiave di un oggetto (`enti/<id>/db/...`). */
export const enteDellaChiave = (chiave: string) => chiave.split('/')[1];
