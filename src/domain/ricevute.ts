// SPDX-License-Identifier: EUPL-1.2
/**
 * Contenuto delle ricevute per erogazioni liberali (art. 83 D.Lgs. 117/2017).
 * Detrazioni e deduzioni spettano per le erogazioni in denaro solo se il pagamento è tracciabile
 * (banca, posta, carte, assegni); per i beni vale il DM 28/11/2019 sulla valorizzazione.
 */
import { formatData } from './date';
import { formatEuro, importoInLettere } from './money';
import { formatNumeroRicevuta } from './numerazione';
import { METODI_PAGAMENTO, nomePersona, type Donazione, type Ente, type Persona } from './types';

export interface ContenutoRicevuta {
  numero: string;
  titolo: string;
  intestazioneEnte: string[];
  paragrafi: string[];
  dettagli: [string, string][];
  avvertenze: string[];
  luogoData: string;
  tracciabile: boolean;
}

export function contenutoRicevuta(
  ente: Pick<
    Ente,
    | 'denominazione'
    | 'codiceFiscale'
    | 'indirizzo'
    | 'cap'
    | 'comune'
    | 'provincia'
    | 'sezioneRunts'
    | 'numeroRepertorio'
    | 'formaGiuridica'
  >,
  donatore: Pick<
    Persona,
    | 'tipo'
    | 'nome'
    | 'cognome'
    | 'ragioneSociale'
    | 'codiceFiscale'
    | 'indirizzo'
    | 'cap'
    | 'comune'
    | 'provincia'
  >,
  d: Pick<
    Donazione,
    | 'data'
    | 'tipo'
    | 'importo'
    | 'descrizioneBeni'
    | 'metodo'
    | 'finalita'
    | 'ricevutaNumero'
    | 'ricevutaAnno'
    | 'ricevutaData'
  >,
): ContenutoRicevuta {
  const metodo = METODI_PAGAMENTO.find((m) => m.valore === d.metodo);
  const tracciabile = d.tipo === 'beni' ? true : Boolean(metodo?.tracciabile);
  const numero =
    d.ricevutaNumero && d.ricevutaAnno ? formatNumeroRicevuta(d.ricevutaNumero, d.ricevutaAnno) : '—';
  const nome = nomePersona(donatore);
  const residenza = [
    donatore.indirizzo,
    [donatore.cap, donatore.comune, donatore.provincia ? `(${donatore.provincia})` : '']
      .filter(Boolean)
      .join(' '),
  ]
    .filter(Boolean)
    .join(', ');
  const runts =
    ente.numeroRepertorio || ente.sezioneRunts
      ? `Iscritto al RUNTS${ente.sezioneRunts ? `, sezione ${ente.sezioneRunts}` : ''}${ente.numeroRepertorio ? `, n. repertorio ${ente.numeroRepertorio}` : ''}`
      : '';
  const paragrafi: string[] = [];
  if (d.tipo === 'denaro') {
    paragrafi.push(
      `L'ente ${ente.denominazione} dichiara di aver ricevuto da ${nome}${donatore.codiceFiscale ? `, codice fiscale ${donatore.codiceFiscale}` : ''}${residenza ? `, ${residenza}` : ''}, a titolo di erogazione liberale in denaro, la somma di ${formatEuro(d.importo)} (euro ${importoInLettere(d.importo)}).`,
    );
  } else {
    paragrafi.push(
      `L'ente ${ente.denominazione} dichiara di aver ricevuto da ${nome}${donatore.codiceFiscale ? `, codice fiscale ${donatore.codiceFiscale}` : ''}${residenza ? `, ${residenza}` : ''}, a titolo di erogazione liberale in natura, i seguenti beni: ${d.descrizioneBeni ?? '[descrizione dei beni]'}, per un valore dichiarato di ${formatEuro(d.importo)} (euro ${importoInLettere(d.importo)}).`,
    );
  }
  paragrafi.push(
    "L'erogazione è effettuata a titolo gratuito, senza alcuna controprestazione, ed è destinata allo svolgimento delle attività statutarie di interesse generale dell'ente" +
      (d.finalita ? `, in particolare: ${d.finalita}.` : '.'),
  );
  paragrafi.push(
    "L'ente dichiara di essere un ente del Terzo settore e che l'erogazione può beneficiare delle agevolazioni previste dall'art. 83 del D.Lgs. 3 luglio 2017, n. 117, nei limiti e alle condizioni di legge.",
  );
  paragrafi.push(
    "Documento esente dall'imposta di bollo ai sensi dell'art. 82, comma 5, del D.Lgs. 3 luglio 2017, n. 117.",
  );
  const dettagli: [string, string][] = [
    ["Data dell'erogazione", formatData(d.data)],
    ['Importo', formatEuro(d.importo)],
  ];
  if (d.tipo === 'denaro') dettagli.push(['Modalità di pagamento', metodo?.etichetta ?? 'Non indicata']);
  const avvertenze: string[] = [];
  if (d.tipo === 'denaro' && !tracciabile) {
    avvertenze.push(
      'Pagamento non tracciabile: le erogazioni in contanti NON danno diritto alla detrazione né alla deduzione (art. 83 commi 1 e 2 D.Lgs. 117/2017).',
    );
  }
  if (d.tipo === 'beni') {
    avvertenze.push(
      'Per le erogazioni in natura il valore va determinato e documentato secondo il DM 28 novembre 2019; per beni di valore superiore a 30.000 euro serve una perizia giurata.',
    );
  }
  return {
    numero,
    titolo: `Ricevuta per erogazione liberale n. ${numero}`,
    intestazioneEnte: [
      ente.denominazione,
      `Codice fiscale ${ente.codiceFiscale}`,
      [
        ente.indirizzo,
        [ente.cap, ente.comune, ente.provincia ? `(${ente.provincia})` : ''].filter(Boolean).join(' '),
      ]
        .filter(Boolean)
        .join(', '),
      runts,
    ].filter(Boolean),
    paragrafi,
    dettagli,
    avvertenze,
    luogoData: `${ente.comune}, ${formatData(d.ricevutaData ?? d.data)}`,
    tracciabile,
  };
}
