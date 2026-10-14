// SPDX-License-Identifier: EUPL-1.2
/** Spiegazioni in linguaggio semplice dei termini tecnici mostrati nell'interfaccia. */
export const GLOSSARIO = {
  primaNota: {
    termine: 'Prima nota',
    spiegazione: "Il quaderno dei soldi dell'associazione: ogni entrata e ogni uscita, in ordine di data.",
  },
  giroconto: {
    termine: 'Giroconto',
    spiegazione:
      "Spostamento di soldi tra due conti dell'associazione (es. prelievo dalla banca alla cassa). Non è né un'entrata né un'uscita.",
  },
  esercizio: {
    termine: 'Esercizio',
    spiegazione:
      "Il periodo di 12 mesi a cui si riferisce il bilancio. Di solito coincide con l'anno solare.",
  },
  rendiconto: {
    termine: 'Rendiconto per cassa',
    spiegazione:
      "Il bilancio semplificato degli enti piccoli: riporta i soldi effettivamente entrati e usciti nell'anno, divisi per tipo.",
  },
  modelloD: {
    termine: 'Modello D',
    spiegazione:
      'Lo schema ministeriale del rendiconto per cassa, con tutte le voci in dettaglio. Per enti senza personalità giuridica con entrate fino a 300.000 €.',
  },
  modelloE: {
    termine: 'Modello E',
    spiegazione:
      'La versione aggregata del Modello D, con un solo totale per sezione. Per tutti gli enti con entrate fino a 60.000 €, dai bilanci 2026.',
  },
  personalitaGiuridica: {
    termine: 'Personalità giuridica',
    spiegazione:
      "L'ente è \"riconosciuto\": ha un patrimonio separato da quello dei soci. Lo sai se l'atto costitutivo o il RUNTS lo indicano. Le fondazioni ce l'hanno sempre.",
  },
  runts: {
    termine: 'RUNTS',
    spiegazione:
      "Registro unico nazionale del Terzo settore: l'elenco pubblico degli enti del Terzo settore.",
  },
  figurativi: {
    termine: 'Costi e proventi figurativi',
    spiegazione:
      "Il valore di ciò che l'ente riceve o usa senza pagare (es. ore dei volontari, sala in comodato). Si indicano a parte, sono facoltativi e non sono soldi veri.",
  },
  avanzo: {
    termine: 'Avanzo/disavanzo',
    spiegazione: 'Entrate meno uscite. Se il numero è positivo è un avanzo, se è negativo è un disavanzo.',
  },
  quadratura: {
    termine: 'Quadratura',
    spiegazione:
      'Il controllo che i conti tornino: saldo di inizio anno + entrate − uscite deve dare il saldo di fine anno.',
  },
  attivitaDiverse: {
    termine: 'Attività diverse',
    spiegazione:
      'Attività secondarie e strumentali rispetto a quelle di interesse generale (art. 6 CTS), es. un bar interno. Lo statuto deve prevederle.',
  },
  raccoltaFondi: {
    termine: 'Raccolta fondi',
    spiegazione:
      'Iniziative per raccogliere denaro: abituali (es. campagne continue) o occasionali (es. una festa o una cena benefica).',
  },
  erogazioneLiberale: {
    termine: 'Erogazione liberale',
    spiegazione: 'Una donazione: denaro o beni dati gratuitamente, senza ricevere nulla in cambio.',
  },
  tracciabile: {
    termine: 'Pagamento tracciabile',
    spiegazione:
      'Bonifico, carta, assegno o bollettino: lasciano traccia bancaria. Solo così il donatore può detrarre o dedurre la donazione.',
  },
  morosi: {
    termine: 'Morosi',
    spiegazione: 'Soci che non hanno ancora pagato la quota annuale dopo la scadenza.',
  },
  saldoIniziale: {
    termine: 'Saldo iniziale',
    spiegazione: "Quanti soldi c'erano sul conto o in cassa il primo giorno dell'esercizio.",
  },
  voceMinisteriale: {
    termine: 'Voce del rendiconto',
    spiegazione:
      'La riga del modello ministeriale in cui finiscono i movimenti di questa categoria. Il programma propone già quella giusta.',
  },
} as const;

export type ChiaveGlossario = keyof typeof GLOSSARIO;
