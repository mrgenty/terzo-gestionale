// SPDX-License-Identifier: EUPL-1.2
/** Definizioni dei documenti PDF (funzioni pure: dati → struttura pdfmake). */
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { DocumentoRendiconto, Riga } from '@/domain/rendiconto/documento';
import type { ContenutoRicevuta } from '@/domain/ricevute';
import { formatData, formatDataEstesa, oggiISO } from '@/domain/date';
import { formatEuro, formatImporto } from '@/domain/money';
import { ETICHETTE_ORGANO } from '@/domain/config/modelliVerbali';
import { CAUSE_CESSAZIONE } from '@/domain/soci';
import { nomePersona, type Ente, type Persona, type Verbale } from '@/domain/types';
import type { SocioEsteso } from '@/data/repo/soci';
import type { EsitoVerificaRegistro, VolontarioEsteso } from '@/data/repo/registri';
import type { DonazioneEstesa } from '@/data/repo/registri';

const GRIGIO = '#666666';
export const NOTA_PROVVISORIO =
  "Documento provvisorio: l'esercizio non è ancora chiuso o ci sono anomalie da sistemare. Non è il rendiconto da approvare e depositare.";
const BORDO = '#9a9a9a';

const piePagina =
  (testo: string) =>
  (pagina: number, totale: number): Content => ({
    columns: [
      { text: testo, fontSize: 7, color: GRIGIO },
      { text: `Pagina ${pagina} di ${totale}`, fontSize: 7, color: GRIGIO, alignment: 'right' },
    ],
    margin: [40, 10, 40, 0],
  });

const indirizzoEnte = (e: Pick<Ente, 'indirizzo' | 'cap' | 'comune' | 'provincia'>) =>
  [e.indirizzo, [e.cap, e.comune, e.provincia ? `(${e.provincia})` : ''].filter(Boolean).join(' ')]
    .filter(Boolean)
    .join(', ');

function intestazioneEnte(ente: Ente, centrata = false): Content {
  const testo: Content[] = [
    { text: ente.denominazione, bold: true, fontSize: 12 },
    {
      text: `C.F. ${ente.codiceFiscale}${ente.partitaIva ? ` – P.IVA ${ente.partitaIva}` : ''}`,
      fontSize: 8,
      color: GRIGIO,
    },
    { text: indirizzoEnte(ente), fontSize: 8, color: GRIGIO },
  ];
  if (ente.numeroRepertorio)
    testo.push({ text: `RUNTS – n. repertorio ${ente.numeroRepertorio}`, fontSize: 8, color: GRIGIO });
  if (ente.logo && !centrata) {
    return { columns: [{ image: ente.logo, fit: [48, 48], width: 56 }, { stack: testo }], columnGap: 8 };
  }
  return { stack: testo, alignment: centrata ? 'center' : 'left' };
}

const meta = (titolo: string) => ({
  title: titolo,
  creator: 'Terzo Gestionale',
  producer: 'Terzo Gestionale',
});

// ---------------------------------------------------------------- Rendiconti

function cellaEtichetta(r: Riga | null): TableCell {
  if (!r) return { text: '' };
  return {
    text: r.etichetta,
    bold: r.stile === 'titolo' || r.stile === 'totaleGenerale',
    alignment: r.destra ? 'right' : 'left',
  };
}

function cellaValore(v: number | null | undefined, r: Riga | null, mostra = true): TableCell {
  if (!r || v == null || !mostra) return { text: '' };
  return { text: formatImporto(v), alignment: 'right', bold: r.stile !== 'voce', noWrap: true };
}

const layoutRendiconto = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => BORDO,
  vLineColor: () => BORDO,
  paddingTop: () => 1.5,
  paddingBottom: () => 1.5,
  paddingLeft: () => 3,
  paddingRight: () => 3,
};

