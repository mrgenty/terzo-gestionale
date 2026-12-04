// SPDX-License-Identifier: EUPL-1.2
/**
 * Modelli precompilati di convocazione e verbale. I segnaposto {{...}} vengono sostituiti
 * con i dati dell'ente; i campi tra [parentesi quadre] vanno completati dall'utente.
 */
import type { Organo, TipoVerbale } from '../types';

export interface ModelloVerbale {
  id: string;
  nome: string;
  organo: Organo;
  tipo: TipoVerbale;
  titolo: string;
  testo: string;
}

export const MODELLI_VERBALI: ModelloVerbale[] = [
  {
    id: 'conv-assemblea-bilancio',
    nome: 'Convocazione assemblea per approvazione bilancio',
    organo: 'assemblea',
    tipo: 'convocazione',
    titolo: 'Convocazione assemblea ordinaria – approvazione bilancio {{esercizio}}',
    testo: `Ai soci di {{ente}}

Il Presidente convoca l'assemblea ordinaria dei soci presso {{sede}}
in prima convocazione il giorno [data] alle ore [ora]
e, occorrendo, in seconda convocazione il giorno [data] alle ore [ora],
per discutere e deliberare sul seguente

ORDINE DEL GIORNO
1. Approvazione del rendiconto per cassa dell'esercizio {{esercizio}};
2. Approvazione del bilancio preventivo dell'esercizio successivo;
3. Varie ed eventuali.

Il rendiconto è a disposizione dei soci presso la sede nei quindici giorni che precedono l'assemblea.
Ogni socio può farsi rappresentare da un altro socio mediante delega scritta, nei limiti previsti dallo statuto.

{{luogo}}, {{data}}
Il Presidente
_______________________`,
  },
  {
    id: 'verb-assemblea-bilancio',
    nome: 'Verbale assemblea – approvazione bilancio',
    organo: 'assemblea',
    tipo: 'verbale',
    titolo: "Approvazione del rendiconto dell'esercizio {{esercizio}}",
    testo: `Il giorno {{data}} alle ore [ora], presso {{sede}}, si è riunita in [prima/seconda] convocazione l'assemblea ordinaria dei soci di {{ente}}, regolarmente convocata, per discutere e deliberare sul seguente ordine del giorno:
1. Approvazione del rendiconto per cassa dell'esercizio {{esercizio}};
2. Varie ed eventuali.

Assume la presidenza [nome del Presidente], che chiama a fungere da segretario [nome del Segretario].
Il Presidente constata che sono presenti, in proprio o per delega, n. [numero] soci su n. [numero] aventi diritto al voto, e dichiara l'assemblea validamente costituita.

Sul primo punto all'ordine del giorno il Presidente illustra il rendiconto per cassa dell'esercizio {{esercizio}}, redatto secondo il modello ministeriale, che chiude con un avanzo/disavanzo complessivo di euro [importo] e disponibilità liquide finali di euro [importo].
Dopo ampia discussione l'assemblea, con voti favorevoli n. [ ], contrari n. [ ], astenuti n. [ ],

DELIBERA
di approvare il rendiconto per cassa dell'esercizio {{esercizio}} e di dare mandato al Presidente di provvedere al deposito presso il Registro unico nazionale del Terzo settore entro 180 giorni dalla chiusura dell'esercizio (art. 48 c. 3 CTS).

Non essendovi altro da deliberare, l'assemblea è chiusa alle ore [ora].

Il Segretario                         Il Presidente
_______________________             _______________________`,
  },
  {
    id: 'verb-consiglio-ammissione',
    nome: 'Verbale consiglio direttivo – ammissione nuovi soci',
    organo: 'consiglio',
    tipo: 'verbale',
    titolo: 'Ammissione di nuovi soci',
    testo: `Il giorno {{data}} alle ore [ora], presso {{sede}}, si è riunito il Consiglio direttivo di {{ente}}.
Sono presenti i consiglieri: [nomi]. Assenti giustificati: [nomi].
Presiede [nome del Presidente]; funge da segretario [nome].

Il Presidente sottopone al Consiglio le domande di ammissione pervenute dai seguenti aspiranti soci:
[elenco nominativi e data della domanda]

Il Consiglio, verificato il possesso dei requisiti previsti dallo statuto e l'assenza di cause ostative, all'unanimità

DELIBERA
di ammettere quali soci le persone sopra elencate, con decorrenza dalla data odierna, e di disporne l'annotazione nel libro dei soci (art. 23 CTS).

Non essendovi altro da deliberare, la riunione è chiusa alle ore [ora].

Il Segretario                         Il Presidente
_______________________             _______________________`,
  },
  {
    id: 'conv-assemblea-cariche',
    nome: 'Convocazione assemblea per rinnovo cariche',
    organo: 'assemblea',
    tipo: 'convocazione',
    titolo: 'Convocazione assemblea – rinnovo delle cariche sociali',
    testo: `Ai soci di {{ente}}

Il Presidente convoca l'assemblea ordinaria dei soci presso {{sede}}
in prima convocazione il giorno [data] alle ore [ora]
e in seconda convocazione il giorno [data] alle ore [ora],
con il seguente

ORDINE DEL GIORNO
1. Relazione del Consiglio direttivo uscente;
2. Elezione del Consiglio direttivo per il mandato [anni];
3. [Elezione dell'organo di controllo, se previsto];
4. Varie ed eventuali.

Le candidature possono essere presentate entro il [data] presso la sede.

{{luogo}}, {{data}}
Il Presidente
_______________________`,
  },
  {
    id: 'verb-assemblea-cariche',
    nome: 'Verbale assemblea – rinnovo cariche',
    organo: 'assemblea',
    tipo: 'verbale',
    titolo: 'Rinnovo delle cariche sociali',
    testo: `Il giorno {{data}} alle ore [ora], presso {{sede}}, si è riunita l'assemblea ordinaria dei soci di {{ente}}, regolarmente convocata.
Presiede [nome]; funge da segretario [nome].
Sono presenti, in proprio o per delega, n. [numero] soci su n. [numero] aventi diritto.

Il Presidente illustra l'attività svolta dal Consiglio uscente e apre le operazioni di voto per l'elezione del nuovo Consiglio direttivo.
Al termine dello scrutinio risultano eletti:
[nome] – voti [n.]
[nome] – voti [n.]
[nome] – voti [n.]

L'assemblea prende atto e proclama eletti i candidati sopra indicati, che resteranno in carica per [anni] esercizi.
Gli eletti dichiarano di accettare la carica e di non trovarsi in situazioni di ineleggibilità.

Non essendovi altro da deliberare, l'assemblea è chiusa alle ore [ora].

Il Segretario                         Il Presidente
_______________________             _______________________`,
  },
  {
    id: 'verb-consiglio-generico',
    nome: 'Verbale consiglio direttivo – generico',
    organo: 'consiglio',
    tipo: 'verbale',
    titolo: 'Riunione del Consiglio direttivo',
    testo: `Il giorno {{data}} alle ore [ora], presso {{sede}}, si è riunito il Consiglio direttivo di {{ente}} per discutere il seguente ordine del giorno:
1. [argomento];
2. Varie ed eventuali.

Sono presenti: [nomi]. Presiede [nome]; funge da segretario [nome].

[Sintesi della discussione e delle decisioni]

Non essendovi altro da deliberare, la riunione è chiusa alle ore [ora].

Il Segretario                         Il Presidente
_______________________             _______________________`,
  },
];

export function compilaModello(testo: string, valori: Record<string, string>): string {
  return testo.replace(/\{\{(\w+)\}\}/g, (m, k: string) => valori[k] ?? m);
}

export const ETICHETTE_ORGANO: Record<Organo, string> = {
  assemblea: 'Assemblea dei soci',
  consiglio: 'Consiglio direttivo',
};
