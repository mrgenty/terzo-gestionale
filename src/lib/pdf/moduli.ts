// SPDX-License-Identifier: EUPL-1.2
/**
 * PDF dei moduli specifici: rendiconto e relazione della raccolta fondi occasionale
 * (Allegato 1 al DM 9/6/2022) e rendiconto del 5 per mille (Mod. A, Mod. B, relazione, giustificativi).
 */
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  ETICHETTE_RACCOLTA,
  SOTTOTITOLO_RENDICONTO_RACCOLTA,
  TITOLO_RENDICONTO_RACCOLTA,
  VOCI_ONERI_RACCOLTA,
  VOCI_PROVENTI_RACCOLTA,
} from '@/domain/config/raccolteFondi';
import {
  TESTI_MOD_A,
  TITOLO_MOD_A,
  TITOLO_MOD_B,
  VOCI_5X1000,
  COLONNE_GIUSTIFICATIVI,
} from '@/domain/config/cinquePerMille';
import type { RaccoltaFondi, RendicontoRaccolta } from '@/domain/raccolte';
import type { AnnualitaCinquePerMille, Situazione5x1000, SpesaImputata } from '@/domain/cinquePerMille';
import { formatData, oggiISO } from '@/domain/date';
import { formatEuro, formatImporto } from '@/domain/money';
import type { Ente } from '@/domain/types';