export function pdfRendiconto(
  doc: DocumentoRendiconto,
  ente: Ente,
  info: {
    esercizio: string;
    dal: string;
    al: string;
    precedente: string | null;
    testoAggiuntivo?: Record<string, string>;
  },
): TDocumentDefinitions {
  const p = doc.conPrecedente;
  const contenuto: Content[] = [
    {
      columns: [
        intestazioneEnte(ente),
        {
          stack: [
            { text: `Esercizio ${info.esercizio}`, bold: true, alignment: 'right' },
            {
              text: `dal ${formatData(info.dal)} al ${formatData(info.al)}`,
              fontSize: 8,
              alignment: 'right',
              color: GRIGIO,
            },
          ],
          width: 'auto',
        },
      ],
      margin: [0, 0, 0, 14],
    },
    ...(doc.modello === 'E'
      ? [{ text: 'ALLEGATO', alignment: 'right' as const, fontSize: 8, color: GRIGIO }]
      : []),
    ...(doc.stato === 'provvisorio'
      ? [
          {
            text: NOTA_PROVVISORIO,
            fontSize: 8,
            bold: true,
            color: '#9a3412',
            margin: [0, 0, 0, 8] as [number, number, number, number],
          },
        ]
      : []),
    { text: doc.intestazione, bold: true, decoration: 'underline', fontSize: 11, margin: [0, 0, 0, 6] },
    { text: doc.titolo, bold: true, alignment: 'center', fontSize: 11 },
    { text: doc.sottotitolo, fontSize: 8.5, margin: [0, 4, 0, 6] },
  ];
  const col = [doc.colonne[0], doc.colonne[1]];
  for (const t of doc.tabelle) {
    if (t.tipo === 'doppia') {
      contenuto.push({
        table: {
          headerRows: 1,
          dontBreakRows: true,
          widths: ['*', 46, 46, '*', 46, 46],
          body: [
            [
              { text: t.intestazioneSx, bold: true },
              { text: col[0], alignment: 'center' },
              { text: col[1], alignment: 'center' },
              { text: t.intestazioneDx, bold: true },
              { text: col[0], alignment: 'center' },
              { text: col[1], alignment: 'center' },
            ],
            ...t.righe.map(([sx, dx]) => [
              cellaEtichetta(sx),
              cellaValore(sx?.t, sx),
              cellaValore(sx?.t1, sx, p),
              cellaEtichetta(dx),
              cellaValore(dx?.t, dx),
              cellaValore(dx?.t1, dx, p),
            ]),
          ],
        },
        layout: layoutRendiconto,
        fontSize: 7.5,
        margin: [0, 0, 0, 10],
      });
    } else {
      contenuto.push({
        table: {
          dontBreakRows: true,
          widths: ['*', 52, 52],
          body: [
            [{ text: '' }, { text: col[0], alignment: 'center' }, { text: col[1], alignment: 'center' }],
            ...t.righe.map((r) => [
              cellaEtichetta({ ...r, destra: false }),
              cellaValore(r.t, r),
              cellaValore(r.t1, r, p),
            ]),
          ],
        },
        layout: layoutRendiconto,
        fontSize: 7.5,
        margin: [0, 0, 0, 10],
      });
    }
  }
  contenuto.push({
    text: [doc.titoloFigurativi, { text: '1', sup: true }],
    bold: true,
    fontSize: 8,
    margin: [0, 4, 0, 3],
  });
  contenuto.push({
    table: {
      widths: ['*', 46, 46, '*', 46, 46],
      body: [
        [
          { text: doc.figurativi.intestazioneSx, bold: true },
          { text: col[0], alignment: 'center' },
          { text: col[1], alignment: 'center' },
          { text: doc.figurativi.intestazioneDx, bold: true },
          { text: col[0], alignment: 'center' },
          { text: col[1], alignment: 'center' },
        ],
        ...doc.figurativi.righe.map(([sx, dx]) => [
          cellaEtichetta(sx),
          cellaValore(sx?.t, sx),
          cellaValore(sx?.t1, sx, p),
          cellaEtichetta(dx),
          cellaValore(dx?.t, dx),
          cellaValore(dx?.t1, dx, p),
        ]),
      ],
    },
    layout: layoutRendiconto,
    fontSize: 7.5,
  });
  for (const s of doc.sezioniTesto) {
    const extra = info.testoAggiuntivo?.[s.titolo];
    contenuto.push({
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                { text: s.titolo, margin: [0, 2, 0, 3] },
                { text: s.testo },
                ...(extra
                  ? [{ text: extra, margin: [0, 6, 0, 2] as [number, number, number, number], italic: false }]
                  : []),
              ],
            },
          ],
        ],
      },
      layout: layoutRendiconto,
      fontSize: 8,
      margin: [0, 10, 0, 0],
    });
  }
  contenuto.push({
    text: [{ text: '1 ', sup: true }, doc.notaFigurativi],
    fontSize: 7,
    margin: [0, 14, 0, 0],
  });
  contenuto.push({
    columns: [
      { text: `${ente.comune}, ________________`, fontSize: 9 },
      { text: 'Il legale rappresentante\n\n_______________________', fontSize: 9, alignment: 'center' },
    ],
    margin: [0, 24, 0, 0],
  });
  return {
    pageSize: 'A4',
    pageMargins: [36, 36, 36, 40],
    info: meta(`${doc.intestazione} ${info.esercizio} – ${ente.denominazione}`),
    ...(doc.stato === 'provvisorio'
      ? { watermark: { text: 'PROVVISORIO', opacity: 0.07, bold: true, angle: -45 } }
      : {}),
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    footer: piePagina(`${ente.denominazione} – ${doc.intestazione} – Esercizio ${info.esercizio}`),
    content: contenuto,
  };
}

