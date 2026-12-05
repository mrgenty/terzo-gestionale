// SPDX-License-Identifier: EUPL-1.2
/**
 * Punti di ripristino: copia verificata di TUTTI gli enti di questo computer, creata prima di
 * installare un aggiornamento (o prima di ripristinare un punto). Ogni punto è una cartella con
 * una copia per ente e un manifesto `punto.json`, scritto per ultimo: una cartella senza manifesto
 * è un punto incompleto e non si usa. Il manifesto riporta l'impronta SHA-256 di ogni copia, che
 * viene ricontrollata prima di ogni ripristino.
 */

export const MANIFESTO_PUNTO = 'punto.json';
export const FORMATO_PUNTO = 1;
/** Punti conservati: i più vecchi vengono eliminati dopo la creazione riuscita di uno nuovo. */
export const MAX_PUNTI_RIPRISTINO = 3;

export type MotivoPunto = 'aggiornamento' | 'prima-ripristino' | 'manuale';

export interface CopiaEnte {
  /** `VoceEnte.id` sul computer in cui il punto è stato creato. */
  id: string;
  denominazione: string;
  /** Nome del file nella cartella del punto (formato dei backup, ripristinabile anche a mano). */
  file: string;
  sha256: string;
  dimensione: number;
  versioneSchema: number;
}

export interface ManifestoPunto {
  formato: typeof FORMATO_PUNTO;
  creato: string;
  motivo: MotivoPunto;
  /** Versione del programma che ha creato il punto: quella a cui si torna. */
  versioneApp: string;
  /** Versione che si stava installando (solo per gli aggiornamenti). */
  versioneNuova: string | null;
  enti: CopiaEnte[];
}

/** Nome della cartella: ordinabile per data, con la versione di partenza. */
export function nomeCartellaPunto(quando: Date, versioneApp: string): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const ts = `${quando.getFullYear()}-${p(quando.getMonth() + 1)}-${p(quando.getDate())}_${p(quando.getHours())}-${p(quando.getMinutes())}-${p(quando.getSeconds())}`;
  return `${ts}_v${versioneApp.replace(/[^0-9A-Za-z.-]/g, '-')}`;
}

const RE_CARTELLA = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_v[0-9A-Za-z.-]+$/;
export const cartellaPuntoValida = (nome: string) => RE_CARTELLA.test(nome);

const RE_SHA = /^[0-9a-f]{64}$/;
/** Nome di file semplice (niente percorsi): il manifesto potrebbe essere stato modificato. */
const RE_FILE = /^[a-z0-9-]+_[a-z0-9-]+_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[a-z-]+\.tgbak\.sqlite$/;

/** Legge e controlla un manifesto. Restituisce null se non è un manifesto valido. */
export function analizzaManifesto(testo: string): ManifestoPunto | null {
  let m: unknown;
  try {
    m = JSON.parse(testo);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  if (o.formato !== FORMATO_PUNTO) return null;
  if (typeof o.creato !== 'string' || Number.isNaN(Date.parse(o.creato))) return null;
  if (o.motivo !== 'aggiornamento' && o.motivo !== 'prima-ripristino' && o.motivo !== 'manuale') return null;
  if (typeof o.versioneApp !== 'string' || !o.versioneApp) return null;
  if (o.versioneNuova !== null && typeof o.versioneNuova !== 'string') return null;
  if (!Array.isArray(o.enti)) return null;
  const enti: CopiaEnte[] = [];
  const file = new Set<string>();
  for (const e of o.enti as unknown[]) {
    if (!e || typeof e !== 'object') return null;
    const c = e as Record<string, unknown>;
    if (
      typeof c.id !== 'string' ||
      !c.id ||
      typeof c.denominazione !== 'string' ||
      typeof c.file !== 'string' ||
      !RE_FILE.test(c.file) ||
      file.has(c.file) ||
      typeof c.sha256 !== 'string' ||
      !RE_SHA.test(c.sha256) ||
      typeof c.dimensione !== 'number' ||
      !Number.isInteger(c.dimensione) ||
      c.dimensione <= 0 ||
      typeof c.versioneSchema !== 'number' ||
      !Number.isInteger(c.versioneSchema) ||
      c.versioneSchema < 1
    )
      return null;
    file.add(c.file);
    enti.push({
      id: c.id,
      denominazione: c.denominazione,
      file: c.file,
      sha256: c.sha256,
      dimensione: c.dimensione,
      versioneSchema: c.versioneSchema,
    });
  }
  return {
    formato: FORMATO_PUNTO,
    creato: o.creato,
    motivo: o.motivo,
    versioneApp: o.versioneApp,
    versioneNuova: o.versioneNuova,
    enti,
  };
}

/**
 * Cartelle da eliminare: i punti completi oltre i `max` più recenti e le cartelle senza manifesto
 * valido (punti interrotti). Le cartelle in `proteggi` (quella appena creata, quella che si sta
 * ripristinando) non vengono mai toccate e non contano nel limite.
 */
export function puntiDaEliminare(
  cartelle: readonly { nome: string; completo: boolean }[],
  proteggi: readonly string[],
  max = MAX_PUNTI_RIPRISTINO,
): string[] {
  const valide = cartelle.filter((c) => cartellaPuntoValida(c.nome) && !proteggi.includes(c.nome));
  const incomplete = valide.filter((c) => !c.completo).map((c) => c.nome);
  const complete = valide
    .filter((c) => c.completo)
    .map((c) => c.nome)
    .sort()
    .reverse();
  // i punti protetti occupano comunque dei posti
  return [...incomplete, ...complete.slice(Math.max(0, max - proteggi.length))];
}

export async function sha256Esadecimale(bytes: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Confronta due versioni "x.y.z" (eventuale suffisso ignorato). */
export function confrontaVersioni(a: string, b: string): number {
  const n = (v: string) =>
    v
      .split(/[-+]/)[0]
      .split('.')
      .map((x) => Number(x) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}