const GRIGIO = '#666666';
const BORDO = '#9a9a9a';
const layout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => BORDO,
  vLineColor: () => BORDO,
  paddingTop: () => 3,
  paddingBottom: () => 3,
};
const sede = (e: Ente) =>
  [e.indirizzo, [e.cap, e.comune, e.provincia ? `(${e.provincia})` : ''].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');
const vuoto = (s: string | null | undefined) => (s && s.trim() ? s : '________________');
const pie =
  (testo: string) =>
  (p: number, t: number): Content => ({
    columns: [
      { text: testo, fontSize: 7, color: GRIGIO },
      { text: `Pagina ${p} di ${t}`, fontSize: 7, color: GRIGIO, alignment: 'right' },
    ],
    margin: [40, 10, 40, 0],
  });
const firma = (ente: Ente): Content => ({
  columns: [
    { text: `${ente.comune}, Li ________________`, fontSize: 9 },
    {
      text: 'Firma del rappresentante legale\n(per esteso e leggibile)\n\n_______________________',
      fontSize: 9,
      alignment: 'center',
    },
  ],
  margin: [0, 24, 0, 0],
});

// ---------------------------------------------------------------- raccolta fondi occasionale

export function pdfRendicontoRaccolta(
  ente: Ente,
  r: RaccoltaFondi,
  rend: RendicontoRaccolta,
  info: { nomeEvento: string | null },
): TDocumentDefinitions {
  const riga = (etichetta: string, valore: number | null, grassetto = false): TableCell[] => [
    { text: etichetta, bold: grassetto, margin: grassetto ? [0, 0, 0, 0] : [10, 0, 0, 0] },
    { text: valore == null ? '' : formatImporto(valore), alignment: 'right', bold: grassetto },
  ];
  const rel = r.relazione;
  const p = (t: string): Content => ({ text: t, margin: [0, 0, 0, 6], alignment: 'justify' });
  return {
    pageSize: 'A4',
    pageMargins: [48, 44, 48, 48],
    info: { title: `Rendiconto raccolta fondi – ${r.nome}`, creator: 'Terzo Gestionale' },
    defaultStyle: { fontSize: 9.5 },
    footer: pie(`${ente.denominazione} – ${r.nome}`),
    content: [
      {
        table: {
          widths: ['*'],
          body: [
            [{ text: TITOLO_RENDICONTO_RACCOLTA, bold: true, alignment: 'center', margin: [4, 6, 4, 6] }],
          ],
        },
        layout,
      },
      {
        margin: [0, 12, 0, 10],
        table: {
          widths: [190, '*'],
          body: [
            ['Denominazione ETS', ente.denominazione],
            ['C.F.', ente.codiceFiscale],
            ['Sede', sede(ente)],
          ].map(([a, b]) => [{ text: a, color: GRIGIO }, b]),
        },
        layout: 'noBorders',
      },
      { text: SOTTOTITOLO_RENDICONTO_RACCOLTA, bold: true, alignment: 'center', margin: [0, 4, 0, 8] },
      {
        table: {
          widths: [190, '*'],
          body: [
            [ETICHETTE_RACCOLTA.descrizione, vuoto(r.occasione)],
            [ETICHETTE_RACCOLTA.denominazioneEvento, info.nomeEvento ?? r.nome],
            [
              ETICHETTE_RACCOLTA.durata,
              `dal ${formatData(r.dataInizio)} al ${formatData(r.dataFine ?? r.dataInizio)}`,
            ],
          ].map(([a, b]) => [{ text: a, color: GRIGIO }, b]),
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 12],
      },
      {
        table: {
          widths: ['*', 90],
          body: [
            [
              { text: ETICHETTE_RACCOLTA.sezioneA, bold: true },
              { text: 'Importo (€)', bold: true, alignment: 'right' },
            ],
            ...VOCI_PROVENTI_RACCOLTA.map((v) => riga(v.etichetta, rend.proventi[v.codice] ?? 0)),
            riga(ETICHETTE_RACCOLTA.totaleA, rend.totaleA, true),
            [{ text: ETICHETTE_RACCOLTA.sezioneB, bold: true }, { text: '' }],
            ...VOCI_ONERI_RACCOLTA.map((v) => riga(v.etichetta, rend.oneri[v.codice] ?? 0)),
            riga(ETICHETTE_RACCOLTA.totaleB, rend.totaleB, true),
            riga(ETICHETTE_RACCOLTA.risultato, rend.risultato, true),
          ],
        },
        layout,
      },
      {
        text: ETICHETTE_RACCOLTA.titoloRelazione,
        bold: true,
        alignment: 'center',
        margin: [0, 22, 0, 10],
        pageBreak: 'before',
      },
      { text: "• Descrizione dell'iniziativa", bold: true, margin: [0, 0, 0, 6] },
      p(
        `L'ETS ${ente.denominazione}, dal ${formatData(r.dataInizio)} al ${formatData(r.dataFine ?? r.dataInizio)} ha posto in essere un'iniziativa denominata ${info.nomeEvento ?? r.nome}${r.occasione ? `, in occasione di: ${r.occasione}` : ''}.`,
      ),
      p(`Sono stati raccolti fondi in danaro per un totale di ${formatEuro(rend.danaro)}.`),
      p(
        `Le elargizioni in danaro sono state ricevute in contanti per un totale di ${formatEuro(rend.contanti)}, su c/c bancario o postale per un totale di ${formatEuro(rend.bancario)}${rel.altreModalita ? `, altro: ${rel.altreModalita}` : ''}.`,
      ),
      ...(rend.beniValore
        ? [
            p(
              `Sono stati raccolti beni materiali per un valore complessivo di ${formatEuro(rend.beniValore)}.`,
            ),
          ]
        : []),
      p(
        `I costi sostenuti per la realizzazione dell'evento sono così dettagliati: ${vuoto(rel.dettaglioCosti)}`,
      ),
      p(
        `I fondi raccolti al netto del totale delle spese sostenute sono pari ad ${formatEuro(rend.risultato)} e verranno impiegati per le seguenti attività di interesse generale* e per le seguenti finalità: ${vuoto(rel.impiego ?? r.finalita)}`,
      ),
      ...(rend.risultato < 0
        ? [
            p(
              `Gli oneri sostenuti e/o le uscite sono risultati superiori ai proventi/entrate per le seguenti motivazioni: ${vuoto(rel.motivazioniDisavanzo)}`,
            ),
          ]
        : []),
      ...(rel.note ? [p(rel.note)] : []),
      { text: ETICHETTE_RACCOLTA.notaAttivita, fontSize: 8, color: GRIGIO, margin: [0, 8, 0, 0] },
      firma(ente),
    ],
  };
}

// ---------------------------------------------------------------- 5 per mille

function anagrafica(ente: Ente, rappresentante: { nome: string; cf: string }): Content {
  return {
    table: {
      widths: [190, '*'],
      body: [
        ['Denominazione sociale', ente.denominazione],
        ["C.F. dell'Ente", ente.codiceFiscale],
        [
          'con sede nel Comune di',
          `${ente.comune} (${ente.provincia}) – CAP ${ente.cap} – ${ente.indirizzo}`,
        ],
        ['telefono / email', [ente.telefono, ente.email].filter(Boolean).join(' – ') || '________________'],
        ['Rappresentante legale / C.F.', `${vuoto(rappresentante.nome)} – ${vuoto(rappresentante.cf)}`],
      ].map(([a, b]) => [{ text: a, color: GRIGIO }, b]),
    },
    layout: 'noBorders',
    margin: [0, 10, 0, 10],
  };
}

function vociSpesa(importi: Record<string, number>): TableCell[][] {
  return VOCI_5X1000.map((v) => [
    {
      stack: [
        {
          text: v.codice.includes('.') ? `${v.codice} ${v.etichetta}` : `${v.codice}. ${v.etichetta}`,
          bold: !v.codice.includes('.'),
        },
        ...(v.nota
          ? [
              {
                text: `(rappresentare le spese nella relazione illustrativa a seconda della causale, per esempio: ${v.nota})`,
                fontSize: 7,
                color: GRIGIO,
              },
            ]
          : []),
      ],
      margin: v.codice.includes('.') ? [12, 0, 0, 0] : [0, 0, 0, 0],
    },
    { text: v.gruppo ? '' : formatImporto(importi[v.codice] ?? 0), alignment: 'right' },
  ]);
}

export function pdfModelloA(
  ente: Ente,
  a: AnnualitaCinquePerMille,
  s: Situazione5x1000,
  rappresentante: { nome: string; cf: string },
): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [48, 44, 48, 48],
    info: { title: `Rendiconto 5 per mille AF ${a.annoFinanziario} (Mod. A)`, creator: 'Terzo Gestionale' },
    defaultStyle: { fontSize: 9.5 },
    footer: pie(`${ente.denominazione} – Rendiconto 5 per mille, anno finanziario ${a.annoFinanziario}`),
    content: [
      { text: TITOLO_MOD_A, bold: true, alignment: 'center', fontSize: 11 },
      anagrafica(ente, rappresentante),
      {
        table: {
          widths: [190, '*'],
          body: [
            [{ text: 'Rendiconto anno finanziario', color: GRIGIO }, String(a.annoFinanziario)],
            [
              { text: 'Data di percezione del contributo', color: GRIGIO },
              formatData(a.dataPercezione) || '________________',
            ],
            [
              { text: 'IMPORTO PERCEPITO', bold: true },
              { text: `${formatImporto(a.importo)} EUR`, bold: true },
            ],
          ],
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 10],
      },
      {
        table: {
          widths: ['*', 90],
          body: [
            [
              { text: 'Voci di spesa', bold: true },
              { text: 'Importo (EUR)', bold: true, alignment: 'right' },
            ],
            ...vociSpesa(s.perVoce),
            [
              {
                stack: [
                  { text: `5. ${TESTI_MOD_A.voceAccantonamento}`, bold: true },
                  { text: `(${TESTI_MOD_A.notaAccantonamento})`, fontSize: 7, color: GRIGIO },
                ],
              },
              { text: formatImporto(a.accantonato), alignment: 'right' },
            ],
            [
              { text: 'TOTALE', bold: true },
              { text: formatImporto(s.totaleModA), alignment: 'right', bold: true },
            ],
          ],
        },
        layout,
      },
      {
        table: {
          widths: ['*'],
          body: [[{ text: TESTI_MOD_A.riquadro, bold: true, fontSize: 8.5, margin: [4, 4, 4, 4] }]],
        },
        layout,
        margin: [0, 12, 0, 0],
      },
      firma(ente),
      { text: TESTI_MOD_A.dichiarazioneIntro, margin: [0, 0, 0, 6], pageBreak: 'before' },
      {
        ul: TESTI_MOD_A.dichiarazioni.map((t) => ({
          text: t,
          margin: [0, 0, 0, 6] as [number, number, number, number],
          alignment: 'justify' as const,
        })),
      },
      firma(ente),
      { text: TESTI_MOD_A.allegati, fontSize: 8, color: GRIGIO, margin: [0, 24, 0, 0] },
    ],
  };
}

