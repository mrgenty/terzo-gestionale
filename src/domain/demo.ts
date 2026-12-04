// SPDX-License-Identifier: EUPL-1.2
/**
 * Dati di esempio "Associazione Demo APS": un esercizio 2025 completo (che verrà chiuso)
 * e l'esercizio 2026 in corso fino alla data indicata. Generazione deterministica
 * (stesso seme → stessi dati), così test e screenshot sono riproducibili.
 */
import { aggiungiGiorni, type DataISO } from './date';
import type { Centesimi } from './money';
import type { CausaCessazione, Ente, MetodoPagamento, Organo, TipoConto, TipoVerbale } from './types';

export interface DatiDemo {
  ente: Ente;
  conti: { chiave: string; nome: string; tipo: TipoConto; iban: string | null }[];
  esercizi: { nome: string; dataInizio: DataISO; dataFine: DataISO; chiudi: boolean }[];
  /** Saldi iniziali del primo esercizio (i successivi derivano dalla chiusura). */
  saldiIniziali: { conto: string; importo: Centesimi }[];
  quote: { esercizio: string; importo: Centesimi; scadenza: DataISO }[];
  persone: {
    chiave: string;
    tipo: 'fisica' | 'giuridica';
    nome: string;
    cognome: string;
    ragioneSociale: string | null;
    codiceFiscale: string | null;
    dataNascita: DataISO | null;
    luogoNascita: string | null;
    indirizzo: string | null;
    cap: string | null;
    comune: string | null;
    provincia: string | null;
    email: string | null;
    telefono: string | null;
  }[];
  soci: {
    persona: string;
    numeroTessera: number | null;
    dataDomanda: DataISO;
    dataAmmissione: DataISO | null;
    dataCessazione: DataISO | null;
    causaCessazione: CausaCessazione | null;
    qualifica: string;
  }[];
  pagamentiQuote: { persona: string; esercizio: string; importo: Centesimi; data: DataISO; conto: string }[];
  volontari: {
    persona: string;
    dataInizio: DataISO;
    dataFine: DataISO | null;
    attivita: string;
    assicurazioneCompagnia: string | null;
    assicurazionePolizza: string | null;
    assicurazioneScadenza: DataISO | null;
  }[];
  donazioni: {
    persona: string;
    data: DataISO;
    tipo: 'denaro' | 'beni';
    importo: Centesimi;
    metodo: MetodoPagamento | null;
    conto: string | null;
    descrizioneBeni: string | null;
    finalita: string | null;
    emettiRicevuta: boolean;
  }[];
  movimenti: {
    data: DataISO;
    tipo: 'entrata' | 'uscita' | 'giroconto';
    conto: string;
    contoDestinazione?: string;
    importo: Centesimi;
    descrizione: string;
    controparte: string | null;
    categoria: string | null;
  }[];
  verbali: {
    organo: Organo;
    tipo: TipoVerbale;
    data: DataISO;
    luogo: string;
    titolo: string;
    testo: string;
  }[];
  figurativi: { esercizio: string; voce: 'CF1' | 'CF2' | 'PF1' | 'PF2'; importo: Centesimi }[];
  scadenzaCariche: DataISO;
}