// ---------------------------------------------------------------- Libri e registri

const layoutLibro = {
  hLineWidth: () => 0.4,
  vLineWidth: () => 0.4,
  hLineColor: () => BORDO,
  vLineColor: () => BORDO,
  fillColor: (i: number) => (i === 0 ? '#eeeeee' : null),
  paddingTop: () => 3,
  paddingBottom: () => 3,
};

function frontespizio(titolo: string, ente: Ente, nota: string): Content[] {
  return [
    { text: '', margin: [0, 120, 0, 0] },
    intestazioneEnte({ ...ente, logo: null }, true),
    { text: titolo.toUpperCase(), fontSize: 22, bold: true, alignment: 'center', margin: [0, 60, 0, 10] },
    { text: nota, alignment: 'center', color: GRIGIO, fontSize: 10, margin: [60, 0, 60, 0] },
    {
      text: `Stampato il ${formatData(oggiISO())}`,
      alignment: 'center',
      color: GRIGIO,
      fontSize: 9,
      margin: [0, 80, 0, 0],
      pageBreak: 'after',
    },
  ];
}

export function pdfLibroSoci(ente: Ente, soci: SocioEsteso[]): TDocumentDefinitions {
  const causa = (v: string | null) => CAUSE_CESSAZIONE.find((c) => c.valore === v)?.etichetta ?? '';
  const ordinati = [...soci]
    .filter((s) => s.numeroTessera != null)
    .sort((a, b) => a.numeroTessera! - b.numeroTessera!);
  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [30, 40, 30, 40],
    info: meta(`Libro dei soci – ${ente.denominazione}`),
    defaultStyle: { fontSize: 8 },
    header: (pagina) =>
      pagina === 1
        ? null
        : {
            text: `${ente.denominazione} – Libro dei soci`,
            fontSize: 8,
            color: GRIGIO,
            margin: [30, 18, 30, 0],
          },
    footer: piePagina(`Libro dei soci – art. 15 D.Lgs. 117/2017`),
    content: [
      ...frontespizio(
        'Libro dei soci',
        ente,
        'Libro sociale obbligatorio ai sensi dell’art. 15, comma 1, lett. a) del D.Lgs. 117/2017 (Codice del Terzo settore).',
      ),
      {
        table: {
          headerRows: 1,
          widths: [32, '*', 80, 90, '*', 52, 52, 90],
          body: [
            [
              'N.',
              'Cognome e nome / Denominazione',
              'Codice fiscale',
              'Luogo e data di nascita',
              'Residenza',
              'Domanda',
              'Ammissione',
              'Cessazione e causa',
            ].map((t) => ({ text: t, bold: true })),
            ...ordinati.map((s) => [
              { text: String(s.numeroTessera), alignment: 'right' as const },
              s.nominativo + (s.qualifica && s.qualifica !== 'Ordinario' ? ` (${s.qualifica})` : ''),
              s.persona.codiceFiscale ?? '',
              [s.persona.luogoNascita, formatData(s.persona.dataNascita)].filter(Boolean).join(', '),
              [
                s.persona.indirizzo,
                [s.persona.cap, s.persona.comune, s.persona.provincia ? `(${s.persona.provincia})` : '']
                  .filter(Boolean)
                  .join(' '),
              ]
                .filter(Boolean)
                .join(', '),
              formatData(s.dataDomanda),
              formatData(s.dataAmmissione),
              s.dataCessazione ? `${formatData(s.dataCessazione)} – ${causa(s.causaCessazione)}` : '',
            ]),
          ],
        },
        layout: layoutLibro,
      },
      {
        text: `Soci iscritti: ${ordinati.length}. Soci attivi: ${ordinati.filter((s) => s.stato === 'attivo').length}.`,
        margin: [0, 10, 0, 0],
        color: GRIGIO,
      },
    ],
  };
}