export function pdfModelloB(
  ente: Ente,
  a: AnnualitaCinquePerMille,
  s: Situazione5x1000,
  rappresentante: { nome: string; cf: string },
): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [48, 44, 48, 48],
    info: {
      title: `Rendiconto accantonamento 5 per mille AF ${a.annoFinanziario} (Mod. B)`,
      creator: 'Terzo Gestionale',
    },
    defaultStyle: { fontSize: 9.5 },
    footer: pie(
      `${ente.denominazione} – Rendiconto dell'accantonamento 5 per mille, anno finanziario ${a.annoFinanziario}`,
    ),
    content: [
      { text: TITOLO_MOD_B, bold: true, alignment: 'center', fontSize: 11 },
      anagrafica(ente, rappresentante),
      {
        table: {
          widths: [190, '*'],
          body: [
            [
              { text: "Rendiconto dell'accantonamento anno finanziario", color: GRIGIO },
              String(a.annoFinanziario),
            ],
            [
              { text: 'IMPORTO ACCANTONATO', bold: true },
              { text: `${formatImporto(a.accantonato)} EUR`, bold: true },
            ],
          ],
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 10],
      },
      {
        table: {
          widths: ['*', 90],
          body: [
            [
              { text: 'Voci di spesa', bold: true },
              { text: 'Importo (EUR)', bold: true, alignment: 'right' },
            ],
            ...vociSpesa(s.perVoceAccantonamento),
            [
              { text: 'TOTALE', bold: true },
              { text: formatImporto(s.speseDaAccantonamento), alignment: 'right', bold: true },
            ],
          ],
        },
        layout,
      },
      {
        table: {
          widths: ['*'],
          body: [[{ text: TESTI_MOD_A.riquadro, bold: true, fontSize: 8.5, margin: [4, 4, 4, 4] }]],
        },
        layout,
        margin: [0, 12, 0, 0],
      },
      firma(ente),
      { text: TESTI_MOD_A.dichiarazioneIntro, margin: [0, 0, 0, 6], pageBreak: 'before' },
      {
        ul: TESTI_MOD_A.dichiarazioni.map((t) => ({
          text: t,
          margin: [0, 0, 0, 6] as [number, number, number, number],
          alignment: 'justify' as const,
        })),
      },
      firma(ente),
    ],
  };
}

