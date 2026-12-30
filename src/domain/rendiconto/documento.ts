// SPDX-License-Identifier: EUPL-1.2
/**
 * Struttura "impaginabile" dei rendiconti: righe e tabelle come nello schema ministeriale.
 * La stessa struttura alimenta l'anteprima a schermo, il PDF e l'Excel, così i tre coincidono.
 */
import {
  ETICHETTE_D,
  SEZIONI_GESTIONE,
  SEZIONE_INVESTIMENTI,
  VOCE_IMPOSTE_GESTIONE,
  VOCE_IMPOSTE_INVESTIMENTI,
  codiceVoce,
  type SezioneD,
} from '../config/modelloD';
import { ETICHETTE_E, RIGHE_GESTIONE_E, RIGA_INVESTIMENTI_E } from '../config/modelloE';
import { nomeEsercizio } from '../esercizi';
import type { Centesimi } from '../money';
import type { Esercizio } from '../types';
import { aggregaModelloE, type ColonnaModelloE, type ColonnaRendiconto } from './calcolo';

export type StileRiga = 'titolo' | 'voce' | 'totale' | 'avanzo' | 'totaleGenerale' | 'vuota';

export interface Riga {
  etichetta: string;
  /** null = cella vuota (righe di titolo); per le righe con valore si usa sempre un numero. */
  t: Centesimi | null;
  t1: Centesimi | null;
  stile: StileRiga;
  /** Codici voce Mod. D che compongono la riga (per mostrare i movimenti al clic). */
  voci?: string[];
  /** Etichetta allineata a destra (righe Totale/Avanzo nello schema ufficiale). */
  destra?: boolean;
}

export interface TabellaDoppia {
  tipo: 'doppia';
  intestazioneSx: string;
  intestazioneDx: string;
  righe: [Riga | null, Riga | null][];
}

export interface TabellaSingola {
  tipo: 'singola';
  intestazione: string;
  righe: Riga[];
}

export type Tabella = TabellaDoppia | TabellaSingola;

export interface DocumentoRendiconto {
  modello: 'D' | 'E';
  intestazione: string;
  titolo: string;
  sottotitolo: string;
  colonne: [string, string];
  tabelle: Tabella[];
  titoloFigurativi: string;
  figurativi: TabellaDoppia;
  notaFigurativi: string;
  sezioniTesto: { titolo: string; testo: string }[];
  /** true se c'è una colonna dell'esercizio precedente. */
  conPrecedente: boolean;
  /** Provvisorio finché l'esercizio non è chiuso senza anomalie bloccanti. */
  stato?: 'provvisorio' | 'definitivo';
}

type Periodo = Pick<Esercizio, 'dataInizio' | 'dataFine'>;

/**
 * Intestazioni delle colonne con l'anno al posto di "t" e "t-1" dello schema ministeriale.
 * Senza un esercizio precedente registrato, la seconda colonna (vuota) indica l'anno prima.
 */
export function colonneEsercizi(corrente: Periodo, precedente: Periodo | null): [string, string] {
  const nome = nomeEsercizio(corrente.dataInizio, corrente.dataFine);
  const prima = precedente
    ? nomeEsercizio(precedente.dataInizio, precedente.dataFine)
    : nome.replace(/\d{4}/g, (anno) => String(Number(anno) - 1));
  return [`Es. ${nome}`, `Es. ${prima}`];
}

const val = (c: ColonnaRendiconto | null, f: (c: ColonnaRendiconto) => Centesimi) => (c ? f(c) : null);
const valE = (c: ColonnaModelloE | null, f: (c: ColonnaModelloE) => Centesimi) => (c ? f(c) : null);

function riga(
  etichetta: string,
  t: Centesimi | null,
  t1: Centesimi | null,
  stile: StileRiga,
  extra: Partial<Riga> = {},
): Riga {
  return { etichetta, t, t1, stile, ...extra };
}