export function pdfRegistroVolontari(
  ente: Ente,
  volontari: VolontarioEsteso[],
  verifica?: EsitoVerificaRegistro,
): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [30, 40, 30, 40],
    info: meta(`Registro dei volontari – ${ente.denominazione}`),
    defaultStyle: { fontSize: 8 },
    header: (pagina) =>
      pagina === 1
        ? null
        : {
            text: `${ente.denominazione} – Registro dei volontari`,
            fontSize: 8,
            color: GRIGIO,
            margin: [30, 18, 30, 0],
          },
    footer: piePagina('Registro dei volontari non occasionali – art. 17 D.Lgs. 117/2017'),
    content: [
      ...frontespizio(
        'Registro dei volontari',
        ente,
        'Registro dei volontari che svolgono la loro attività in modo non occasionale (art. 17, comma 1 D.Lgs. 117/2017). Copertura assicurativa ai sensi dell’art. 18.',
      ),
      {
        table: {
          headerRows: 1,
          widths: [20, '*', 80, 80, '*', 52, 52, '*'],
          body: [
            [
              'N.',
              'Cognome e nome',
              'Codice fiscale',
              'Luogo e data di nascita',
              'Residenza',
              'Inizio',
              'Fine',
              'Attività e assicurazione',
            ].map((t) => ({ text: t, bold: true })),
            ...volontari.map((v) => [
              { text: String(v.numero), alignment: 'right' as const },
              v.nominativo,
              v.persona.codiceFiscale ?? '',
              [v.persona.luogoNascita, formatData(v.persona.dataNascita)].filter(Boolean).join(', '),
              [v.persona.indirizzo, v.persona.comune].filter(Boolean).join(', '),
              formatData(v.dataInizio),
              formatData(v.dataFine),
              `${v.attivita}${v.assicurazioneCompagnia ? `\nPolizza ${v.assicurazionePolizza ?? ''} – ${v.assicurazioneCompagnia}${v.assicurazioneScadenza ? `, scad. ${formatData(v.assicurazioneScadenza)}` : ''}` : '\nASSICURAZIONE NON REGISTRATA'}`,
            ]),
          ],
        },
        layout: layoutLibro,
      },
      {
        margin: [0, 12, 0, 0],
        fontSize: 7.5,
        color: GRIGIO,
        stack: [
          `Stampato il ${formatData(oggiISO())}. I numeri di iscrizione sono progressivi e non vengono riassegnati; le iscrizioni non si eliminano e ogni modifica è conservata nello storico del programma.`,
          verifica
            ? verifica.integro
              ? `Verifica di integrità dello storico: superata (${verifica.voci} voci). Impronta SHA-256 dell'ultima voce: ${verifica.ultimaImpronta ?? '—'}`
              : `ATTENZIONE: la verifica di integrità dello storico NON è superata. ${verifica.problemi.join(' ')}`
            : '',
          'Tenuta in forma elettronica (DM 6/10/2021, art. 3; art. 2215-bis c.c.): per la data certa sottoscrivere questo documento con firma digitale e marca temporale, oppure trascrivere il registro su un registro numerato e vidimato.',
        ],
      },
    ],
  };
}