export function pdfRelazione5x1000(
  ente: Ente,
  a: AnnualitaCinquePerMille,
  s: Situazione5x1000,
  spese: readonly SpesaImputata[],
): TDocumentDefinitions {
  const testoVoce = (codice: string) => a.relazione.voci?.[codice];
  const vociUsate = VOCI_5X1000.filter(
    (v) => !v.gruppo && (s.perVoce[v.codice] || s.perVoceAccantonamento[v.codice] || testoVoce(v.codice)),
  );
  return {
    pageSize: 'A4',
    pageMargins: [56, 50, 56, 56],
    info: {
      title: `Relazione illustrativa 5 per mille AF ${a.annoFinanziario}`,
      creator: 'Terzo Gestionale',
    },
    defaultStyle: { fontSize: 10, lineHeight: 1.3 },
    footer: pie(`${ente.denominazione} – Relazione 5 per mille ${a.annoFinanziario}`),
    content: [
      { text: ente.denominazione, bold: true, fontSize: 12 },
      {
        text: `C.F. ${ente.codiceFiscale} – ${sede(ente)}`,
        fontSize: 8,
        color: GRIGIO,
        margin: [0, 0, 0, 16],
      },
      {
        text: `RELAZIONE ILLUSTRATIVA SULL'UTILIZZO DEL CONTRIBUTO DEL 5 PER MILLE – ANNO FINANZIARIO ${a.annoFinanziario}`,
        bold: true,
        fontSize: 11,
        margin: [0, 0, 0, 4],
      },
      {
        text: `Importo percepito ${formatEuro(a.importo)} il ${formatData(a.dataPercezione)}`,
        color: GRIGIO,
        margin: [0, 0, 0, 14],
      },
      {
        text: "1. Presentazione dell'ente e delle attività di interesse generale",
        bold: true,
        margin: [0, 0, 0, 4],
      },
      { text: vuoto(a.relazione.presentazione), alignment: 'justify', margin: [0, 0, 0, 12] },
      { text: '2. Attività realizzate con il contributo', bold: true, margin: [0, 0, 0, 4] },
      { text: vuoto(a.relazione.attivita), alignment: 'justify', margin: [0, 0, 0, 12] },
      ...vociUsate.flatMap((v): Content[] => [
        {
          text: `Voce ${v.codice} – ${v.etichetta}: ${formatEuro((s.perVoce[v.codice] ?? 0) + (s.perVoceAccantonamento[v.codice] ?? 0))}`,
          bold: true,
          margin: [0, 4, 0, 2],
        },
        {
          text:
            testoVoce(v.codice) ??
            spese
              .filter((x) => (x.voce ?? '4.5') === v.codice)
              .map((x) => `${formatData(x.data)} – ${x.descrizione}: ${formatEuro(x.importo)}`)
              .join('; '),
          alignment: 'justify',
          margin: [0, 0, 0, 6],
        },
      ]),
      ...(a.accantonato
        ? [
            { text: 'Accantonamento', bold: true, margin: [0, 8, 0, 2] } as Content,
            {
              text: `Sono stati accantonati ${formatEuro(a.accantonato)}${a.deliberaAccantonamento ? ` (${a.deliberaAccantonamento})` : ''} per le seguenti finalità: ${vuoto(a.finalitaAccantonamento)}.`,
              alignment: 'justify',
            } as Content,
          ]
        : []),
      firma(ente),
      {
        text: `Documento predisposto il ${formatData(oggiISO())}.`,
        fontSize: 8,
        color: GRIGIO,
        margin: [0, 18, 0, 0],
      },
    ],
  };
}

