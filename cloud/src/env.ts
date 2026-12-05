// SPDX-License-Identifier: EUPL-1.2
import type { Ente } from './ente';

export interface Env {
  DB: D1Database;
  ENTE: DurableObjectNamespace<Ente>;
  ARCHIVIO: R2Bucket;
  /** Limite delle richieste di accesso, registrazione e recupero (facoltativo). */
  LIMITE_ACCESSI?: RateLimit;

  /** `worker` (trasferimenti firmati serviti dal Worker) oppure `diretto` (URL firmati S3 di R2). */
  TRASFERIMENTO: string;
  /** Spazio per ente, in byte, contando tutte le versioni conservate. */
  QUOTA_BYTE: string;
  MAX_VERSIONI: string;
  PRESA_MINUTI: string;
  MAX_ENTI_PER_ACCOUNT: string;
  /** Indirizzo pubblico del Worker, usato negli indirizzi di trasferimento firmati. */
  ORIGINE_PUBBLICA: string;
  /** Solo con TRASFERIMENTO=diretto: es. https://<account>.eu.r2.cloudflarestorage.com */
  R2_ENDPOINT?: string;
  R2_BUCKET?: string;

  // segreti (wrangler secret put)
  SEGRETO_SERVER: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
}

export interface Limiti {
  quota: number;
  maxVersioni: number;
  presaMs: number;
}

export function limiti(env: Env): Limiti {
  const n = (v: string | undefined, predefinito: number) => {
    const x = Number(v);
    return Number.isFinite(x) && x > 0 ? x : predefinito;
  };
  return {
    quota: n(env.QUOTA_BYTE, 500 * 1024 * 1024),
    maxVersioni: n(env.MAX_VERSIONI, 10),
    presaMs: n(env.PRESA_MINUTI, 15) * 60_000,
  };
}
