// SPDX-License-Identifier: EUPL-1.2
/**
 * Contributo del 5 per mille agli enti del Terzo settore (D.Lgs. 111/2017; DPCM 23 luglio 2020;
 * Ministero del Lavoro D.D. 488/2021 – Mod. A e Mod. B – e D.D. 396/2022 – piattaforma per importi
 * ≥ 20.000 €). Testi e citazioni in docs/normativa/ESTRATTO-5x1000-raccolte.md.
 */

/** Sotto questa soglia: Mod. A/B da redigere e conservare; da questa soglia in su: piattaforma ministeriale. */
export const SOGLIA_TRASMISSIONE_5X1000 = 20_000_00;

export const TERMINI_5X1000 = {
  /** Redazione di rendiconto e relazione entro un anno dalla ricezione (art. 8 c.1 D.Lgs. 111/2017; art. 16 c.1 DPCM). */
  mesiRedazione: 12,
  /** Trasmissione entro i 30 giorni successivi, solo se l'importo è ≥ 20.000 € (art. 16 c.2-3 DPCM). */
  giorniTrasmissione: 30,
  /** Pubblicazione sul sito entro 30 giorni dalla scadenza della trasmissione (art. 8 c.2 D.Lgs. 111/2017; art. 16 c.5 DPCM). */
  giorniPubblicazione: 30,
  /** Comunicazione del link della pubblicazione entro 7 giorni (art. 16 c.5 DPCM; manuale piattaforma). */
  giorniComunicazioneLink: 7,
  /** Le somme accantonate vanno spese e rendicontate (Mod. B) entro 36 mesi dalla percezione (Mod. A, nota voce 5). */
  mesiAccantonamento: 36,
  /** Conservazione di rendiconto, relazione e giustificativi (art. 16 c.3 DPCM). */
  anniConservazione: 10,
} as const;

export const TITOLO_MOD_A =
  'MODELLO DI RENDICONTO RELATIVO AL CONTRIBUTO 5 PER MILLE DESTINATO AGLI ENTI DEL TERZO SETTORE (Mod. A)';
export const TITOLO_MOD_B =
  "MODELLO DI RENDICONTO DELL'ACCANTONAMENTO RELATIVO AL CONTRIBUTO 5 PER MILLE DESTINATO AGLI ENTI DEL TERZO SETTORE (Mod. B)";

export interface Voce5x1000 {
  codice: string;
  etichetta: string;
  nota?: string;
  /** Voce di raggruppamento (la 4 ha le sottovoci 4.1–4.5 e non riceve importi propri). */
  gruppo?: boolean;
}

export const VOCI_5X1000: Voce5x1000[] = [
  {
    codice: '1',
    etichetta: 'Risorse umane',
    nota: 'compensi per personale; rimborsi spesa a favore di volontari e/o del personale',
  },
  {
    codice: '2',
    etichetta: 'Spese di funzionamento',
    nota: 'spese di acqua, gas, elettricità, pulizia; materiale di cancelleria; spese per affitto delle sedi; ecc.',
  },
  {
    codice: '3',
    etichetta: 'Spese per acquisto beni e servizi',
    nota: "acquisto e/o noleggio apparecchiature informatiche; acquisto beni immobili; prestazioni eseguite da soggetti esterni all'ente; affitto locali per eventi; ecc.",
  },
  { codice: '4', etichetta: "Spese per attività di interesse generale dell'ente", gruppo: true },
  { codice: '4.1', etichetta: 'Acquisto di beni o servizi strumentali oggetto di donazione' },
  {
    codice: '4.2',
    etichetta: 'Erogazioni a proprie articolazioni territoriali e a soggetti collegati o affiliati',
  },
  { codice: '4.3', etichetta: 'Erogazioni ad enti terzi' },
  { codice: '4.4', etichetta: 'Erogazioni a persone fisiche' },
  { codice: '4.5', etichetta: 'Altre spese per attività di interesse generale' },
];

export const VOCI_5X1000_SPESA = VOCI_5X1000.filter((v) => !v.gruppo);

/** Testi ufficiali del Mod. A (riquadro e dichiarazioni). */
export const TESTI_MOD_A = {
  voceAccantonamento: 'Accantonamento',
  notaAccantonamento:
    "è possibile accantonare in tutto o in parte l'importo percepito, fermo restando per il soggetto beneficiario l'obbligo di specificare nella relazione allegata al presente documento le finalità dell'accantonamento. Il soggetto beneficiario è tenuto ad utilizzare le somme accantonate e ad inviare il modello relativo all'accantonamento entro 36 mesi dalla percezione del contributo",
  riquadro:
    "I soggetti beneficiari sono tenuti a redigere, oltre al presente modello di rendiconto, una relazione che illustri in maniera esaustiva l'utilizzo del contributo percepito e un elenco dei giustificativi di spesa. Si rammenta che i giustificativi di spesa non dovranno essere trasmessi, bensì conservati presso la sede dell'ente ed esibiti qualora il Ministero ne faccia richiesta.",
  dichiarazioneIntro: 'Il rappresentante legale, con la sottoscrizione del presente rendiconto:',
  dichiarazioni: [
    'Dichiara che le spese inserite non siano già state imputate ad altri contributi pubblici o privati (c.d. divieto di doppio finanziamento a valere sulla stessa spesa), se non per la parte residua;',
    "Attesta l'autenticità delle informazioni contenute nel presente documento e la loro integrale rispondenza con quanto riportato nelle scritture contabili dell'organizzazione, consapevole che, ai sensi degli articoli 47 e 76 del d.P.R. n. 445/2000, chiunque rilasci dichiarazioni mendaci, formi atti falsi ovvero ne faccia uso è punito ai sensi del codice penale e dalle leggi speciali in materia.",
  ],
  allegati:
    "Il rendiconto va firmato dal legale rappresentante e conservato insieme alla relazione illustrativa, alla copia del documento di identità del legale rappresentante e all'elenco dei giustificativi di spesa.",
} as const;

/** Colonne dell'elenco dei giustificativi (format ministeriale). */
export const COLONNE_GIUSTIFICATIVI = [
  'Voce di spesa',
  'Data di pagamento',
  'Importo imputato al 5x1000',
  'Breve descrizione',
] as const;
