// SPDX-License-Identifier: EUPL-1.2
/** Tipi delle entità di dominio. Importi in centesimi, date in ISO "aaaa-mm-gg". */
import type { Centesimi } from './money';
import type { DataISO } from './date';

export type FormaGiuridica =
  | 'APS'
  | 'ODV'
  | 'ETS'
  | 'ENTE_FILANTROPICO'
  | 'RETE_ASSOCIATIVA'
  | 'SOMS'
  | 'FONDAZIONE'
  | 'ALTRO';

export const FORME_GIURIDICHE: { valore: FormaGiuridica; etichetta: string }[] = [
  { valore: 'APS', etichetta: 'Associazione di promozione sociale (APS)' },
  { valore: 'ODV', etichetta: 'Organizzazione di volontariato (ODV)' },
  { valore: 'ETS', etichetta: 'Altro ente del Terzo settore (associazione)' },
  { valore: 'FONDAZIONE', etichetta: 'Fondazione del Terzo settore' },
  { valore: 'ENTE_FILANTROPICO', etichetta: 'Ente filantropico' },
  { valore: 'RETE_ASSOCIATIVA', etichetta: 'Rete associativa' },
  { valore: 'SOMS', etichetta: 'Società di mutuo soccorso' },
  { valore: 'ALTRO', etichetta: 'Altro' },
];

export const SEZIONI_RUNTS = [
  'a) Organizzazioni di volontariato',
  'b) Associazioni di promozione sociale',
  'c) Enti filantropici',
  'd) Imprese sociali, incluse le cooperative sociali',
  'e) Reti associative',
  'f) Società di mutuo soccorso',
  'g) Altri enti del Terzo settore',
] as const;

export interface Ente {
  denominazione: string;
  codiceFiscale: string;
  partitaIva: string | null;
  indirizzo: string;
  cap: string;
  comune: string;
  provincia: string;
  email: string | null;
  telefono: string | null;
  formaGiuridica: FormaGiuridica;
  sezioneRunts: string | null;
  numeroRepertorio: string | null;
  personalitaGiuridica: boolean;
  /** Impresa sociale (D.Lgs. 112/2017): esclusa dai modelli per cassa. */
  impresaSociale: boolean;
  /** Attività esercitata esclusivamente o principalmente in forma d'impresa commerciale (art. 13 c. 5 CTS). */
  attivitaCommercialePrevalente: boolean;
  /** Giorno e mese di inizio esercizio, "mm-gg" (es. "01-01" per esercizio solare). */
  inizioEsercizio: string;
  logo: string | null;
}

export type StatoEsercizio = 'aperto' | 'chiuso';
export type ModelloRendiconto = 'D' | 'E';

export interface Esercizio {
  id: number;
  nome: string;
  dataInizio: DataISO;
  dataFine: DataISO;
  stato: StatoEsercizio;
  chiusoIl: string | null;
  /** Modello scelto dall'ente per il rendiconto di questo esercizio (null = non ancora scelto). */
  modello: ModelloRendiconto | null;
  /** Entrate dell'esercizio precedente, se l'ente non le ha in archivio (per le soglie). */
  entratePrecedentiDichiarate: Centesimi | null;
  /** Primo esercizio di vita dell'ente: non esiste un esercizio precedente. */
  primoEsercizio: boolean;
}

export type TipoConto = 'cassa' | 'banca' | 'posta' | 'altro';

export interface Conto {
  id: number;
  nome: string;
  tipo: TipoConto;
  iban: string | null;
  attivo: boolean;
  ordine: number;
}

export interface SaldoIniziale {
  contoId: number;
  esercizioId: number;
  importo: Centesimi;
}

export type TipoCategoria = 'entrata' | 'uscita';

export interface Categoria {
  id: number;
  nome: string;
  tipo: TipoCategoria;
  /** Codice voce del Mod. D (vedi config/modelloD.ts). */
  voceD: string;
  icona: string;
  /** Parole chiave per il suggerimento automatico, separate da virgola. */
  paroleChiave: string;
  attiva: boolean;
  ordine: number;
  /** Uso speciale: quote associative e donazioni sono collegate ai rispettivi moduli. */
  ruolo: 'quote' | 'donazioni' | null;
}

export type TipoMovimento = 'entrata' | 'uscita' | 'giroconto';

export interface Movimento {
  id: number;
  esercizioId: number;
  data: DataISO;
  tipo: TipoMovimento;
  contoId: number;
  /** Solo per i giroconti: conto di destinazione. */
  contoDestinazioneId: number | null;
  importo: Centesimi;
  descrizione: string;
  controparte: string | null;
  categoriaId: number | null;
  /** Rimborso o storno: riduce una categoria del tipo opposto (vedi domain/storni.ts). */
  storno: boolean;
  allegato: string | null;
  origine: 'manuale' | 'quota' | 'donazione' | 'import' | 'demo';
  origineId: number | null;
}