function righeSezioneD(s: SezioneD, cor: ColonnaRendiconto, prec: ColonnaRendiconto | null) {
  const sx: (Riga | null)[] = [riga(s.titoloUscite, null, null, 'titolo')];
  const dx: (Riga | null)[] = [riga(s.titoloEntrate, null, null, 'titolo')];
  s.uscite.forEach((e, i) => {
    const cod = codiceVoce('uscite', s.codice, i + 1);
    sx.push(
      riga(
        `${i + 1}) ${e}`,
        cor.perVoce[cod] ?? 0,
        val(prec, (p) => p.perVoce[cod] ?? 0),
        'voce',
        { voci: [cod] },
      ),
    );
  });
  s.entrate.forEach((e, i) => {
    const cod = codiceVoce('entrate', s.codice, i + 1);
    dx.push(
      riga(
        `${i + 1}) ${e}`,
        cor.perVoce[cod] ?? 0,
        val(prec, (p) => p.perVoce[cod] ?? 0),
        'voce',
        { voci: [cod] },
      ),
    );
  });
  while (sx.length < dx.length) sx.push(null);
  while (dx.length < sx.length) dx.push(null);
  const codU = s.uscite.map((_e, i) => codiceVoce('uscite', s.codice, i + 1));
  const codE = s.entrate.map((_e, i) => codiceVoce('entrate', s.codice, i + 1));
  sx.push(
    riga(
      ETICHETTE_D.totale,
      cor.sezioni[s.codice].uscite,
      val(prec, (p) => p.sezioni[s.codice].uscite),
      'totale',
      { destra: true, voci: codU },
    ),
  );
  dx.push(
    riga(
      ETICHETTE_D.totale,
      cor.sezioni[s.codice].entrate,
      val(prec, (p) => p.sezioni[s.codice].entrate),
      'totale',
      { destra: true, voci: codE },
    ),
  );
  if (s.avanzo) {
    sx.push(null);
    dx.push(
      riga(
        s.avanzo,
        cor.sezioni[s.codice].avanzo,
        val(prec, (p) => p.sezioni[s.codice].avanzo),
        'avanzo',
        { destra: true },
      ),
    );
  }
  return sx.map((r, i) => [r, dx[i]] as [Riga | null, Riga | null]);
}

function tabellaFigurativi(
  f: ColonnaRendiconto['figurativi'],
  p: ColonnaRendiconto['figurativi'] | null,
  etichette: { costiFigurativi: string; proventiFigurativi: string; figurativiVoci: readonly string[] },
): TabellaDoppia {
  return {
    tipo: 'doppia',
    intestazioneSx: etichette.costiFigurativi,
    intestazioneDx: etichette.proventiFigurativi,
    righe: [
      [
        riga(etichette.figurativiVoci[0], f.CF1, p?.CF1 ?? null, 'voce'),
        riga(etichette.figurativiVoci[0], f.PF1, p?.PF1 ?? null, 'voce'),
      ],
      [
        riga(etichette.figurativiVoci[1], f.CF2, p?.CF2 ?? null, 'voce'),
        riga(etichette.figurativiVoci[1], f.PF2, p?.PF2 ?? null, 'voce'),
      ],
      [
        riga('Totale', f.costi, p?.costi ?? null, 'totale', { destra: true }),
        riga('Totale', f.proventi, p?.proventi ?? null, 'totale', { destra: true }),
      ],
    ],
  };
}

