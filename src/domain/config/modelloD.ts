// SPDX-License-Identifier: EUPL-1.2
/**
 * Schema del Mod. D – Rendiconto per cassa (DM 5/3/2020, Allegato 1, G.U. n. 102/2020 pagg. 13-14).
 * Diciture verificate riga per riga sul PDF ufficiale. In caso di differenze vale il PDF.
 *
 * Ogni voce ha un codice stabile usato dalle mappature delle categorie (tabella `categorie.voce_d`).
 */

export type Lato = 'uscite' | 'entrate';
export type CodiceSezione = 'A' | 'B' | 'C' | 'D' | 'E' | 'INV';

export interface VoceD {
  codice: string;
  lato: Lato;
  /** 'IMP' per le due voci Imposte, che non appartengono a una sezione numerata. */
  sezione: CodiceSezione | 'IMP';
  numero: number;
  etichetta: string;
}

export interface SezioneD {
  codice: CodiceSezione;
  titoloUscite: string;
  titoloEntrate: string;
  /** Riga "Avanzo/disavanzo ..." sul lato entrate (assente per la sezione E e per INV). */
  avanzo?: string;
  uscite: string[];
  entrate: string[];
}

export const SEZIONI_GESTIONE: SezioneD[] = [
  {
    codice: 'A',
    titoloUscite: 'A) Uscite da attività di interesse generale',
    titoloEntrate: 'A) Entrate da attività di interesse generale',
    avanzo: 'Avanzo/disavanzo attività di interesse generale',
    uscite: [
      'Materie prime, sussidiarie, di consumo e di merci',
      'Servizi',
      'Godimento beni di terzi',
      'Personale',
      'Uscite diverse di gestione',
    ],
    entrate: [
      'Entrate da quote associative e apporti dei fondatori',
      'Entrate dagli associati per attività mutuali',
      'Entrate per prestazioni e cessioni ad associati e fondatori',
      'Erogazioni liberali',
      'Entrate del 5 per mille',
      'Contributi da soggetti privati',
      'Entrate per prestazioni e cessioni a terzi',
      'Contributi da enti pubblici',
      'Entrate da contratti con enti pubblici',
      'Altre entrate',
    ],
  },
  {
    codice: 'B',
    titoloUscite: 'B) Uscite da attività diverse',
    titoloEntrate: 'B) Entrate da attività diverse',
    avanzo: 'Avanzo/disavanzo attività diverse',
    uscite: [
      'Materie prime, sussidiarie, di consumo e di merci',
      'Servizi',
      'Godimento beni di terzi',
      'Personale',
      'Uscite diverse di gestione',
    ],
    entrate: [
      'Entrate per prestazioni e cessioni ad associati e fondatori',
      'Contributi da soggetti privati',
      'Entrate per prestazioni e cessioni a terzi',
      'Contributi da enti pubblici',
      'Entrate da contratti con enti pubblici',
      'Altre entrate',
    ],
  },
  {
    codice: 'C',
    titoloUscite: 'C) Uscite da attività di raccolta fondi',
    titoloEntrate: 'C) Entrate da attività di raccolta fondi',
    avanzo: 'Avanzo/disavanzo attività di raccolta fondi',
    uscite: ['Uscite per raccolte fondi abituali', 'Uscite per raccolte fondi occasionali', 'Altre uscite'],
    entrate: ['Entrate da raccolte fondi abituali', 'Entrate da raccolte fondi occasionali', 'Altre entrate'],
  },
  {
    codice: 'D',
    titoloUscite: 'D) Uscite da attività finanziarie e patrimoniali',
    titoloEntrate: 'D) Entrate da attività finanziarie e patrimoniali',
    avanzo: 'Avanzo/disavanzo attività finanziarie e patrimoniali',
    uscite: [
      'Su rapporti bancari',
      'Su investimenti finanziari',
      'Su patrimonio edilizio',
      'Su altri beni patrimoniali',
      'Altre uscite',
    ],
    entrate: [
      'Da rapporti bancari',
      'Da altri investimenti finanziari',
      'Da patrimonio edilizio',
      'Da altri beni patrimoniali',
      'Altre entrate',
    ],
  },
  {
    codice: 'E',
    titoloUscite: 'E) Uscite di supporto generale',
    titoloEntrate: 'E) Entrate di supporto generale',
    uscite: [
      'Materie prime, sussidiarie, di consumo e di merci',
      'Servizi',
      'Godimento beni di terzi',
      'Personale',
      'Altre uscite',
    ],
    entrate: ['Entrate da distacco del personale', 'Altre entrate di supporto generale'],
  },
];

export const SEZIONE_INVESTIMENTI: SezioneD = {
  codice: 'INV',
  titoloUscite: 'Uscite da investimenti in immobilizzazioni o da deflussi di capitale di terzi',
  titoloEntrate: 'Entrate da disinvestimenti in immobilizzazioni o da flussi di capitale di terzi',
  uscite: [
    'Investimenti in immobilizzazioni inerenti alle attività di interesse generale',
    'Investimenti in immobilizzazioni inerenti alle attività diverse',
    'Investimenti in attività finanziarie e patrimoniali',
    'Rimborso di finanziamenti per quota capitale e di prestiti',
  ],
  entrate: [
    'Disinvestimenti di immobilizzazioni inerenti alle attività di interesse generale',
    'Disinvestimenti di immobilizzazioni inerenti alle attività diverse',
    'Disinvestimenti di attività finanziarie e patrimoniali',
    'Ricevimento di finanziamenti e di prestiti',
  ],
};

/** Codici delle voci "Imposte" (compaiono due volte nello schema). */
export const VOCE_IMPOSTE_GESTIONE = 'IMP';
export const VOCE_IMPOSTE_INVESTIMENTI = 'IMP_INV';