export interface Persona {
  id: number;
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
  note: string | null;
  anonimizzata: boolean;
}

export type CausaCessazione = 'recesso' | 'esclusione' | 'decesso' | 'decadenza';
export type StatoSocio = 'in_attesa' | 'attivo' | 'cessato' | 'respinto';

export interface Socio {
  id: number;
  personaId: number;
  numeroTessera: number | null;
  dataDomanda: DataISO | null;
  dataAmmissione: DataISO | null;
  dataCessazione: DataISO | null;
  causaCessazione: CausaCessazione | null;
  qualifica: string;
  stato: StatoSocio;
}

export interface QuotaEsercizio {
  esercizioId: number;
  importo: Centesimi;
  scadenza: DataISO;
}

export interface PagamentoQuota {
  id: number;
  socioId: number;
  esercizioId: number;
  importo: Centesimi;
  data: DataISO;
  contoId: number;
  movimentoId: number | null;
}

export interface Volontario {
  id: number;
  /** Numero di iscrizione progressivo nel registro: assegnato una volta, non cambia più. */
  numero: number;
  personaId: number;
  socioId: number | null;
  dataInizio: DataISO;
  dataFine: DataISO | null;
  attivita: string;
  assicurazioneCompagnia: string | null;
  assicurazionePolizza: string | null;
  assicurazioneScadenza: DataISO | null;
  note: string | null;
}

export type TipoDonazione = 'denaro' | 'beni';
export type MetodoPagamento =
  | 'bonifico'
  | 'carta'
  | 'assegno'
  | 'bollettino'
  | 'elettronico'
  | 'contanti'
  | 'altro';

export const METODI_PAGAMENTO: { valore: MetodoPagamento; etichetta: string; tracciabile: boolean }[] = [
  { valore: 'bonifico', etichetta: 'Bonifico bancario o postale', tracciabile: true },
  { valore: 'carta', etichetta: 'Carta di debito, credito o prepagata', tracciabile: true },
  { valore: 'assegno', etichetta: 'Assegno bancario o circolare', tracciabile: true },
  { valore: 'bollettino', etichetta: 'Bollettino postale', tracciabile: true },
  {
    valore: 'elettronico',
    etichetta: 'PayPal, Satispay o altro pagamento elettronico tracciabile',
    tracciabile: true,
  },
  { valore: 'contanti', etichetta: 'Contanti', tracciabile: false },
  { valore: 'altro', etichetta: 'Altro (non tracciabile)', tracciabile: false },
];

export interface Donazione {
  id: number;
  personaId: number;
  data: DataISO;
  tipo: TipoDonazione;
  importo: Centesimi;
  descrizioneBeni: string | null;
  metodo: MetodoPagamento | null;
  contoId: number | null;
  movimentoId: number | null;
  finalita: string | null;
  ricevutaNumero: number | null;
  ricevutaAnno: number | null;
  ricevutaData: DataISO | null;
}

export type Organo = 'assemblea' | 'consiglio';
export type TipoVerbale = 'convocazione' | 'verbale';

export interface Verbale {
  id: number;
  organo: Organo;
  tipo: TipoVerbale;
  numero: number | null;
  data: DataISO;
  luogo: string;
  titolo: string;
  testo: string;
}

export interface Scadenza {
  id: number;
  titolo: string;
  descrizione: string;
  data: DataISO;
  ricorrenza: 'nessuna' | 'annuale';
  categoria: 'bilancio' | 'runts' | 'fiscale' | 'assicurazione' | 'cariche' | 'altro';
  completata: boolean;
  /** Chiave delle scadenze precaricate, per non duplicarle. */
  chiave: string | null;
}

export type TipoConsenso = 'trattamento' | 'comunicazioni' | 'immagini';

export interface Consenso {
  id: number;
  personaId: number;
  tipo: TipoConsenso;
  prestato: boolean;
  data: DataISO;
  note: string | null;
}

export interface Figurativo {
  esercizioId: number;
  voce: 'CF1' | 'CF2' | 'PF1' | 'PF2';
  importo: Centesimi;
}

export const nomePersona = (p: Pick<Persona, 'tipo' | 'nome' | 'cognome' | 'ragioneSociale'>) =>
  p.tipo === 'giuridica' ? (p.ragioneSociale ?? '') : `${p.cognome} ${p.nome}`.trim();