export function pdfGiustificativi5x1000(
  ente: Ente,
  a: AnnualitaCinquePerMille,
  spese: readonly SpesaImputata[],
): TDocumentDefinitions {
  const righe = [...spese].sort(
    (x, y) => (x.voce ?? '').localeCompare(y.voce ?? '') || x.data.localeCompare(y.data),
  );
  return {
    pageSize: 'A4',
    pageMargins: [40, 44, 40, 48],
    info: { title: `Elenco giustificativi 5 per mille AF ${a.annoFinanziario}`, creator: 'Terzo Gestionale' },
    defaultStyle: { fontSize: 9 },
    footer: pie(`${ente.denominazione} – Elenco dei giustificativi 5 per mille ${a.annoFinanziario}`),
    content: [
      { text: ente.denominazione, bold: true, fontSize: 12 },
      {
        text: `Elenco dei giustificativi di spesa – contributo 5 per mille, anno finanziario ${a.annoFinanziario}`,
        fontSize: 11,
        margin: [0, 6, 0, 10],
      },
      {
        table: {
          headerRows: 1,
          widths: [50, 70, 80, '*'],
          body: [
            COLONNE_GIUSTIFICATIVI.map((t) => ({ text: t, bold: true })),
            ...righe.map((s) => [
              `${s.voce ?? '4.5'}${s.daAccantonamento ? ' (acc.)' : ''}`,
              formatData(s.data),
              { text: formatImporto(s.importo), alignment: 'right' as const },
              s.descrizione,
            ]),
            [
              { text: 'Totale', bold: true, colSpan: 2 },
              {},
              {
                text: formatImporto(righe.reduce((t, s) => t + s.importo, 0)),
                alignment: 'right',
                bold: true,
              },
              '',
            ],
          ],
        },
        layout,
      },
      {
        text: "I giustificativi originali sono conservati presso la sede dell'ente per 10 anni e annullati con la dicitura del contributo 5 per mille e dell'anno finanziario.",
        fontSize: 8,
        color: GRIGIO,
        margin: [0, 10, 0, 0],
      },
    ],
  };
}