export const ETICHETTE_D = {
  intestazione: 'MOD. D',
  titolo: 'RENDICONTO PER CASSA',
  sottotitolo: 'Il rendiconto per cassa deve essere redatto in conformità al seguente schema',
  totale: 'Totale',
  totaleUsciteGestione: 'Totale uscite della gestione',
  totaleEntrateGestione: 'Totale entrate della gestione',
  avanzoPrimaImposte: "Avanzo/disavanzo d'esercizio prima delle imposte",
  imposte: 'Imposte',
  // (sic) con la virgola dopo "patrimoniali", come nel PDF ufficiale del Mod. D
  avanzoPrimaInvestimentiTabella:
    "Avanzo/disavanzo d'esercizio prima di investimenti e disinvestimenti patrimoniali, e finanziamenti",
  avanzoPrimaInvestimenti:
    "Avanzo/disavanzo d'esercizio prima di investimenti e disinvestimenti patrimoniali e finanziamenti",
  avanzoInvestimenti:
    'Avanzo/disavanzo da entrate e uscite per investimenti e disinvestimenti patrimoniali e finanziamenti',
  avanzoComplessivo: 'Avanzo/disavanzo complessivo',
  cassaEBanca: 'Cassa e banca',
  cassa: 'Cassa',
  depositi: 'Depositi bancari e postali',
  figurativiTitolo: 'Costi e proventi figurativi',
  costiFigurativi: 'Costi figurativi',
  proventiFigurativi: 'Proventi figurativi',
  figurativiVoci: ['1) da attività di interesse generale', '2) da attività diverse'],
  notaFigurativi:
    'Costi e proventi figurativi: inserimento facoltativo. Quanto esposto nel presente prospetto non deve essere stato inserito nel rendiconto per cassa.',
  // riquadri in calce al Mod. D (DM 5/3/2020, All. 1; testo identico nel Mod. E)
  annotazione13Titolo: "ANNOTAZIONE PREVISTA DALL'ARTICOLO 13, COMMA 6 DEL D.LGS. 117/2017 E S.M.I.",
  annotazione13Testo:
    "L'ente deve documentare il carattere secondario e strumentale delle attività di cui all'articolo 6 del d.lgs 117/2017 e s.m.i.",
  rendiconto48Titolo: "RENDICONTO PREVISTO DALL'ARTICOLO 48, COMMA 3 DEL D.LGS. 117/2017 E S.M.I.",
  rendiconto48Testo:
    "L'ente deve inserire un rendiconto specifico, dal quale devono risultare, anche a mezzo di una relazione illustrativa, in modo chiaro e trasparente, anche le entrate e le spese relative a ciascuna delle celebrazioni, ricorrenze o campagne di sensibilizzazione effettuate occasionalmente di cui all'articolo 79, comma 4, lettera a) del d.lgs. 117/2017 e s.m.i., ai sensi dell'art. 87, comma 6 dello stesso.",
  colonnaCorrente: 'Es.t',
  colonnaPrecedente: 'Es.t-1',
} as const;

export const codiceVoce = (lato: Lato, sezione: CodiceSezione, numero: number) =>
  `${lato === 'uscite' ? 'U' : 'E'}${sezione}${numero}`;

/** Elenco piatto di tutte le voci mappabili del Mod. D (incluse le due voci Imposte). */
export const VOCI_D: VoceD[] = (() => {
  const out: VoceD[] = [];
  for (const s of [...SEZIONI_GESTIONE, SEZIONE_INVESTIMENTI]) {
    s.uscite.forEach((etichetta, i) =>
      out.push({
        codice: codiceVoce('uscite', s.codice, i + 1),
        lato: 'uscite',
        sezione: s.codice,
        numero: i + 1,
        etichetta,
      }),
    );
    s.entrate.forEach((etichetta, i) =>
      out.push({
        codice: codiceVoce('entrate', s.codice, i + 1),
        lato: 'entrate',
        sezione: s.codice,
        numero: i + 1,
        etichetta,
      }),
    );
  }
  out.push({
    codice: VOCE_IMPOSTE_GESTIONE,
    lato: 'uscite',
    sezione: 'IMP',
    numero: 0,
    etichetta: 'Imposte (gestione)',
  });
  out.push({
    codice: VOCE_IMPOSTE_INVESTIMENTI,
    lato: 'uscite',
    sezione: 'IMP',
    numero: 0,
    etichetta: 'Imposte (investimenti e disinvestimenti)',
  });
  return out;
})();

export const VOCI_D_PER_CODICE = new Map(VOCI_D.map((v) => [v.codice, v]));

export const TITOLI_SEZIONE_BREVI: Record<CodiceSezione, string> = {
  A: 'Attività di interesse generale',
  B: 'Attività diverse',
  C: 'Raccolta fondi',
  D: 'Attività finanziarie e patrimoniali',
  E: 'Supporto generale',
  INV: 'Investimenti, disinvestimenti e finanziamenti',
};

/** Descrizione leggibile di una voce, es. "A.2 Servizi (uscite – attività di interesse generale)". */
export function descriviVoce(codice: string): string {
  const v = VOCI_D_PER_CODICE.get(codice);
  if (!v) return 'Voce sconosciuta';
  if (v.numero === 0) return v.etichetta;
  const sez = v.sezione === 'INV' ? (v.lato === 'uscite' ? 'Investimenti' : 'Disinvestimenti') : v.sezione;
  return `${sez}.${v.numero} ${v.etichetta}`;
}

/** Codici delle figurative (prospetto facoltativo). */
export const VOCI_FIGURATIVE = ['CF1', 'CF2', 'PF1', 'PF2'] as const;
export type VoceFigurativa = (typeof VOCI_FIGURATIVE)[number];