export function pdfRegistroRicevute(
  ente: Ente,
  donazioni: DonazioneEstesa[],
  anno: number,
): TDocumentDefinitions {
  const righe = donazioni
    .filter((d) => d.ricevutaAnno === anno)
    .sort((a, b) => a.ricevutaNumero! - b.ricevutaNumero!);
  return {
    pageSize: 'A4',
    pageMargins: [36, 40, 36, 40],
    info: meta(`Registro ricevute ${anno} – ${ente.denominazione}`),
    defaultStyle: { fontSize: 8.5 },
    footer: piePagina(`Registro delle ricevute per erogazioni liberali – anno ${anno}`),
    content: [
      intestazioneEnte(ente),
      {
        text: `Registro delle ricevute emesse – anno ${anno}`,
        fontSize: 14,
        bold: true,
        margin: [0, 16, 0, 10],
      },
      {
        table: {
          headerRows: 1,
          widths: [40, 52, '*', 82, 52, 60],
          body: [
            ['Numero', 'Data', 'Donatore', 'Codice fiscale', 'Tipo', 'Importo'].map((t) => ({
              text: t,
              bold: true,
            })),
            ...righe.map((d) => [
              `${d.ricevutaNumero}/${d.ricevutaAnno}`,
              formatData(d.ricevutaData),
              d.nominativo,
              d.codiceFiscale ?? '',
              d.tipo === 'denaro' ? 'Denaro' : 'Beni',
              { text: formatImporto(d.importo), alignment: 'right' as const },
            ]),
            [
              { text: 'Totale', bold: true, colSpan: 5 },
              {},
              {},
              {},
              {},
              {
                text: formatImporto(righe.reduce((t, d) => t + d.importo, 0)),
                alignment: 'right',
                bold: true,
              },
            ],
          ],
        },
        layout: layoutLibro,
      },
    ],
  };
}

// ---------------------------------------------------------------- Lettere e documenti singoli

function lettera(ente: Ente, contenuto: Content[], titolo: string): TDocumentDefinitions {
  return {
    pageSize: 'A4',
    pageMargins: [56, 50, 56, 56],
    info: meta(titolo),
    defaultStyle: { fontSize: 10.5, lineHeight: 1.3 },
    footer: piePagina(
      `${ente.denominazione} – ${indirizzoEnte(ente)}${ente.email ? ` – ${ente.email}` : ''}`,
    ),
    content: [intestazioneEnte(ente), { text: '', margin: [0, 0, 0, 24] }, ...contenuto],
  };
}

