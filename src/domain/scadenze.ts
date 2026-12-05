// SPDX-License-Identifier: EUPL-1.2
/**
 * Scadenzario: scadenze calcolate automaticamente dai dati (bilancio, RUNTS, 5 per mille,
 * assicurazioni, cariche, quote) + scadenze inserite dall'utente.
 */
import { GIORNI_DEPOSITO_RUNTS, MESI_APPROVAZIONE_BILANCIO } from './config/normativa';
import { aggiungiGiorni, aggiungiMesi, differenzaGiorni, formatData, type DataISO } from './date';
import type { Scadenza } from './types';

export type ScadenzaCalcolata = Omit<Scadenza, 'id' | 'completata'> & { chiave: string; automatica: true };

export interface ContestoScadenze {
  esercizi: { nome: string; dataInizio: DataISO; dataFine: DataISO }[];
  /** Data di fine mandato degli organi sociali, se indicata nelle impostazioni. */
  scadenzaCariche: DataISO | null;
  /** Incassi del 5 per mille (data) per ricordare il rendiconto entro 12 mesi. */
  incassi5xMille: { data: DataISO; importo: number }[];
  /** Scadenze delle polizze assicurative registrate sui volontari. */
  scadenzePolizze: { data: DataISO; compagnia: string | null }[];
  quote: { esercizio: string; scadenza: DataISO }[];
  mesiApprovazione?: number;
  /** Contributi pubblici incassati in ogni esercizio (voci EA8 + EB4), per l'obbligo della L. 124/2017. */
  contributiPubblici?: { esercizio: string; dataFine: DataISO; importo: number }[];
}

/**
 * Trasparenza delle erogazioni pubbliche (L. 124/2017, art. 1 c. 125): chi nell'esercizio ha ricevuto
 * almeno 10.000 € di contributi pubblici non corrispettivi li pubblica sul sito entro il 30 giugno
 * successivo (criterio di cassa). Sanzione: 1% degli importi, minimo 2.000 €.
 */
export const SOGLIA_TRASPARENZA_CONTRIBUTI = 10_000_00;

export function scadenzaTrasparenzaContributi(dataFine: DataISO): DataISO {
  return `${Number(dataFine.slice(0, 4)) + 1}-06-30`;
}

/** Ultimo giorno per il deposito al RUNTS: 180 giorni dalla chiusura dell'esercizio (art. 48 c. 3 CTS). */
export function scadenzaDepositoRunts(dataFine: DataISO): DataISO {
  return aggiungiGiorni(dataFine, GIORNI_DEPOSITO_RUNTS);
}

/**
 * Campo «Totale ricavi/entrate» della pratica di deposito del bilancio: totale entrate della gestione,
 * intero arrotondato all'unità superiore (D.D. Lavoro 249/2026, allegato tecnico § 3: 125.000,16 = 125001).
 */
export function valoreCampoTotaleEntrate(totaleEntrate: number): number {
  return Math.ceil(totaleEntrate / 100);
}

