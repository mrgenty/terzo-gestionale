// SPDX-License-Identifier: EUPL-1.2
/**
 * Quali modelli di rendiconto può usare l'ente per un esercizio.
 * Regole e parametri in config/normativa.ts; interpretazioni in docs/DECISIONI.md.
 */
import { NORMATIVA_PREDEFINITA, type ParametriNormativi } from './config/normativa';
import { formatData } from './date';
import { formatEuro, type Centesimi } from './money';
import type { ColonnaRendiconto } from './rendiconto/calcolo';
import type { Ente, Esercizio } from './types';

export type CodiceModello = 'E' | 'D' | 'ORDINARIO';

export interface Valutazione {
  modello: CodiceModello;
  nome: string;
  ammesso: boolean;
  motivi: string[];
}

export type FonteEntrate = 'precedente' | 'dichiarate' | 'corrente' | 'nessuna';

export interface EntrateRiferimento {
  valore: Centesimi | null;
  fonte: FonteEntrate;
  /** Nome dell'esercizio da cui provengono le entrate (es. "2025"). */
  esercizio: string | null;
}

export interface EsitoAmmissibilita {
  entrate: EntrateRiferimento;
  valutazioni: Valutazione[];
  /** Il modello più semplice tra quelli ammessi. */
  consigliato: CodiceModello;
  avvisi: string[];
}

/**
 * Entrate rilevanti per le soglie: per i bilanci di cassa si escludono disinvestimenti e
 * finanziamenti ricevuti (DM 5/3/2020, All. 1). Corrisponde al "Totale entrate della gestione".
 */
export function entrateRilevanti(
  c: ColonnaRendiconto,
  p: ParametriNormativi = NORMATIVA_PREDEFINITA,
): Centesimi {
  return c.totaleEntrateGestione + (p.escludiDisinvestimentiDaSoglia ? 0 : c.totaleDisinvestimenti);
}

/**
 * Sceglie le entrate da confrontare con le soglie secondo il parametro configurato.
 * Se serve l'esercizio precedente ma non c'è, usa le entrate dichiarate dall'utente e,
 * in mancanza, quelle dell'esercizio corrente (con avviso).
 */
export function scegliEntrateRiferimento(
  args: {
    precedente: { nome: string; entrate: Centesimi } | null;
    dichiarate: Centesimi | null;
    corrente: { nome: string; entrate: Centesimi } | null;
  },
  p: ParametriNormativi = NORMATIVA_PREDEFINITA,
): EntrateRiferimento {
  if (p.esercizioRiferimentoSoglia === 'precedente') {
    if (args.precedente)
      return { valore: args.precedente.entrate, fonte: 'precedente', esercizio: args.precedente.nome };
    if (args.dichiarate != null) return { valore: args.dichiarate, fonte: 'dichiarate', esercizio: null };
  }
  if (args.corrente)
    return { valore: args.corrente.entrate, fonte: 'corrente', esercizio: args.corrente.nome };
  return { valore: null, fonte: 'nessuna', esercizio: null };
}

/** Il Mod. E vale per i bilanci degli esercizi in corso al 21/03/2026 o successivi (art. 3 DM 18/2/2026). */
export function modelloEInVigore(
  esercizio: Pick<Esercizio, 'dataFine'>,
  p: ParametriNormativi = NORMATIVA_PREDEFINITA,
) {
  return esercizio.dataFine >= p.decorrenzaModelloE;
}

