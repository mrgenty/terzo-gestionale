// SPDX-License-Identifier: EUPL-1.2
/**
 * Annualità del 5 per mille: utilizzo delle somme, accantonamento, scadenze e controlli.
 * Le spese sono i movimenti di prima nota attribuiti all'annualità (nessuna contabilità parallela).
 */
import { SOGLIA_TRASMISSIONE_5X1000, TERMINI_5X1000, VOCI_5X1000_SPESA } from './config/cinquePerMille';
import { aggiungiGiorni, aggiungiMesi, formatData, type DataISO } from './date';
import { formatEuro, type Centesimi } from './money';

export interface AnnualitaCinquePerMille {
  id: number;
  annoFinanziario: number;
  dataPercezione: DataISO | null;
  importo: Centesimi;
  movimentoId: number | null;
  accantonato: Centesimi;
  deliberaAccantonamento: string | null;
  finalitaAccantonamento: string | null;
  /** Relazione illustrativa: presentazione dell'ente e testo per ciascuna voce di spesa. */
  relazione: { presentazione?: string; attivita?: string; voci?: Record<string, string> };
  redattoIl: DataISO | null;
  trasmessoIl: DataISO | null;
  pubblicatoIl: DataISO | null;
  comunicatoIl: DataISO | null;
  note: string | null;
}

export interface SpesaImputata {
  movimentoId: number;
  data: DataISO;
  descrizione: string;
  importo: Centesimi;
  voce: string | null;
  daAccantonamento: boolean;
}

export interface Situazione5x1000 {
  perVoce: Record<string, Centesimi>;
  perVoceAccantonamento: Record<string, Centesimi>;
  speseDirette: Centesimi;
  speseDaAccantonamento: Centesimi;
  /** Totale del Mod. A = spese dirette + accantonamento: deve coincidere con l'importo percepito. */
  totaleModA: Centesimi;
  /** Somme ancora da impiegare o accantonare. */
  daImpiegare: Centesimi;
  /** Somme accantonate non ancora spese. */
  accantonamentoResiduo: Centesimi;
  modalita: 'modelli' | 'piattaforma';
}

export function situazione5x1000(
  a: Pick<AnnualitaCinquePerMille, 'importo' | 'accantonato'>,
  spese: readonly SpesaImputata[],
): Situazione5x1000 {
  const vuoto = () =>
    Object.fromEntries(VOCI_5X1000_SPESA.map((v) => [v.codice, 0])) as Record<string, Centesimi>;
  const perVoce = vuoto();
  const perVoceAccantonamento = vuoto();
  let speseDirette = 0;
  let speseDaAccantonamento = 0;
  for (const s of spese) {
    const voce = s.voce && s.voce in perVoce ? s.voce : '4.5';
    if (s.daAccantonamento) {
      perVoceAccantonamento[voce] += s.importo;
      speseDaAccantonamento += s.importo;
    } else {
      perVoce[voce] += s.importo;
      speseDirette += s.importo;
    }
  }
  return {
    perVoce,
    perVoceAccantonamento,
    speseDirette,
    speseDaAccantonamento,
    totaleModA: speseDirette + a.accantonato,
    daImpiegare: a.importo - speseDirette - a.accantonato,
    accantonamentoResiduo: a.accantonato - speseDaAccantonamento,
    modalita: a.importo >= SOGLIA_TRASMISSIONE_5X1000 ? 'piattaforma' : 'modelli',
  };
}

export interface Adempimento {
  chiave: string;
  titolo: string;
  descrizione: string;
  data: DataISO;
  fatto: boolean;
  /** Obbligatorio per questa annualità (dipende dall'importo e dall'accantonamento). */
  obbligatorio: boolean;
}