export function pdfSolleciti(
  ente: Ente,
  destinatari: { socio: SocioEsteso; residuo: number }[],
  info: { esercizio: string; scadenza: string; iban: string | null },
): TDocumentDefinitions {
  const pagine: Content[] = [];
  destinatari.forEach((d, i) => {
    const p = d.socio.persona;
    pagine.push(
      {
        stack: [
          {
            text: `Gentile ${nomePersona({ ...p, cognome: p.cognome, nome: p.nome })
              .split(' ')
              .reverse()
              .join(' ')}`,
          },
          {
            text: [p.indirizzo, [p.cap, p.comune].filter(Boolean).join(' ')].filter(Boolean).join('\n'),
            color: GRIGIO,
          },
        ],
        margin: [260, 0, 0, 24],
      },
      { text: `${ente.comune}, ${formatDataEstesa(oggiISO())}`, alignment: 'right', margin: [0, 0, 0, 16] },
      { text: `Oggetto: promemoria quota associativa ${info.esercizio}`, bold: true, margin: [0, 0, 0, 12] },
      {
        text: `Gentile socia, gentile socio${d.socio.numeroTessera ? ` (tessera n. ${d.socio.numeroTessera})` : ''},`,
      },
      {
        text: `ti ricordiamo che risulta ancora da versare la quota associativa per l'esercizio ${info.esercizio}, per un importo di ${formatEuro(d.residuo)}, con scadenza ${formatData(info.scadenza)}.`,
        margin: [0, 8, 0, 0],
      },
      {
        text: `Puoi versarla presso la sede${info.iban ? ` oppure con bonifico sul conto IBAN ${info.iban}, indicando nella causale "Quota ${info.esercizio}" e il tuo nome` : ''}.`,
        margin: [0, 8, 0, 0],
      },
      {
        text: 'La quota ci permette di continuare le nostre attività. Se hai già provveduto, ti preghiamo di non tenere conto di questa comunicazione e ti ringraziamo.',
        margin: [0, 8, 0, 0],
      },
      { text: 'Un caro saluto,', margin: [0, 18, 0, 0] },
      {
        text: `Il Tesoriere\n${ente.denominazione}`,
        margin: [0, 30, 0, 0],
        ...(i < destinatari.length - 1 ? { pageBreak: 'after' as const } : {}),
      },
    );
  });
  return lettera(ente, pagine, `Solleciti quote ${info.esercizio}`);
}

export function pdfRicevuta(ente: Ente, r: ContenutoRicevuta): TDocumentDefinitions {
  return lettera(
    ente,
    [
      { text: r.titolo.toUpperCase(), bold: true, fontSize: 13, alignment: 'center', margin: [0, 0, 0, 4] },
      {
        text: '(art. 83 D.Lgs. 3 luglio 2017, n. 117)',
        alignment: 'center',
        fontSize: 9,
        color: GRIGIO,
        margin: [0, 0, 0, 18],
      },
      ...r.paragrafi.map((t) => ({
        text: t,
        margin: [0, 0, 0, 10] as [number, number, number, number],
        alignment: 'justify' as const,
      })),
      {
        table: {
          widths: [150, '*'],
          body: r.dettagli.map(([a, b]) => [
            { text: a, color: GRIGIO },
            { text: b, bold: true },
          ]),
        },
        layout: 'noBorders',
        margin: [0, 6, 0, 12],
      },
      ...r.avvertenze.map((t) => ({
        text: t,
        fontSize: 9,
        italics: true,
        margin: [0, 0, 0, 6] as [number, number, number, number],
      })),
      { text: r.luogoData, margin: [0, 18, 0, 0] },
      {
        text: 'Il legale rappresentante\n\n\n_______________________',
        alignment: 'right',
        margin: [0, 10, 0, 0],
      },
    ],
    r.titolo,
  );
}

export function pdfVerbale(ente: Ente, v: Verbale): TDocumentDefinitions {
  const tipo = v.tipo === 'convocazione' ? 'Convocazione' : `Verbale n. ${v.numero ?? ''}`;
  return lettera(
    ente,
    [
      { text: ETICHETTE_ORGANO[v.organo].toUpperCase(), fontSize: 9, color: GRIGIO, bold: true },
      { text: `${tipo} del ${formatData(v.data)}`, fontSize: 9, color: GRIGIO, margin: [0, 2, 0, 8] },
      { text: v.titolo, fontSize: 14, bold: true, margin: [0, 0, 0, 14] },
      ...v.testo
        .split(/\n{2,}/)
        .map((p) => ({ text: p, margin: [0, 0, 0, 8] as [number, number, number, number] })),
    ],
    `${tipo} – ${v.titolo}`,
  );
}