export function documentoModelloD(
  cor: ColonnaRendiconto,
  prec: ColonnaRendiconto | null,
  colonne?: [string, string],
): DocumentoRendiconto {
  const L = ETICHETTE_D;
  const gestione: [Riga | null, Riga | null][] = [];
  for (const s of SEZIONI_GESTIONE) gestione.push(...righeSezioneD(s, cor, prec));
  gestione.push([
    riga(
      L.totaleUsciteGestione,
      cor.totaleUsciteGestione,
      val(prec, (p) => p.totaleUsciteGestione),
      'totaleGenerale',
      { destra: true },
    ),
    riga(
      L.totaleEntrateGestione,
      cor.totaleEntrateGestione,
      val(prec, (p) => p.totaleEntrateGestione),
      'totaleGenerale',
      { destra: true },
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.avanzoPrimaImposte,
      cor.avanzoPrimaImposte,
      val(prec, (p) => p.avanzoPrimaImposte),
      'avanzo',
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.imposte,
      cor.imposte,
      val(prec, (p) => p.imposte),
      'voce',
      { destra: true, voci: [VOCE_IMPOSTE_GESTIONE] },
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.avanzoPrimaInvestimentiTabella,
      cor.avanzoPrimaInvestimenti,
      val(prec, (p) => p.avanzoPrimaInvestimenti),
      'avanzo',
      { destra: true },
    ),
  ]);

  const inv = SEZIONE_INVESTIMENTI;
  const invRighe: [Riga | null, Riga | null][] = [];
  inv.uscite.forEach((e, i) => {
    const cu = codiceVoce('uscite', 'INV', i + 1);
    const ce = codiceVoce('entrate', 'INV', i + 1);
    invRighe.push([
      riga(
        `${i + 1}) ${e}`,
        cor.perVoce[cu] ?? 0,
        val(prec, (p) => p.perVoce[cu] ?? 0),
        'voce',
        { voci: [cu] },
      ),
      riga(
        `${i + 1}) ${inv.entrate[i]}`,
        cor.perVoce[ce] ?? 0,
        val(prec, (p) => p.perVoce[ce] ?? 0),
        'voce',
        { voci: [ce] },
      ),
    ]);
  });
  invRighe.push([
    riga(
      L.totale,
      cor.totaleInvestimenti,
      val(prec, (p) => p.totaleInvestimenti),
      'totale',
      { destra: true },
    ),
    riga(
      L.totale,
      cor.totaleDisinvestimenti,
      val(prec, (p) => p.totaleDisinvestimenti),
      'totale',
      { destra: true },
    ),
  ]);
  invRighe.push([
    null,
    riga(
      L.imposte,
      cor.impostePatrimoniali,
      val(prec, (p) => p.impostePatrimoniali),
      'voce',
      { destra: true, voci: [VOCE_IMPOSTE_INVESTIMENTI] },
    ),
  ]);
  invRighe.push([
    null,
    riga(
      L.avanzoInvestimenti,
      cor.avanzoInvestimenti,
      val(prec, (p) => p.avanzoInvestimenti),
      'avanzo',
      { destra: true },
    ),
  ]);

  return {
    modello: 'D',
    intestazione: L.intestazione,
    titolo: L.titolo,
    sottotitolo: L.sottotitolo,
    colonne: colonne ?? [L.colonnaCorrente, L.colonnaPrecedente],
    conPrecedente: prec != null,
    tabelle: [
      { tipo: 'doppia', intestazioneSx: 'USCITE', intestazioneDx: 'ENTRATE', righe: gestione },
      // nel Mod. D i titoli della tabella investimenti fanno da intestazione delle colonne
      {
        tipo: 'doppia',
        intestazioneSx: inv.titoloUscite,
        intestazioneDx: inv.titoloEntrate,
        righe: invRighe,
      },
      riepilogo(cor, prec, L),
      cassaBanca(cor, prec, L),
    ],
    titoloFigurativi: L.figurativiTitolo,
    figurativi: tabellaFigurativi(cor.figurativi, prec?.figurativi ?? null, L),
    notaFigurativi: L.notaFigurativi,
    sezioniTesto: [
      { titolo: L.annotazione13Titolo, testo: L.annotazione13Testo },
      { titolo: L.rendiconto48Titolo, testo: L.rendiconto48Testo },
    ],
  };
}

type EtichetteComuni = {
  avanzoPrimaInvestimenti: string;
  avanzoInvestimenti: string;
  avanzoComplessivo: string;
  cassaEBanca: string;
  cassa: string;
  depositi: string;
};
type ColonnaComune = Pick<
  ColonnaRendiconto,
  | 'avanzoPrimaInvestimenti'
  | 'avanzoInvestimenti'
  | 'avanzoComplessivo'
  | 'cassaEBanca'
  | 'cassa'
  | 'depositi'
>;

function riepilogo(cor: ColonnaComune, prec: ColonnaComune | null, L: EtichetteComuni): TabellaSingola {
  return {
    tipo: 'singola',
    intestazione: '',
    righe: [
      riga(
        L.avanzoPrimaInvestimenti,
        cor.avanzoPrimaInvestimenti,
        prec ? prec.avanzoPrimaInvestimenti : null,
        'avanzo',
      ),
      riga(L.avanzoInvestimenti, cor.avanzoInvestimenti, prec ? prec.avanzoInvestimenti : null, 'avanzo'),
      riga(
        L.avanzoComplessivo,
        cor.avanzoComplessivo,
        prec ? prec.avanzoComplessivo : null,
        'totaleGenerale',
      ),
    ],
  };
}

function cassaBanca(cor: ColonnaComune, prec: ColonnaComune | null, L: EtichetteComuni): TabellaSingola {
  return {
    tipo: 'singola',
    intestazione: '',
    righe: [
      riga(L.cassaEBanca, cor.cassaEBanca, prec ? prec.cassaEBanca : null, 'titolo'),
      riga(L.cassa, cor.cassa, prec ? prec.cassa : null, 'voce'),
      riga(L.depositi, cor.depositi, prec ? prec.depositi : null, 'voce'),
    ],
  };
}