/** Generatore pseudo-casuale deterministico (mulberry32). */
export function rng(seme: number) {
  let a = seme >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOMI = [
  'Giulia',
  'Marco',
  'Francesca',
  'Luca',
  'Sara',
  'Alessandro',
  'Chiara',
  'Andrea',
  'Elena',
  'Matteo',
  'Valentina',
  'Davide',
  'Martina',
  'Simone',
  'Anna',
  'Paolo',
  'Laura',
  'Giorgio',
  'Silvia',
  'Roberto',
  'Federica',
  'Stefano',
  'Paola',
  'Riccardo',
  'Elisa',
  'Fabio',
  'Maria',
  'Giovanni',
  'Rita',
  'Carlo',
  'Lucia',
  'Antonio',
  'Teresa',
  'Franco',
  'Beatrice',
  'Nicola',
  'Irene',
  'Massimo',
  'Daniela',
  'Pietro',
  'Marta',
  'Enrico',
  'Cristina',
  'Sergio',
  'Rosa',
];
const COGNOMI = [
  'Rossi',
  'Bianchi',
  'Romano',
  'Colombo',
  'Ricci',
  'Marino',
  'Greco',
  'Bruno',
  'Gallo',
  'Conti',
  'De Luca',
  'Mancini',
  'Costa',
  'Giordano',
  'Rizzo',
  'Lombardi',
  'Moretti',
  'Barbieri',
  'Fontana',
  'Santoro',
  'Mariani',
  'Rinaldi',
  'Caruso',
  'Ferrara',
  'Galli',
  'Martini',
  'Leone',
  'Longo',
  'Gentile',
  'Martinelli',
  'Vitale',
  'Lombardo',
  'Serra',
  'Coppola',
  'De Santis',
  "D'Angelo",
  'Marchetti',
  'Parisi',
  'Villa',
  'Conte',
  'Ferraro',
  'Ferri',
  'Fabbri',
  'Bianco',
  'Marini',
];
const VIE = [
  'Via Roma',
  'Via Garibaldi',
  'Via Mazzini',
  'Corso Italia',
  'Via Verdi',
  'Via Dante',
  'Piazza Cavour',
  'Via XX Settembre',
  'Via Manzoni',
  'Via dei Mille',
];

/** Codice fiscale sintatticamente valido (con carattere di controllo corretto) per dati fittizi. */
export function codiceFiscaleFittizio(
  nome: string,
  cognome: string,
  nascita: DataISO,
  femmina: boolean,
  seme: number,
): string {
  const cons = (s: string) =>
    s
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .replace(/[AEIOU]/g, '');
  const voc = (s: string) => s.toUpperCase().replace(/[^AEIOU]/g, '');
  const cod3 = (s: string, isNome: boolean) => {
    let c = cons(s);
    if (isNome && c.length >= 4) c = c[0] + c[2] + c[3];
    return (c + voc(s) + 'XXX').slice(0, 3);
  };
  const mesi = 'ABCDEHLMPRST';
  const giorno = Number(nascita.slice(8, 10)) + (femmina ? 40 : 0);
  const comuni = ['H501', 'F205', 'L219', 'A944', 'D612', 'G273', 'F839', 'C351'];
  const base =
    cod3(cognome, false) +
    cod3(nome, true) +
    nascita.slice(2, 4) +
    mesi[Number(nascita.slice(5, 7)) - 1] +
    String(giorno).padStart(2, '0') +
    comuni[seme % comuni.length];
  const DISPARI = [
    1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23,
  ];
  let somma = 0;
  for (let i = 0; i < 15; i++) {
    const ch = base[i];
    const v = /\d/.test(ch) ? Number(ch) : ch.charCodeAt(0) - 65;
    somma += i % 2 === 0 ? (/\d/.test(ch) ? DISPARI[Number(ch)] : DISPARI[v]) : v;
  }
  return base + String.fromCharCode(65 + (somma % 26));
}

export function generaDatiDemo(oggi: DataISO, seme = 2026): DatiDemo {
  const r = rng(seme);
  const intero = (min: number, max: number) => min + Math.floor(r() * (max - min + 1));
  const scegli = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const annoCorrente = Number(oggi.slice(0, 4));
  const annoPrec = annoCorrente - 1;
  const A = String(annoPrec);
  const B = String(annoCorrente);
  const fino = (d: DataISO) => d <= oggi;
  const d = (anno: number, mese: number, giorno: number) =>
    `${anno}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;

  const ente: Ente = {
    denominazione: 'Associazione Demo APS',
    codiceFiscale: '97000000014',
    partitaIva: null,
    indirizzo: 'Via Roma 12',
    cap: '40121',
    comune: 'Bologna',
    provincia: 'BO',
    email: 'info@associazionedemo.it',
    telefono: '051 0000000',
    formaGiuridica: 'APS',
    sezioneRunts: 'b) Associazioni di promozione sociale',
    numeroRepertorio: '123456',
    personalitaGiuridica: false,
    impresaSociale: false,
    attivitaCommercialePrevalente: false,
    inizioEsercizio: '01-01',
    logo: null,
  };

  const conti = [
    { chiave: 'cassa', nome: 'Cassa contanti', tipo: 'cassa' as const, iban: null },
    {
      chiave: 'banca',
      nome: 'Conto corrente BCC',
      tipo: 'banca' as const,
      iban: 'IT60X0542811101000000123456',
    },
    { chiave: 'posta', nome: 'Conto BancoPosta', tipo: 'posta' as const, iban: null },
  ];

  // --- persone e soci
  const persone: DatiDemo['persone'] = [];
  const soci: DatiDemo['soci'] = [];
  const NUM_SOCI = 42;
  for (let i = 0; i < NUM_SOCI; i++) {
    const nome = NOMI[i % NOMI.length];
    const cognome = COGNOMI[(i * 7) % COGNOMI.length];
    const femmina = /a$/.test(nome) && nome !== 'Luca' && nome !== 'Andrea';
    const nascita = d(intero(1945, 2003), intero(1, 12), intero(1, 28));
    const chiave = `p${i + 1}`;
    persone.push({
      chiave,
      tipo: 'fisica',
      nome,
      cognome,
      ragioneSociale: null,
      codiceFiscale: codiceFiscaleFittizio(nome, cognome, nascita, femmina, i),
      dataNascita: nascita,
      luogoNascita: scegli([
        'Bologna',
        'Modena',
        'Ferrara',
        'Imola',
        'Casalecchio di Reno',
        'Roma',
        'Napoli',
      ]),
      indirizzo: `${scegli(VIE)} ${intero(1, 120)}`,
      cap: '40121',
      comune: 'Bologna',
      provincia: 'BO',
      email: `${nome.toLowerCase()}.${cognome.toLowerCase().replace(/[^a-z]/g, '')}@esempio.it`,
      telefono: `3${intero(20, 49)} ${intero(100, 999)} ${intero(1000, 9999)}`,
    });
    const fondatore = i < 5;
    const ammissione = fondatore
      ? d(2019, 3, 15)
      : i < 34
        ? d(intero(2020, annoPrec), intero(1, 12), intero(1, 28))
        : d(annoCorrente, intero(1, 6), intero(1, 28));
    const domanda = aggiungiGiorni(ammissione, -intero(7, 30));
    const inAttesa = i >= 40;
    let cess: string | null = null;
    let causa: CausaCessazione | null = null;
    if (i === 12 || i === 21) {
      cess = d(annoPrec, intero(9, 12), intero(1, 28));
      causa = 'recesso';
    }
    if (i === 30) {
      cess = d(annoCorrente, 2, 10);
      causa = 'decadenza';
    }
    soci.push({
      persona: chiave,
      numeroTessera: null, // assegnato in ordine di ammissione dal caricatore
      dataDomanda: inAttesa ? aggiungiGiorni(oggi, -intero(3, 20)) : domanda,
      dataAmmissione: inAttesa ? null : fino(ammissione) ? ammissione : d(annoCorrente, 1, 20),
      dataCessazione: cess,
      causaCessazione: causa,
      qualifica: fondatore ? 'Fondatore' : 'Ordinario',
    });
  }
  // soggetti giuridici (donatori/fornitori)
  persone.push({
    chiave: 'fond',
    tipo: 'giuridica',
    nome: '',
    cognome: '',
    ragioneSociale: 'Fondazione Esempio per il Territorio',
    codiceFiscale: '91000000017',
    dataNascita: null,
    luogoNascita: null,
    indirizzo: 'Piazza Maggiore 1',
    cap: '40124',
    comune: 'Bologna',
    provincia: 'BO',
    email: 'bandi@fondazioneesempio.it',
    telefono: null,
  });
  persone.push({
    chiave: 'impresa',
    tipo: 'giuridica',
    nome: '',
    cognome: '',
    ragioneSociale: 'Forno Esempio S.r.l.',
    codiceFiscale: '01234567897',
    dataNascita: null,
    luogoNascita: null,
    indirizzo: 'Via Indipendenza 40',
    cap: '40121',
    comune: 'Bologna',
    provincia: 'BO',
    email: null,
    telefono: null,
  });

  // --- quote
  const quote = [
    { esercizio: A, importo: 3000, scadenza: d(annoPrec, 3, 31) },
    { esercizio: B, importo: 3000, scadenza: d(annoCorrente, 3, 31) },
  ];
  const pagamentiQuote: DatiDemo['pagamentiQuote'] = [];
  soci.forEach((s, i) => {
    if (!s.dataAmmissione) return;
    for (const [anno, es] of [
      [annoPrec, A],
      [annoCorrente, B],
    ] as const) {
      if (s.dataAmmissione > d(anno, 12, 31)) continue;
      if (s.dataCessazione && s.dataCessazione < d(anno, 1, 1)) continue;
      const paga = anno === annoPrec ? i % 13 !== 7 : i % 4 !== 3 && i !== 30;
      if (!paga) continue;
      let data = d(anno, intero(1, 3), intero(1, 28));
      if (s.dataAmmissione > data) data = s.dataAmmissione;
      if (!fino(data)) continue;
      pagamentiQuote.push({
        persona: s.persona,
        esercizio: es,
        importo: 3000,
        data,
        conto: i % 3 === 0 ? 'banca' : 'cassa',
      });
    }
  });

  // --- volontari
  const attivitaVol = [
    'Doposcuola',
    'Laboratori creativi',
    'Accompagnamento anziani',
    'Organizzazione eventi',
    'Segreteria',
    'Banco alimentare',
    'Manutenzione sede',
  ];
  const volontari: DatiDemo['volontari'] = [];
  for (let i = 0; i < 14; i++) {
    const senzaAss = i === 4 || i === 11;
    volontari.push({
      persona: `p${i * 3 + 1}`,
      dataInizio: d(intero(2020, annoPrec), intero(1, 12), intero(1, 28)),
      dataFine: i === 9 ? d(annoPrec, 11, 30) : null,
      attivita: `${scegli(attivitaVol)}${r() > 0.5 ? `, ${scegli(attivitaVol).toLowerCase()}` : ''}`,
      assicurazioneCompagnia: senzaAss ? null : 'Assicurazioni Esempio S.p.A.',
      assicurazionePolizza: senzaAss ? null : 'RC-VOL-2026/0042',
      assicurazioneScadenza: senzaAss ? null : d(annoCorrente, 12, 31),
    });
  }

  // --- donazioni (generano anche il movimento in prima nota, categoria "Donazioni")
  const donazioni: DatiDemo['donazioni'] = [];
  const donatori = ['p3', 'p8', 'p15', 'p22', 'p27', 'p33', 'p36', 'fond', 'p10', 'p18'];
  donatori.forEach((p, i) => {
    for (const anno of [annoPrec, annoCorrente]) {
      const data = d(anno, intero(1, 12), intero(1, 28));
      if (!fino(data)) continue;
      const contanti = i === 4;
      donazioni.push({
        persona: p,
        data,
        tipo: 'denaro',
        importo: p === 'fond' ? 250000 : intero(2, 30) * 1000,
        metodo: contanti ? 'contanti' : scegli(['bonifico', 'bonifico', 'carta', 'assegno'] as const),
        conto: contanti ? 'cassa' : 'banca',
        descrizioneBeni: null,
        finalita: p === 'fond' ? 'Progetto doposcuola' : null,
        emettiRicevuta: true,
      });
    }
  });
  donazioni.push({
    persona: 'impresa',
    data: d(annoPrec, 12, 15),
    tipo: 'beni',
    importo: 45000,
    metodo: null,
    conto: null,
    descrizioneBeni: 'Panettoni e prodotti da forno per la festa di Natale (n. 60 pezzi)',
    finalita: 'Festa di Natale con le famiglie',
    emettiRicevuta: true,
  });

  // --- movimenti ricorrenti per entrambi gli anni
  const movimenti: DatiDemo['movimenti'] = [];
  const mov = (m: DatiDemo['movimenti'][number]) => {
    if (fino(m.data)) movimenti.push(m);
  };
  for (const anno of [annoPrec, annoCorrente]) {
    for (let mese = 1; mese <= 12; mese++) {
      mov({
        data: d(anno, mese, 5),
        tipo: 'uscita',
        conto: 'banca',
        importo: 45000,
        descrizione: `Affitto sede ${mese}/${anno}`,
        controparte: 'Immobiliare Esempio',
        categoria: 'Affitto sede',
      });
      if (mese % 2 === 0) {
        mov({
          data: d(anno, mese, 18),
          tipo: 'uscita',
          conto: 'banca',
          importo: intero(9000, 16000),
          descrizione: 'Bolletta luce e gas',
          controparte: 'Energia Esempio S.p.A.',
          categoria: 'Utenze (luce, gas, acqua, telefono)',
        });
      }
      mov({
        data: d(anno, mese, 22),
        tipo: 'uscita',
        conto: 'banca',
        importo: 2990,
        descrizione: 'Telefono e internet sede',
        controparte: 'Telefonia Esempio',
        categoria: 'Utenze (luce, gas, acqua, telefono)',
      });
      mov({
        data: d(anno, mese, 28),
        tipo: 'uscita',
        conto: 'banca',
        importo: 850,
        descrizione: 'Canone e commissioni conto corrente',
        controparte: 'BCC',
        categoria: 'Commissioni e spese bancarie',
      });
      if (mese % 3 === 0) {
        mov({
          data: d(anno, mese, 10),
          tipo: 'giroconto',
          conto: 'banca',
          contoDestinazione: 'cassa',
          importo: 30000,
          descrizione: 'Prelievo per piccole spese',
          controparte: null,
          categoria: null,
        });
      }
      if (mese !== 8) {
        mov({
          data: d(anno, mese, intero(6, 25)),
          tipo: 'uscita',
          conto: 'cassa',
          importo: intero(2500, 9000),
          descrizione: scegli([
            'Materiale per laboratori',
            'Acquisto materiale didattico doposcuola',
            'Spesa per merenda bambini',
          ]),
          controparte: null,
          categoria: 'Materiali per le attività',
        });
        mov({
          data: d(anno, mese, intero(6, 25)),
          tipo: 'entrata',
          conto: mese % 2 ? 'cassa' : 'banca',
          importo: intero(30, 90) * 1000,
          descrizione: scegli([
            'Iscrizioni corso di yoga',
            'Iscrizioni laboratorio teatrale',
            'Quote partecipazione gita sociale',
          ]),
          controparte: null,
          categoria: 'Corsi e attività per i soci',
        });
      }
      if (mese % 4 === 1) {
        mov({
          data: d(anno, mese, 12),
          tipo: 'uscita',
          conto: 'cassa',
          importo: intero(800, 2500),
          descrizione: 'Cancelleria e toner',
          controparte: 'Cartoleria Esempio',
          categoria: "Cancelleria e materiale d'ufficio",
        });
        mov({
          data: d(anno, mese, 20),
          tipo: 'uscita',
          conto: 'cassa',
          importo: intero(3000, 8000),
          descrizione: 'Rimborso spese chilometriche volontari',
          controparte: null,
          categoria: 'Rimborsi spese ai volontari',
        });
      }
    }
    mov({
      data: d(anno, 1, 31),
      tipo: 'uscita',
      conto: 'banca',
      importo: 62000,
      descrizione: `Assicurazione volontari ${anno} (polizza infortuni e RC)`,
      controparte: 'Assicurazioni Esempio S.p.A.',
      categoria: 'Assicurazione volontari',
    });
    mov({
      data: d(anno, 2, 15),
      tipo: 'uscita',
      conto: 'banca',
      importo: 12000,
      descrizione: `Quota affiliazione rete nazionale ${anno}`,
      controparte: 'Rete Esempio APS',
      categoria: 'Altre spese generali',
    });
    mov({
      data: d(anno, 4, 20),
      tipo: 'uscita',
      conto: 'banca',
      importo: 61000,
      descrizione: 'Commercialista: assistenza rendiconto e dichiarativi',
      controparte: 'Studio Esempio',
      categoria: 'Commercialista e consulenze',
    });
    mov({
      data: d(anno, 3, 3),
      tipo: 'uscita',
      conto: 'banca',
      importo: 9900,
      descrizione: 'Rinnovo dominio e hosting sito web',
      controparte: 'Hosting Esempio',
      categoria: 'Software, sito web e servizi online',
    });
    mov({
      data: d(anno, 6, 30),
      tipo: 'entrata',
      conto: 'banca',
      importo: 300000,
      descrizione: `Contributo Comune di Bologna – progetto estate ragazzi ${anno}`,
      controparte: 'Comune di Bologna',
      categoria: 'Contributi pubblici (Comune, Regione…)',
    });
    mov({
      data: d(anno, 10, 21),
      tipo: 'entrata',
      conto: 'banca',
      importo: anno === annoPrec ? 184520 : 201230,
      descrizione: `Accredito 5 per mille`,
      controparte: 'Ministero del Lavoro',
      categoria: '5 per mille',
    });
    mov({
      data: d(anno, 12, 31),
      tipo: 'entrata',
      conto: 'banca',
      importo: 312,
      descrizione: 'Interessi attivi conto corrente',
      controparte: 'BCC',
      categoria: 'Interessi bancari',
    });
    // festa d'estate: raccolta fondi occasionale
    mov({
      data: d(anno, 6, 14),
      tipo: 'uscita',
      conto: 'cassa',
      importo: 68000,
      descrizione: "Festa d'estate: acquisto cibo e bevande",
      controparte: 'Cash & Carry Esempio',
      categoria: 'Spese per eventi di raccolta fondi',
    });
    mov({
      data: d(anno, 6, 14),
      tipo: 'uscita',
      conto: 'banca',
      importo: 22000,
      descrizione: "Festa d'estate: noleggio service audio e SIAE",
      controparte: 'Service Esempio',
      categoria: 'Spese per eventi di raccolta fondi',
    });
    mov({
      data: d(anno, 6, 15),
      tipo: 'entrata',
      conto: 'cassa',
      importo: 241000,
      descrizione: "Festa d'estate: offerte raccolte",
      controparte: null,
      categoria: 'Raccolte fondi occasionali (eventi)',
    });
    mov({
      data: d(anno, 6, 16),
      tipo: 'giroconto',
      conto: 'cassa',
      contoDestinazione: 'banca',
      importo: 200000,
      descrizione: "Versamento incasso festa d'estate",
      controparte: null,
      categoria: null,
    });
    mov({
      data: d(anno, 12, 13),
      tipo: 'entrata',
      conto: 'cassa',
      importo: 92000,
      descrizione: 'Mercatino di Natale: offerte',
      controparte: null,
      categoria: 'Raccolte fondi occasionali (eventi)',
    });
    mov({
      data: d(anno, 9, 10),
      tipo: 'uscita',
      conto: 'banca',
      importo: 180000,
      descrizione: 'Educatrice doposcuola: compenso collaborazione',
      controparte: 'Collaboratrice Esempio',
      categoria: 'Compensi e personale',
    });
    mov({
      data: d(anno, 7, 2),
      tipo: 'uscita',
      conto: 'banca',
      importo: 120000,
      descrizione: 'Pullman e ingressi estate ragazzi',
      controparte: 'Trasporti Esempio',
      categoria: 'Servizi e consulenze per le attività',
    });
    mov({
      data: d(anno, 5, 9),
      tipo: 'entrata',
      conto: 'banca',
      importo: 80000,
      descrizione: 'Laboratori nelle scuole: rimborso da istituto comprensivo',
      controparte: 'Istituto Comprensivo Esempio',
      categoria: 'Convenzioni con enti pubblici',
    });
  }
  // eventi singoli
  mov({
    data: d(annoPrec, 11, 8),
    tipo: 'uscita',
    conto: 'banca',
    importo: 89900,
    descrizione: 'Acquisto computer portatile per segreteria',
    controparte: 'Informatica Esempio',
    categoria: 'Acquisto attrezzature e beni durevoli',
  });
  mov({
    data: d(annoPrec, 4, 4),
    tipo: 'uscita',
    conto: 'banca',
    importo: 23400,
    descrizione: 'IRAP saldo',
    controparte: 'Agenzia delle Entrate',
    categoria: 'Imposte e tasse',
  });
  mov({
    data: d(annoCorrente, 9, 2),
    tipo: 'uscita',
    conto: 'cassa',
    importo: 3500,
    descrizione: 'Ricarica estintore sede',
    controparte: null,
    categoria: null,
  });
  mov({
    data: d(annoCorrente, 9, 25),
    tipo: 'entrata',
    conto: 'cassa',
    importo: 5000,
    descrizione: 'Offerta libera visitatori',
    controparte: null,
    categoria: null,
  });

  // --- verbali
  const sede = `${ente.indirizzo}, ${ente.comune}`;
  const verbali: DatiDemo['verbali'] = [
    {
      organo: 'consiglio',
      tipo: 'verbale',
      data: d(annoPrec, 2, 10),
      luogo: sede,
      titolo: 'Ammissione di nuovi soci',
      testo: `Il Consiglio direttivo, riunito presso la sede, esamina le domande di ammissione pervenute e all'unanimità delibera di ammettere i nuovi soci, disponendone l'annotazione nel libro dei soci.`,
    },
    {
      organo: 'assemblea',
      tipo: 'convocazione',
      data: d(annoCorrente, 3, 30),
      luogo: sede,
      titolo: `Convocazione assemblea ordinaria – approvazione bilancio ${A}`,
      testo: `Ai soci di ${ente.denominazione}\n\nIl Presidente convoca l'assemblea ordinaria dei soci presso ${sede} in prima convocazione il giorno 27/04/${annoCorrente} alle ore 8:00 e in seconda convocazione il giorno 28/04/${annoCorrente} alle ore 20:30, con il seguente ordine del giorno:\n1. Approvazione del rendiconto per cassa dell'esercizio ${A};\n2. Varie ed eventuali.`,
    },
    {
      organo: 'assemblea',
      tipo: 'verbale',
      data: d(annoCorrente, 4, 28),
      luogo: sede,
      titolo: `Approvazione del rendiconto dell'esercizio ${A}`,
      testo: `Il giorno 28/04/${annoCorrente} alle ore 20:30, presso la sede, si è riunita in seconda convocazione l'assemblea ordinaria dei soci. Presiede Giulia Rossi, segretario Marco Bianchi. Sono presenti 24 soci su 38 aventi diritto.\n\nIl Presidente illustra il rendiconto per cassa dell'esercizio ${A}. Dopo discussione l'assemblea, all'unanimità, approva il rendiconto e dà mandato al Presidente di depositarlo presso il RUNTS entro 180 giorni dalla chiusura dell'esercizio.`,
    },
    {
      organo: 'consiglio',
      tipo: 'verbale',
      data: d(annoCorrente, 5, 12),
      luogo: sede,
      titolo: 'Programmazione attività estive',
      testo: "Il Consiglio approva il programma dell'estate ragazzi e la richiesta di contributo al Comune.",
    },
  ];

  return {
    ente,
    conti,
    esercizi: [
      { nome: A, dataInizio: d(annoPrec, 1, 1), dataFine: d(annoPrec, 12, 31), chiudi: true },
      { nome: B, dataInizio: d(annoCorrente, 1, 1), dataFine: d(annoCorrente, 12, 31), chiudi: false },
    ],
    saldiIniziali: [
      { conto: 'cassa', importo: 42000 },
      { conto: 'banca', importo: 835000 },
      { conto: 'posta', importo: 12500 },
    ],
    quote,
    persone,
    soci,
    pagamentiQuote,
    volontari,
    donazioni,
    movimenti: movimenti.sort((a, b) => a.data.localeCompare(b.data)),
    verbali,
    figurativi: [
      { esercizio: A, voce: 'CF1', importo: 1250000 },
      { esercizio: A, voce: 'PF1', importo: 1250000 },
    ],
    scadenzaCariche: d(annoCorrente + 1, 4, 30),
  };
}