export function pdfInformativaPrivacy(ente: Ente): TDocumentDefinitions {
  const p = (t: string): Content => ({ text: t, margin: [0, 0, 0, 7], alignment: 'justify' });
  const h = (t: string): Content => ({ text: t, bold: true, margin: [0, 6, 0, 4] });
  return lettera(
    ente,
    [
      {
        text: 'INFORMATIVA SUL TRATTAMENTO DEI DATI PERSONALI',
        bold: true,
        fontSize: 13,
        alignment: 'center',
      },
      {
        text: 'ai sensi degli artt. 13 e 14 del Regolamento (UE) 2016/679 (GDPR)',
        alignment: 'center',
        fontSize: 9,
        color: GRIGIO,
        margin: [0, 2, 0, 16],
      },
      h('1. Titolare del trattamento'),
      p(
        `${ente.denominazione}, C.F. ${ente.codiceFiscale}, con sede in ${indirizzoEnte(ente)}${ente.email ? `, email ${ente.email}` : ''}.`,
      ),
      h('2. Dati trattati e finalità'),
      p(
        'Trattiamo i dati anagrafici e di contatto di soci, volontari e donatori per: gestire il rapporto associativo (libro soci, quote, assemblee); tenere il registro dei volontari e la relativa copertura assicurativa; emettere le ricevute per le erogazioni liberali; adempiere agli obblighi di legge, contabili e fiscali; inviare, solo con consenso, comunicazioni sulle attività.',
      ),
      h('3. Base giuridica'),
      p(
        'Esecuzione del rapporto associativo (art. 6.1.b GDPR), obblighi di legge (art. 6.1.c), legittimo interesse dell’ente (art. 6.1.f) e, per comunicazioni e immagini, il consenso (art. 6.1.a), revocabile in qualsiasi momento.',
      ),
      h('4. Conservazione'),
      p(
        'I dati sono conservati per la durata del rapporto e, successivamente, per il tempo previsto dalla legge per i libri sociali e per le scritture contabili (di regola 10 anni). I dati trattati sulla base del consenso sono conservati fino alla revoca.',
      ),
      h('5. Comunicazione dei dati'),
      p(
        'I dati non sono diffusi. Possono essere comunicati a compagnie assicurative, consulenti, enti pubblici e al RUNTS quando necessario per gli scopi sopra indicati o per obbligo di legge. I dati sono conservati sui computer dell’ente. Se le copie di sicurezza sono salvate in una cartella sincronizzata con un servizio di archiviazione online, il fornitore del servizio tratta i dati per conto dell’ente come responsabile del trattamento (art. 28 GDPR).',
      ),
      h('6. Diritti dell’interessato'),
      p(
        'Puoi chiedere l’accesso ai tuoi dati, la rettifica, la cancellazione (nei limiti degli obblighi di conservazione), la limitazione, la portabilità e opporti al trattamento, scrivendo al titolare. Puoi proporre reclamo al Garante per la protezione dei dati personali (www.garanteprivacy.it).',
      ),
      { text: '\nDICHIARAZIONE DI CONSENSO', bold: true, margin: [0, 10, 0, 6] },
      p(
        'Il/la sottoscritto/a ______________________________________ dichiara di aver ricevuto l’informativa e:',
      ),
      p('☐ acconsente  ☐ non acconsente  all’invio di comunicazioni sulle attività dell’ente;'),
      p(
        '☐ acconsente  ☐ non acconsente  all’uso di fotografie e video in cui compare, per la documentazione delle attività.',
      ),
      {
        columns: [
          { text: 'Luogo e data ____________________' },
          { text: 'Firma ____________________', alignment: 'right' },
        ],
        margin: [0, 18, 0, 0],
      },
    ],
    'Informativa privacy',
  );
}

export function pdfDatiPersona(
  ente: Ente,
  dati: { persona: Persona; [k: string]: unknown },
): TDocumentDefinitions {
  const sezioni: Content[] = [];
  for (const [k, v] of Object.entries(dati)) {
    if (k === 'generatoIl') continue;
    sezioni.push({
      text: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
      bold: true,
      margin: [0, 10, 0, 4],
    });
    const elenco = Array.isArray(v) ? v : v ? [v] : [];
    if (!elenco.length) sezioni.push({ text: 'Nessun dato', color: GRIGIO });
    for (const r of elenco as Record<string, unknown>[]) {
      sezioni.push({
        table: {
          widths: [140, '*'],
          body: Object.entries(r)
            .filter(([, x]) => x != null && x !== '')
            .map(([a, b]) => [{ text: a, color: GRIGIO }, String(b)]),
        },
        layout: 'lightHorizontalLines',
        margin: [0, 0, 0, 6],
      });
    }
  }
  return lettera(
    ente,
    [
      { text: 'Dati personali conservati', fontSize: 14, bold: true },
      {
        text: `Estratto per ${nomePersona(dati.persona)} del ${formatData(oggiISO())} (art. 15 GDPR)`,
        color: GRIGIO,
        margin: [0, 2, 0, 8],
      },
      ...sezioni,
    ],
    'Dati personali',
  );
}