/** Scadenze dell'annualità a partire dalla data di percezione (art. 8 D.Lgs. 111/2017; art. 16 DPCM 23/7/2020). */
export function adempimenti5x1000(a: AnnualitaCinquePerMille): Adempimento[] {
  if (!a.dataPercezione) return [];
  const sopraSoglia = a.importo >= SOGLIA_TRASMISSIONE_5X1000;
  const redazione = aggiungiMesi(a.dataPercezione, TERMINI_5X1000.mesiRedazione);
  const trasmissione = aggiungiGiorni(redazione, TERMINI_5X1000.giorniTrasmissione);
  const pubblicazione = aggiungiGiorni(trasmissione, TERMINI_5X1000.giorniPubblicazione);
  const out: Adempimento[] = [
    {
      chiave: `5xmille-${a.annoFinanziario}-redazione`,
      titolo: `5 per mille ${a.annoFinanziario}: rendiconto e relazione`,
      descrizione: sopraSoglia
        ? 'Redigere rendiconto e relazione illustrativa sulla piattaforma del Ministero del Lavoro (importo pari o superiore a 20.000 €).'
        : 'Redigere il rendiconto (Mod. A) con relazione illustrativa ed elenco dei giustificativi, e conservarli per 10 anni (importo inferiore a 20.000 €: si inviano solo su richiesta).',
      data: redazione,
      fatto: !!a.redattoIl,
      obbligatorio: true,
    },
  ];
  if (sopraSoglia) {
    out.push(
      {
        chiave: `5xmille-${a.annoFinanziario}-trasmissione`,
        titolo: `5 per mille ${a.annoFinanziario}: trasmissione al Ministero`,
        descrizione:
          'Trasmettere rendiconto e relazione tramite la piattaforma ministeriale entro 30 giorni dal termine di redazione.',
        data: trasmissione,
        fatto: !!a.trasmessoIl,
        obbligatorio: true,
      },
      {
        chiave: `5xmille-${a.annoFinanziario}-pubblicazione`,
        titolo: `5 per mille ${a.annoFinanziario}: pubblicazione sul sito`,
        descrizione:
          "Pubblicare sul sito dell'ente gli importi percepiti e il rendiconto, poi comunicare il link al Ministero entro 7 giorni.",
        data: pubblicazione,
        fatto: !!a.pubblicatoIl,
        obbligatorio: true,
      },
    );
  }
  if (a.accantonato > 0) {
    out.push({
      chiave: `5xmille-${a.annoFinanziario}-accantonamento`,
      titolo: `5 per mille ${a.annoFinanziario}: rendiconto dell'accantonamento`,
      descrizione: sopraSoglia
        ? 'Utilizzare le somme accantonate e rendicontarle sulla piattaforma entro 36 mesi dalla percezione.'
        : 'Utilizzare le somme accantonate e redigere il Mod. B entro 36 mesi dalla percezione.',
      data: aggiungiMesi(a.dataPercezione, TERMINI_5X1000.mesiAccantonamento),
      fatto: false,
      obbligatorio: true,
    });
  }
  return out;
}

export interface Controllo5x1000 {
  gravita: 'bloccante' | 'avviso';
  messaggio: string;
}

/** Coerenza dell'annualità con la contabilità e con i modelli ministeriali. */
export function controlli5x1000(
  a: AnnualitaCinquePerMille,
  s: Situazione5x1000,
  incasso: { importo: Centesimi; data: DataISO; voceD: string | null } | null,
  oggi: DataISO,
): Controllo5x1000[] {
  const out: Controllo5x1000[] = [];
  const anno = a.annoFinanziario;
  if (!incasso) {
    out.push({
      gravita: 'avviso',
      messaggio: `5 per mille ${anno}: collega il movimento di incasso registrato in prima nota.`,
    });
  } else {
    if (incasso.importo !== a.importo) {
      out.push({
        gravita: 'bloccante',
        messaggio: `5 per mille ${anno}: l'importo percepito (${formatEuro(a.importo)}) non coincide con il movimento di incasso (${formatEuro(incasso.importo)}).`,
      });
    }
    if (a.dataPercezione && incasso.data !== a.dataPercezione) {
      out.push({
        gravita: 'avviso',
        messaggio: `5 per mille ${anno}: la data di percezione è diversa dalla data del movimento di incasso.`,
      });
    }
    if (incasso.voceD !== 'EA5') {
      out.push({
        gravita: 'avviso',
        messaggio: `5 per mille ${anno}: l'incasso non è classificato nella voce A.5 «Entrate del 5 per mille».`,
      });
    }
  }
  if (s.daImpiegare < 0) {
    out.push({
      gravita: 'bloccante',
      messaggio: `5 per mille ${anno}: spese e accantonamento superano l'importo percepito di ${formatEuro(-s.daImpiegare)}.`,
    });
  }
  if (s.accantonamentoResiduo < 0) {
    out.push({
      gravita: 'bloccante',
      messaggio: `5 per mille ${anno}: le spese pagate con l'accantonamento superano la somma accantonata di ${formatEuro(-s.accantonamentoResiduo)}.`,
    });
  }
  if (a.accantonato > 0 && !a.finalitaAccantonamento?.trim()) {
    out.push({
      gravita: 'avviso',
      messaggio: `5 per mille ${anno}: indica le finalità dell'accantonamento (vanno nella relazione).`,
    });
  }
  if (a.accantonato > 0 && !a.deliberaAccantonamento?.trim()) {
    out.push({
      gravita: 'avviso',
      messaggio: `5 per mille ${anno}: indica la delibera dell'organo competente che ha deciso l'accantonamento (le linee guida la richiedono).`,
    });
  }
  if (a.dataPercezione) {
    const scadenza = aggiungiMesi(a.dataPercezione, TERMINI_5X1000.mesiRedazione);
    if (s.daImpiegare > 0 && oggi > scadenza) {
      out.push({
        gravita: 'avviso',
        messaggio: `5 per mille ${anno}: al ${formatData(scadenza)} restano ${formatEuro(s.daImpiegare)} né spesi né accantonati.`,
      });
    }
    if (!a.redattoIl && oggi > scadenza) {
      out.push({
        gravita: 'avviso',
        messaggio: `5 per mille ${anno}: il termine per redigere il rendiconto (${formatData(scadenza)}) è passato.`,
      });
    }
  } else {
    out.push({
      gravita: 'avviso',
      messaggio: `5 per mille ${anno}: manca la data di percezione, da cui decorrono le scadenze.`,
    });
  }
  return out;
}