export function documentoModelloE(
  corD: ColonnaRendiconto,
  precD: ColonnaRendiconto | null,
  colonne?: [string, string],
): DocumentoRendiconto {
  const L = ETICHETTE_E;
  const cor = aggregaModelloE(corD);
  const prec = precD ? aggregaModelloE(precD) : null;
  const gestione: [Riga | null, Riga | null][] = [];
  RIGHE_GESTIONE_E.forEach((r, i) => {
    const vociU = sezioneVoci(r.sezioneD, 'uscite');
    const vociE = sezioneVoci(r.sezioneD, 'entrate');
    gestione.push([
      riga(
        r.uscite,
        cor.righe[i].uscite,
        valE(prec, (p) => p.righe[i].uscite),
        'titolo',
        { voci: vociU },
      ),
      riga(
        r.entrate,
        cor.righe[i].entrate,
        valE(prec, (p) => p.righe[i].entrate),
        'titolo',
        { voci: vociE },
      ),
    ]);
    if (r.avanzo)
      gestione.push([
        null,
        riga(
          r.avanzo,
          cor.righe[i].avanzo,
          valE(prec, (p) => p.righe[i].avanzo),
          'avanzo',
          { destra: true },
        ),
      ]);
  });
  gestione.push([
    riga(
      L.totaleUsciteGestione,
      cor.totaleUsciteGestione,
      valE(prec, (p) => p.totaleUsciteGestione),
      'totaleGenerale',
      { destra: true },
    ),
    riga(
      L.totaleEntrateGestione,
      cor.totaleEntrateGestione,
      valE(prec, (p) => p.totaleEntrateGestione),
      'totaleGenerale',
      { destra: true },
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.avanzoPrimaImposte,
      cor.avanzoPrimaImposte,
      valE(prec, (p) => p.avanzoPrimaImposte),
      'avanzo',
      { destra: true },
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.imposte,
      cor.imposte,
      valE(prec, (p) => p.imposte),
      'voce',
      { destra: true, voci: [VOCE_IMPOSTE_GESTIONE] },
    ),
  ]);
  gestione.push([
    null,
    riga(
      L.avanzoPrimaInvestimenti,
      cor.avanzoPrimaInvestimenti,
      valE(prec, (p) => p.avanzoPrimaInvestimenti),
      'avanzo',
      { destra: true },
    ),
  ]);

  const inv: [Riga | null, Riga | null][] = [
    [
      riga(
        RIGA_INVESTIMENTI_E.uscite,
        cor.investimenti.uscite,
        valE(prec, (p) => p.investimenti.uscite),
        'titolo',
        { voci: sezioneVoci('INV', 'uscite') },
      ),
      riga(
        RIGA_INVESTIMENTI_E.entrate,
        cor.investimenti.entrate,
        valE(prec, (p) => p.investimenti.entrate),
        'titolo',
        { voci: sezioneVoci('INV', 'entrate') },
      ),
    ],
    [
      null,
      riga(
        L.imposte,
        cor.impostePatrimoniali,
        valE(prec, (p) => p.impostePatrimoniali),
        'voce',
        { destra: true, voci: [VOCE_IMPOSTE_INVESTIMENTI] },
      ),
    ],
    [
      null,
      riga(
        L.avanzoInvestimenti,
        cor.avanzoInvestimenti,
        valE(prec, (p) => p.avanzoInvestimenti),
        'avanzo',
        { destra: true },
      ),
    ],
  ];

  return {
    modello: 'E',
    intestazione: L.intestazione,
    titolo: L.titolo,
    sottotitolo: L.sottotitolo,
    colonne: colonne ?? [L.colonnaCorrente, L.colonnaPrecedente],
    conPrecedente: prec != null,
    tabelle: [
      { tipo: 'doppia', intestazioneSx: 'USCITE', intestazioneDx: 'ENTRATE', righe: gestione },
      { tipo: 'doppia', intestazioneSx: '', intestazioneDx: '', righe: inv },
      riepilogo(cor, prec, L),
      cassaBanca(cor, prec, L),
    ],
    titoloFigurativi: L.figurativiTitolo,
    figurativi: tabellaFigurativi(cor.figurativi, prec?.figurativi ?? null, L),
    notaFigurativi: L.notaFigurativi,
    sezioniTesto: [
      { titolo: L.annotazione13Titolo, testo: L.annotazione13Testo },
      { titolo: L.rendiconto48Titolo, testo: L.rendiconto48Testo },
    ],
  };
}

function sezioneVoci(sezione: string, lato: 'uscite' | 'entrate'): string[] {
  const s = sezione === 'INV' ? SEZIONE_INVESTIMENTI : SEZIONI_GESTIONE.find((x) => x.codice === sezione)!;
  const n = lato === 'uscite' ? s.uscite.length : s.entrate.length;
  return Array.from({ length: n }, (_v, i) => codiceVoce(lato, s.codice, i + 1));
}

/** Tutte le righe di un documento (utile per test e per l'export). */
export function righeDocumento(doc: DocumentoRendiconto): Riga[] {
  const out: Riga[] = [];
  for (const t of doc.tabelle) {
    if (t.tipo === 'singola') out.push(...t.righe);
    else
      for (const [a, b] of t.righe) {
        if (a) out.push(a);
        if (b) out.push(b);
      }
  }
  return out;
}