export function valutaAmmissibilita(
  ente: Pick<Ente, 'personalitaGiuridica' | 'impresaSociale' | 'attivitaCommercialePrevalente'>,
  esercizio: Pick<Esercizio, 'dataInizio' | 'dataFine'>,
  entrate: EntrateRiferimento,
  p: ParametriNormativi = NORMATIVA_PREDEFINITA,
): EsitoAmmissibilita {
  const avvisi: string[] = [];
  const valore = entrate.valore ?? 0;
  const escluso = ente.impresaSociale || ente.attivitaCommercialePrevalente;
  const motivoEscluso = ente.impresaSociale
    ? 'Le imprese sociali non possono usare il rendiconto per cassa (D.Lgs. 112/2017).'
    : "L'ente svolge attività esclusivamente o principalmente commerciale (art. 13 c. 5 CTS): deve tenere le scritture contabili d'impresa.";
  const sottoE = valore <= p.sogliaModelloE;
  const sottoD = valore <= p.sogliaModelloD;
  const inVigoreE = modelloEInVigore(esercizio, p);
  const dec = formatData(p.decorrenzaModelloE);

  if (entrate.fonte === 'corrente') {
    avvisi.push(
      `Non ci sono dati dell'esercizio precedente: per le soglie uso le entrate di questo esercizio${entrate.esercizio ? ` (${entrate.esercizio})` : ''}. Puoi indicare le entrate dell'anno precedente nelle impostazioni dell'esercizio.`,
    );
  } else if (entrate.fonte === 'nessuna') {
    avvisi.push('Non ci sono ancora entrate registrate: la verifica delle soglie è solo indicativa.');
  } else if (entrate.fonte === 'dichiarate') {
    avvisi.push("Per le soglie uso le entrate dell'esercizio precedente che hai indicato a mano.");
  }

  // --- Mod. E
  const motiviE: string[] = [];
  let ammessoE = true;
  if (escluso) {
    ammessoE = false;
    motiviE.push(motivoEscluso);
  }
  if (!inVigoreE) {
    ammessoE = false;
    motiviE.push(
      `Il Modello E si usa dai bilanci degli esercizi in corso al ${dec}: questo esercizio è terminato il ${formatData(esercizio.dataFine)}.`,
    );
  }
  if (!sottoE) {
    ammessoE = false;
    motiviE.push(`Le entrate (${formatEuro(valore)}) superano ${formatEuro(p.sogliaModelloE)}.`);
  }
  if (ammessoE) {
    motiviE.push(
      `Entrate non superiori a ${formatEuro(p.sogliaModelloE)}: consentito a tutti gli enti, con o senza personalità giuridica (art. 13 c. 2-bis CTS).`,
      "È facoltativo: puoi sempre scegliere un modello più dettagliato. Una volta scelto, va usato così com'è (Circ. 6/2026).",
    );
  }

  // --- Mod. D
  const motiviD: string[] = [];
  let ammessoD = true;
  if (escluso) {
    ammessoD = false;
    motiviD.push(motivoEscluso);
  }
  if (!sottoD) {
    ammessoD = false;
    motiviD.push(`Le entrate (${formatEuro(valore)}) superano ${formatEuro(p.sogliaModelloD)}.`);
  }
  if (ammessoD && ente.personalitaGiuridica) {
    if (sottoE && !inVigoreE) {
      motiviD.push(
        `Ente con personalità giuridica ed esercizio già chiuso al ${dec} con entrate fino a ${formatEuro(p.sogliaModelloE)}: la Circolare n. 6/2026 consente il Modello D.`,
      );
    } else if (sottoE && p.consentiModelloDPerPersonalitaGiuridicaSottoSogliaE) {
      motiviD.push(
        'Ente con personalità giuridica sotto 60.000 €: il Modello D è consentito in base alle impostazioni (interpretazione da verificare con un professionista).',
      );
    } else {
      ammessoD = false;
      motiviD.push(
        sottoE
          ? 'Gli enti con personalità giuridica possono usare il rendiconto per cassa solo in forma aggregata (Modello E), salvo il caso transitorio della Circ. 6/2026.'
          : 'Il rendiconto per cassa (Modello D) è riservato agli enti senza personalità giuridica (art. 13 c. 2 CTS).',
      );
    }
  } else if (ammessoD) {
    motiviD.push(
      `Ente senza personalità giuridica con entrate non superiori a ${formatEuro(p.sogliaModelloD)} (art. 13 c. 2 CTS).`,
    );
  }

  // --- Bilancio ordinario (Mod. A, B, C)
  const motiviO = [
    ammessoD || ammessoE
      ? 'Sempre possibile, ma più complesso (bilancio per competenza con stato patrimoniale, rendiconto gestionale e relazione di missione).'
      : 'Obbligatorio per questo ente: stato patrimoniale, rendiconto gestionale e relazione di missione (Modelli A, B, C).',
    'Questo programma non genera i Modelli A, B, C: rivolgiti a un professionista.',
  ];

  const valutazioni: Valutazione[] = [
    {
      modello: 'E',
      nome: 'Modello E – Rendiconto per cassa in forma aggregata',
      ammesso: ammessoE,
      motivi: motiviE,
    },
    { modello: 'D', nome: 'Modello D – Rendiconto per cassa', ammesso: ammessoD, motivi: motiviD },
    { modello: 'ORDINARIO', nome: 'Bilancio ordinario (Modelli A, B, C)', ammesso: true, motivi: motiviO },
  ];
  const consigliato: CodiceModello = ammessoE ? 'E' : ammessoD ? 'D' : 'ORDINARIO';
  if (valore > 0 && sottoE && valore > p.sogliaModelloE * 0.9) {
    avvisi.push('Le entrate sono vicine alla soglia di 60.000 €: tienine conto per il prossimo esercizio.');
  }
  return { entrate, valutazioni, consigliato, avvisi };
}

/** Avviso (non bloccante) se il modello scelto non risulta ammesso. */
export function avvisoScelta(esito: EsitoAmmissibilita, scelto: 'D' | 'E'): string | null {
  const v = esito.valutazioni.find((x) => x.modello === scelto);
  if (!v || v.ammesso) return null;
  return `Attenzione: in base ai dati, il ${v.nome.split(' –')[0]} non sembra utilizzabile da questo ente. ${v.motivi.join(' ')} Puoi comunque generarlo, ma verifica con un professionista.`;
}