export function pdfElencoMorosi(
  ente: Ente,
  righe: {
    nominativo: string;
    tessera: number | null;
    residuo: number;
    email: string | null;
    telefono: string | null;
  }[],
  esercizio: string,
): TDocumentDefinitions {
  return lettera(
    ente,
    [
      { text: `Soci con quota ${esercizio} da versare`, fontSize: 14, bold: true, margin: [0, 0, 0, 10] },
      {
        table: {
          headerRows: 1,
          widths: [40, '*', 70, '*'],
          body: [
            ['Tessera', 'Socio', 'Da versare', 'Contatti'].map((t) => ({ text: t, bold: true })),
            ...righe.map((r) => [
              String(r.tessera ?? ''),
              r.nominativo,
              { text: formatEuro(r.residuo), alignment: 'right' as const },
              [r.email, r.telefono].filter(Boolean).join(' – '),
            ]),
          ],
        },
        layout: layoutLibro,
        fontSize: 9,
      },
    ],
    'Elenco morosi',
  );
}

/** Foglio con il codice di recupero del cloud, da stampare e conservare con i documenti dell'ente. */
export function pdfCodiceRecupero(
  ente: Ente,
  dati: { email: string; enteCloud: string; codice: string; server: string },
): TDocumentDefinitions {
  const p = (t: string): Content => ({ text: t, margin: [0, 0, 0, 7], alignment: 'justify' });
  return lettera(
    ente,
    [
      { text: 'CLOUD DI TERZO GESTIONALE', fontSize: 9, color: GRIGIO, bold: true },
      { text: 'Codice di recupero', fontSize: 16, bold: true, margin: [0, 2, 0, 14] },
      p(
        'Questo codice serve se la password del cloud viene dimenticata. Senza password e senza questo codice le copie nel cloud non si possono più aprire: nessuno, nemmeno chi gestisce il servizio, può recuperarle, perché sono cifrate sul computer prima di essere inviate.',
      ),
      p(
        'Conservalo con i documenti dell’ente, in un luogo sicuro e lontano dal computer. Chi ha il codice e l’email dell’account può impostare una nuova password.',
      ),
      {
        table: {
          widths: [110, '*'],
          body: [
            ['Account', { text: dati.email, bold: true }],
            ['Identificativo ente', { text: dati.enteCloud, fontSize: 9.5 }],
            ['Server', dati.server],
            ['Creato il', formatDataEstesa(oggiISO())],
          ],
        },
        layout: 'noBorders',
        margin: [0, 10, 0, 16],
      },
      {
        table: {
          widths: ['*'],
          body: [
            [
              {
                text: dati.codice
                  .split('-')
                  .reduce<string[]>((righe, g, i) => {
                    if (i % 7 === 0) righe.push(g);
                    else righe[righe.length - 1] += `  ${g}`;
                    return righe;
                  }, [])
                  .join('\n'),
                fontSize: 15,
                bold: true,
                alignment: 'center',
                lineHeight: 1.6,
                margin: [0, 12, 0, 12],
              },
            ],
          ],
        },
        margin: [0, 0, 0, 16],
      },
      p(
        'Per usarlo: nel programma, Impostazioni › Cloud (o «Scarica dal cloud» nell’elenco degli enti) › Password dimenticata. Servono l’email dell’account, l’identificativo dell’ente e il codice. Le lettere O e I si possono scrivere anche come 0 e 1; trattini e spazi non contano.',
      ),
    ],
    'Codice di recupero del cloud',
  );
}
