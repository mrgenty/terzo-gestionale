// SPDX-License-Identifier: EUPL-1.2
/**
 * Piano dei conti predefinito per APS e ODV, già mappato sulle voci del Mod. D.
 * Viene copiato nella tabella `categorie` alla creazione dell'ente: da lì l'utente può
 * rinominare, aggiungere, disattivare e cambiare mappatura. Il codice non dipende da queste righe.
 *
 * Codici voce: U/E + sezione + numero (es. "UA2" = Uscite A) 2) Servizi). "IMP" e "IMP_INV" = Imposte.
 */
import type { Categoria } from '../types';

export type CategoriaPredefinita = Omit<Categoria, 'id' | 'attiva' | 'ordine'>;

const e = (
  nome: string,
  voceD: string,
  icona: string,
  paroleChiave = '',
  ruolo: Categoria['ruolo'] = null,
): CategoriaPredefinita => ({
  nome,
  tipo: 'entrata',
  voceD,
  icona,
  paroleChiave,
  ruolo,
});
const u = (nome: string, voceD: string, icona: string, paroleChiave = ''): CategoriaPredefinita => ({
  nome,
  tipo: 'uscita',
  voceD,
  icona,
  paroleChiave,
  ruolo: null,
});

export const PIANO_DEI_CONTI_PREDEFINITO: CategoriaPredefinita[] = [
  // ---------- ENTRATE
  e('Quote associative', 'EA1', 'id-card', 'quota,quote,tessera,tesseramento,iscrizione', 'quote'),
  e('Contributi dei soci per attività mutuali', 'EA2', 'handshake', 'mutuo,mutualistico'),
  e(
    'Corsi e attività per i soci',
    'EA3',
    'graduation-cap',
    'corso,laboratorio,iscrizione corso,gita,soggiorno',
  ),
  e(
    'Donazioni ed erogazioni liberali',
    'EA4',
    'heart-handshake',
    'donazione,erogazione liberale,offerta,liberalità',
    'donazioni',
  ),
  e('5 per mille', 'EA5', 'percent', '5x1000,cinque per mille,5 per mille'),
  e(
    'Contributi da privati, fondazioni e imprese',
    'EA6',
    'building',
    'fondazione,bando,contributo privato,sponsor',
  ),
  e('Servizi e attività per non soci', 'EA7', 'users', 'servizio,biglietto,ingresso,prestazione'),
  e(
    'Contributi pubblici (Comune, Regione…)',
    'EA8',
    'landmark',
    'comune,regione,provincia,contributo pubblico,ministero',
  ),
  e(
    'Convenzioni con enti pubblici',
    'EA9',
    'file-signature',
    'convenzione,affidamento,contratto pubblico,asl',
  ),
  e('Altre entrate istituzionali', 'EA10', 'circle-plus', 'rimborso,varie'),
  e('Attività diverse: vendite e servizi', 'EB3', 'store', 'bar,vendita,sponsorizzazione,pubblicità'),
  e('Raccolte fondi abituali', 'EC1', 'piggy-bank', 'raccolta fondi,salvadanaio,campagna'),
  e(
    'Raccolte fondi occasionali (eventi)',
    'EC2',
    'party-popper',
    'festa,cena,lotteria,sagra,evento,mercatino,tombola',
  ),
  e('Interessi bancari', 'ED1', 'banknote', 'interessi,interessi attivi,competenze'),
  e('Affitti attivi', 'ED3', 'house', 'affitto attivo,locazione attiva'),
  e('Rimborsi distacco personale', 'EE1', 'user-round-check', 'distacco'),
  e('Altre entrate di supporto generale', 'EE2', 'circle-dot', ''),
  e(
    'Prestiti e finanziamenti ricevuti',
    'EINV4',
    'hand-coins',
    'prestito ricevuto,finanziamento,mutuo ricevuto',
  ),
  e('Vendita di beni durevoli', 'EINV1', 'package-open', 'vendita attrezzatura,alienazione'),

  // ---------- USCITE
  u(
    'Materiali per le attività',
    'UA1',
    'shopping-basket',
    'materiale,cancelleria attività,alimentari,acquisto,spesa',
  ),
  u(
    'Servizi e consulenze per le attività',
    'UA2',
    'wrench',
    'servizio,consulenza,trasporto,tipografia,stampa',
  ),
  u('Assicurazione volontari', 'UA2', 'shield-check', 'assicurazione,polizza,volontari,infortuni,rc'),
  u('Affitto spazi per le attività', 'UA3', 'key-round', 'noleggio,affitto sala,locazione,sala'),
  u(
    'Compensi e personale',
    'UA4',
    'briefcase',
    'stipendio,compenso,collaboratore,f24 contributi,inps,busta paga',
  ),
  u(
    'Rimborsi spese ai volontari',
    'UA5',
    'receipt',
    'rimborso volontari,rimborso spese,rimborso km,chilometrico',
  ),
  u('Altre uscite per le attività', 'UA5', 'circle-minus', 'varie'),
  u('Attività diverse: acquisti e servizi', 'UB2', 'store', 'bar,acquisti bar,merce'),
  u('Spese per raccolte fondi abituali', 'UC1', 'piggy-bank', 'raccolta fondi'),
  u(
    'Spese per eventi di raccolta fondi',
    'UC2',
    'party-popper',
    'festa,cena,lotteria,sagra,evento,mercatino,siae',
  ),
  u(
    'Commissioni e spese bancarie',
    'UD1',
    'landmark',
    'commissioni,canone conto,spese bancarie,bollo,imposta di bollo,tenuta conto',
  ),
  u('Spese su immobili di proprietà', 'UD3', 'house', 'manutenzione immobile,condominio'),
  u("Cancelleria e materiale d'ufficio", 'UE1', 'pencil', 'cancelleria,toner,carta,francobolli'),
  u(
    'Utenze (luce, gas, acqua, telefono)',
    'UE2',
    'zap',
    'enel,luce,gas,acqua,telefono,internet,bolletta,utenze,tim,vodafone',
  ),
  u('Commercialista e consulenze', 'UE2', 'calculator', 'commercialista,consulente,caf,notaio,paghe'),
  u('Software, sito web e servizi online', 'UE2', 'globe', 'sito,dominio,hosting,software,abbonamento'),
  u('Affitto sede', 'UE3', 'building-2', 'affitto,canone,locazione sede,pigione'),
  u('Personale amministrativo', 'UE4', 'briefcase', 'segreteria'),
  u(
    'Altre spese generali',
    'UE5',
    'circle-minus',
    'quota affiliazione,affiliazione,rete,varie,valori bollati',
  ),
  u('Imposte e tasse', 'IMP', 'scale', 'irap,ires,imposta,tassa,tari,imu'),
  u(
    'Acquisto attrezzature e beni durevoli',
    'UINV1',
    'monitor',
    'computer,attrezzatura,mobili,arredi,furgone',
  ),
  u('Restituzione di prestiti', 'UINV4', 'hand-coins', 'rata,restituzione prestito,mutuo'),
];

/** Icone selezionabili dall'utente per le categorie (nomi lucide). */
export const ICONE_CATEGORIE = [
  'id-card',
  'handshake',
  'graduation-cap',
  'heart-handshake',
  'percent',
  'building',
  'users',
  'landmark',
  'file-signature',
  'circle-plus',
  'store',
  'piggy-bank',
  'party-popper',
  'banknote',
  'house',
  'user-round-check',
  'circle-dot',
  'hand-coins',
  'package-open',
  'shopping-basket',
  'wrench',
  'shield-check',
  'key-round',
  'briefcase',
  'receipt',
  'circle-minus',
  'pencil',
  'zap',
  'calculator',
  'globe',
  'building-2',
  'scale',
  'monitor',
  'car',
  'utensils',
  'music',
  'book-open',
  'heart-pulse',
  'trees',
  'bike',
  'paintbrush',
  'printer',
  'phone',
  'truck',
  'gift',
  'camera',
] as const;