export function scadenzeAutomatiche(ctx: ContestoScadenze): ScadenzaCalcolata[] {
  const out: ScadenzaCalcolata[] = [];
  const mesi = ctx.mesiApprovazione ?? MESI_APPROVAZIONE_BILANCIO;
  for (const es of ctx.esercizi) {
    out.push({
      chiave: `approvazione-${es.nome}`,
      titolo: `Approvazione bilancio ${es.nome}`,
      descrizione: `L'assemblea approva il rendiconto dell'esercizio ${es.nome} (di solito entro ${mesi} mesi dalla chiusura: verifica il tuo statuto).`,
      data: aggiungiMesi(es.dataFine, mesi),
      ricorrenza: 'nessuna',
      categoria: 'bilancio',
      automatica: true,
    });
    out.push({
      chiave: `runts-${es.nome}`,
      titolo: `Deposito bilancio ${es.nome} al RUNTS`,
      descrizione:
        "Deposito del bilancio approvato sul Registro unico nazionale del Terzo settore entro 180 giorni dalla chiusura dell'esercizio (art. 48 c. 3 CTS). Gli allegati vanno in PDF/A e firmati digitalmente.",
      data: scadenzaDepositoRunts(es.dataFine),
      ricorrenza: 'nessuna',
      categoria: 'runts',
      automatica: true,
    });
  }
  for (const c of ctx.contributiPubblici ?? []) {
    if (c.importo < SOGLIA_TRASPARENZA_CONTRIBUTI) continue;
    out.push({
      chiave: `trasparenza-${c.esercizio}`,
      titolo: `Pubblicazione dei contributi pubblici ${c.esercizio}`,
      descrizione: `Nell'esercizio ${c.esercizio} l'ente ha incassato ${(c.importo / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })} di contributi da enti pubblici: pubblica sul sito (o sulla pagina social) ente erogante, importo e causale entro il 30 giugno (L. 124/2017, art. 1 c. 125). Verifica anche eventuali vantaggi in natura (es. locali concessi gratuitamente).`,
      data: scadenzaTrasparenzaContributi(c.dataFine),
      ricorrenza: 'nessuna',
      categoria: 'fiscale',
      automatica: true,
    });
  }
  for (const i of ctx.incassi5xMille) {
    out.push({
      chiave: `5xmille-${i.data}`,
      titolo: 'Rendiconto del 5 per mille',
      descrizione: `Rendiconto delle somme del 5 per mille incassate il ${formatData(i.data)}: va redatto entro un anno dall'incasso.`,
      data: aggiungiMesi(i.data, 12),
      ricorrenza: 'nessuna',
      categoria: 'fiscale',
      automatica: true,
    });
  }
  const polizze = new Map<string, string | null>();
  for (const p of ctx.scadenzePolizze) polizze.set(p.data, p.compagnia);
  for (const [data, compagnia] of polizze) {
    out.push({
      chiave: `polizza-${data}`,
      titolo: 'Rinnovo assicurazione volontari',
      descrizione: `Scade la polizza${compagnia ? ` ${compagnia}` : ''} dei volontari: rinnovala per mantenere la copertura (art. 18 CTS).`,
      data,
      ricorrenza: 'nessuna',
      categoria: 'assicurazione',
      automatica: true,
    });
  }
  if (ctx.scadenzaCariche) {
    out.push({
      chiave: `cariche-${ctx.scadenzaCariche}`,
      titolo: 'Scadenza delle cariche sociali',
      descrizione: "Termina il mandato degli organi sociali: convoca l'assemblea per il rinnovo.",
      data: ctx.scadenzaCariche,
      ricorrenza: 'nessuna',
      categoria: 'cariche',
      automatica: true,
    });
  }
  for (const q of ctx.quote) {
    out.push({
      chiave: `quote-${q.esercizio}`,
      titolo: `Scadenza quote associative ${q.esercizio}`,
      descrizione: 'Termine per il pagamento della quota annuale da parte dei soci.',
      data: q.scadenza,
      ricorrenza: 'nessuna',
      categoria: 'altro',
      automatica: true,
    });
  }
  return out;
}

export type UrgenzaScadenza = 'scaduta' | 'imminente' | 'prossima' | 'futura';

export function urgenza(data: DataISO, oggi: DataISO): UrgenzaScadenza {
  const g = differenzaGiorni(oggi, data);
  if (g < 0) return 'scaduta';
  if (g <= 14) return 'imminente';
  if (g <= 60) return 'prossima';
  return 'futura';
}

/** Ripete una scadenza annuale fino a raggiungere una data non passata. */
export function prossimaOccorrenza(data: DataISO, oggi: DataISO): DataISO {
  let d = data;
  while (d < oggi) d = aggiungiMesi(d, 12);
  return d;
}

/** Prossime scadenze non completate, ordinate per data. */
export function prossimeScadenze<T extends { data: DataISO; completata?: boolean }>(
  scadenze: readonly T[],
  oggi: DataISO,
  n: number,
): T[] {
  return scadenze
    .filter((s) => !s.completata && differenzaGiorni(oggi, s.data) >= -30)
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(0, n);
}
