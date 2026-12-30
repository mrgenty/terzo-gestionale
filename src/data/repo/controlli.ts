// SPDX-License-Identifier: EUPL-1.2
/**
 * Controlli per la chiusura guidata dell'esercizio. Raccoglie in un solo punto le verifiche di
 * tutti i moduli e le classifica: le anomalie "bloccanti" impediscono la chiusura, gli "avvisi" no.
 */
import { avvisoScelta } from '@/domain/ammissibilita';
import { formatQuota, verificaAttivitaDiverse } from '@/domain/attivitaDiverse';
import { controlli5x1000 } from '@/domain/cinquePerMille';
import { controlliRaccolte } from '@/domain/raccolte';
import { morosi } from '@/domain/soci';
import { formatEuro } from '@/domain/money';
import { formatData, oggiISO, type DataISO } from '@/domain/date';
import type { Db } from '../db';
import { analizzaRendiconto, chiudiEsercizio } from './rendiconti';
import { ErroreUtente } from './comune';
import { situazioneQuoteEsercizio } from './soci';
import { usciteSenzaGiustificativo } from './documenti';
import {
  elencoCinquePerMille,
  elencoRaccolte,
  imputazioniDi,
  occasionaliNonAttribuiti,
  rendicontoDiRaccolta,
  situazioneAnnualita,
} from './gestione';
import { leggiImpostazione } from './ente';
import { MODULI_PREDEFINITI, type ModuliEnte } from './gestione';

export type Gravita = 'bloccante' | 'avviso' | 'ok';

export interface Controllo {
  chiave: string;
  gravita: Gravita;
  messaggio: string;
  dettaglio?: string;
  /** Pagina dove sistemare il problema. */
  link?: string;
}

export interface SezioneControlli {
  chiave: string;
  titolo: string;
  descrizione: string;
  controlli: Controllo[];
}

export interface EsitoControlli {
  sezioni: SezioneControlli[];
  bloccanti: number;
  avvisi: number;
  esercizioChiuso: boolean;
}

const ok = (chiave: string, messaggio: string): Controllo => ({ chiave, gravita: 'ok', messaggio });

export async function controlliChiusura(
  db: Db,
  esercizioId: number,
  oggi: DataISO = oggiISO(),
): Promise<EsitoControlli> {
  const analisi = await analizzaRendiconto(db, esercizioId);
  const es = analisi.corrente.esercizio;
  const q = analisi.corrente.quadratura;
  const agg = analisi.corrente.aggregazione;
  const moduli = await leggiImpostazione<ModuliEnte>(db, 'moduli', MODULI_PREDEFINITI);

  // 1. registrazioni incomplete o incoerenti
  const registrazioni: Controllo[] = [];
  const nc = agg.nonCategorizzati.length + agg.mappaturaNonValida.length;
  registrazioni.push(
    nc
      ? {
          chiave: 'categorie',
          gravita: 'bloccante',
          messaggio:
            nc === 1
              ? '1 movimento senza categoria o con categoria non valida'
              : `${nc} movimenti senza categoria o con categoria non valida`,
          link: '/prima-nota?filtro=senza-categoria',
        }
      : ok('categorie', 'Tutti i movimenti hanno una categoria'),
  );
  const inc = analisi.incoerenti.tipoCategoria.length + analisi.incoerenti.fuoriEsercizio.length;
  registrazioni.push(
    inc
      ? {
          chiave: 'coerenza',
          gravita: 'bloccante',
          messaggio: `${inc} movimenti incoerenti`,
          dettaglio: "Categoria di tipo opposto al movimento, oppure data fuori dalle date dell'esercizio.",
          link: '/prima-nota',
        }
      : ok('coerenza', 'Nessun movimento incoerente'),
  );

  // 2. quadrature
  const quadrature: Controllo[] = [];
  quadrature.push(
    q.coerenteConAvanzo && q.girocontiBilanciati
      ? ok(
          'quadratura',
          `Saldo iniziale ${formatEuro(q.totaleIniziale)} + avanzo = saldo finale ${formatEuro(q.totaleFinale)}`,
        )
      : {
          chiave: 'quadratura',
          gravita: 'bloccante',
          messaggio: `I saldi non quadrano con il rendiconto (differenza ${formatEuro(q.differenzaAvanzo)})`,
          link: '/rendiconti',
        },
  );
  for (const s of q.contiNonQuadrati) {
    quadrature.push({
      chiave: `estratto-${s.contoId}`,
      gravita: 'bloccante',
      messaggio: `${s.nome}: il saldo calcolato differisce dall'estratto conto di ${formatEuro(s.differenza)}`,
      dettaglio: 'Manca qualche movimento, oppure un importo è sbagliato.',
      link: `/prima-nota?conto=${s.contoId}`,
    });
  }
  const senzaEstratto = q.saldi.filter((s) => s.saldoDichiarato == null);
  if (senzaEstratto.length) {
    quadrature.push({
      chiave: 'estratti-mancanti',
      gravita: 'avviso',
      messaggio: `Saldo dell'estratto conto non inserito per: ${senzaEstratto.map((s) => s.nome).join(', ')}`,
      dettaglio: 'Inseriscilo nella scheda Quadratura del rendiconto per un controllo completo.',
      link: '/rendiconti',
    });
  } else if (!q.contiNonQuadrati.length) {
    quadrature.push(ok('estratti', 'Tutti i saldi coincidono con gli estratti conto'));
  }
  if (q.cassaNegativa.length) {
    quadrature.push({
      chiave: 'cassa',
      gravita: 'bloccante',
      messaggio: 'La cassa contanti risulta negativa a fine esercizio',
      dettaglio: "Non è possibile spendere contanti che non si hanno: manca un'entrata o un prelievo.",
      link: '/prima-nota',
    });
  }

  // 3. quote associative
  const quote: Controllo[] = [];
  const sit = await situazioneQuoteEsercizio(db, esercizioId, oggi);
  const m = morosi(sit);
  quote.push(
    m.length
      ? {
          chiave: 'morosi',
          gravita: 'avviso',
          messaggio: `${m.length === 1 ? '1 socio non ha' : `${m.length} soci non hanno`} versato la quota (${formatEuro(m.reduce((t, x) => t + x.residuo, 0))})`,
          dettaglio:
            'Le quote non riscosse non entrano nel rendiconto per cassa: valuta solleciti o la decadenza prevista dallo statuto.',
          link: '/quote?filtro=morosi',
        }
      : ok('morosi', sit.length ? 'Tutte le quote dovute risultano versate' : 'Nessuna quota dovuta'),
  );

  // 4. documenti
  const documenti: Controllo[] = [];
  const senzaDoc = await usciteSenzaGiustificativo(db, esercizioId);
  documenti.push(
    senzaDoc.length
      ? {
          chiave: 'giustificativi',
          gravita: 'avviso',
          messaggio: `${senzaDoc.length === 1 ? '1 uscita' : `${senzaDoc.length} uscite`} senza giustificativo collegato (${formatEuro(senzaDoc.reduce((t, x) => t + x.importo, 0))})`,
          dettaglio:
            "Collega fatture, ricevute o scontrini dall'archivio documentale o dal pannello del movimento.",
          link: '/documenti',
        }
      : ok('giustificativi', 'Tutte le uscite hanno un giustificativo'),
  );

  // 5. raccolte fondi
  const raccolteControlli: Controllo[] = [];
  const raccolte = (await elencoRaccolte(db)).filter(
    (r) => r.dataInizio >= es.dataInizio && r.dataInizio <= es.dataFine,
  );
  const conRendiconto = await Promise.all(
    raccolte.map(async (r) => {
      const { rendiconto, imputazioni } = await rendicontoDiRaccolta(db, r.id);
      return { ...r, rendiconto, movimenti: imputazioni.length };
    }),
  );
  const nonAttribuiti = await occasionaliNonAttribuiti(db, esercizioId);
  const cr = controlliRaccolte({ raccolte: conRendiconto, occasionaliNonAttribuiti: nonAttribuiti });
  for (const [i, c] of cr.entries()) {
    raccolteControlli.push({
      chiave: `raccolta-${i}`,
      gravita: c.gravita,
      messaggio: c.messaggio,
      link: c.raccoltaId ? `/raccolte/${c.raccoltaId}` : '/raccolte',
    });
  }
  if (!cr.length) {
    raccolteControlli.push(
      ok(
        'raccolte',
        raccolte.some((r) => r.tipo === 'occasionale')
          ? raccolte.filter((r) => r.tipo === 'occasionale').length === 1
            ? 'Rendiconto della raccolta occasionale completo'
            : `Rendiconti delle ${raccolte.filter((r) => r.tipo === 'occasionale').length} raccolte occasionali completi`
          : "Nessuna raccolta fondi occasionale nell'esercizio",
      ),
    );
  }

  // 6. 5 per mille (solo se il modulo è attivo)
  const cinque: Controllo[] = [];
  if (moduli.cinquePerMille) {
    const annualita = await elencoCinquePerMille(db);
    for (const a of annualita) {
      const spese = await imputazioniDi(db, 'cinquepermille', a.id);
      const rilevante =
        (a.dataPercezione && a.dataPercezione >= es.dataInizio && a.dataPercezione <= es.dataFine) ||
        spese.some((s) => s.esercizioId === esercizioId);
      if (!rilevante) continue;
      const { situazione, incasso } = await situazioneAnnualita(db, a.id);
      for (const [i, c] of controlli5x1000(a, situazione, incasso, oggi).entries()) {
        cinque.push({
          chiave: `5x1000-${a.id}-${i}`,
          gravita: c.gravita,
          messaggio: c.messaggio,
          link: `/cinque-per-mille/${a.id}`,
        });
      }
      const speseSenzaDoc = spese.filter((s) => senzaDoc.some((d) => d.id === s.movimentoId));
      if (speseSenzaDoc.length) {
        cinque.push({
          chiave: `5x1000-${a.id}-doc`,
          gravita: 'avviso',
          messaggio: `5 per mille ${a.annoFinanziario}: ${speseSenzaDoc.length === 1 ? '1 spesa' : `${speseSenzaDoc.length} spese`} senza giustificativo (i giustificativi vanno conservati per 10 anni)`,
          link: `/cinque-per-mille/${a.id}`,
        });
      }
    }
    const liberi = await db.select<{ id: number; data: string }>(
      `SELECT m.id, m.data FROM movimenti m JOIN categorie c ON c.id = m.categoriaId
        WHERE m.esercizioId = ? AND c.voceD = 'EA5' AND m.storno = 0 AND NOT EXISTS (SELECT 1 FROM cinquePerMille p WHERE p.movimentoId = m.id)`,
      [esercizioId],
    );
    for (const l of liberi) {
      cinque.push({
        chiave: `5x1000-incasso-${l.id}`,
        gravita: 'avviso',
        messaggio: `Incasso del 5 per mille del ${formatData(l.data)} non collegato a un'annualità`,
        link: '/cinque-per-mille',
      });
    }
    if (!cinque.length)
      cinque.push(ok('5x1000', 'Nessun dato del 5 per mille da verificare in questo esercizio'));
  }

  // 7. rendiconto annuale
  const rendiconto: Controllo[] = [];
  const a = analisi.ammissibilita;
  if (!es.modello) {
    rendiconto.push({
      chiave: 'modello',
      gravita: 'avviso',
      messaggio: `Modello non ancora scelto: il programma suggerisce il ${a.consigliato === 'ORDINARIO' ? 'bilancio ordinario' : `Modello ${a.consigliato}`}`,
      link: '/rendiconti',
    });
  } else {
    const av = avvisoScelta(a, es.modello);
    rendiconto.push(
      av
        ? { chiave: 'modello', gravita: 'avviso', messaggio: av, link: '/rendiconti' }
        : ok('modello', `Modello ${es.modello} scelto e ammesso`),
    );
  }
  if (a.consigliato === 'ORDINARIO') {
    rendiconto.push({
      chiave: 'ordinario',
      gravita: 'avviso',
      messaggio:
        "In base alle entrate l'ente deve redigere il bilancio ordinario (Modelli A, B, C), che questo programma non genera.",
    });
  }
  if (!['certa', 'dichiarata'].includes(a.entrate.affidabilita ?? 'mancante')) {
    rendiconto.push({
      chiave: 'soglie',
      gravita: 'avviso',
      messaggio: 'Le entrate usate per le soglie non sono un dato certo',
      dettaglio: a.avvisi.join(' '),
      link: '/impostazioni',
    });
  }
  const attivitaDiverse = analisi.corrente.colonna.sezioni.B;
  if (attivitaDiverse.entrate || attivitaDiverse.uscite) {
    const test = verificaAttivitaDiverse(analisi.corrente.colonna);
    rendiconto.push({
      chiave: 'art6',
      gravita: 'avviso',
      messaggio:
        test && !test.secondarie
          ? 'I ricavi delle attività diverse superano sia il 30% delle entrate sia il 66% dei costi (DM 107/2021): non risultano secondarie'
          : 'Ci sono attività diverse (sezione B): documenta il loro carattere secondario e strumentale nella nota in calce (art. 13 c. 6 CTS)',
      dettaglio: test
        ? `Ricavi ${formatEuro(test.ricavi)}: ${formatQuota(test.quotaEntrate)} delle entrate complessive (limite 30%), ${formatQuota(test.quotaCosti)} dei costi complessivi con i figurativi (limite 66%). Basta rispettare uno dei due limiti.`
        : undefined,
      link: '/rendiconti',
    });
  }

  if (analisi.corrente.colonna.totaleEntrateGestione > 100_000_00) {
    rendiconto.push({
      chiave: 'art14',
      gravita: 'avviso',
      messaggio:
        'Entrate oltre 100.000 €: pubblica ogni anno sul sito i compensi di organi di amministrazione e controllo, dirigenti e associati (art. 14 c. 2 CTS)',
      link: '/rendiconti',
    });
  }

  const sezioni: SezioneControlli[] = [
    {
      chiave: 'registrazioni',
      titolo: 'Registrazioni',
      descrizione: 'Movimenti completi e classificati correttamente',
      controlli: registrazioni,
    },
    {
      chiave: 'quadrature',
      titolo: 'Quadrature',
      descrizione: 'Saldi di cassa e banca coerenti con i movimenti',
      controlli: quadrature,
    },
    {
      chiave: 'quote',
      titolo: 'Quote associative',
      descrizione: 'Quote dovute e riscosse',
      controlli: quote,
    },
    {
      chiave: 'documenti',
      titolo: 'Documenti',
      descrizione: 'Giustificativi delle spese',
      controlli: documenti,
    },
    {
      chiave: 'raccolte',
      titolo: 'Raccolte fondi',
      descrizione: 'Rendiconti specifici delle raccolte occasionali (art. 87 c. 6 CTS)',
      controlli: raccolteControlli,
    },
    ...(moduli.cinquePerMille
      ? [
          {
            chiave: 'cinquepermille',
            titolo: '5 per mille',
            descrizione: "Coerenza con l'incasso, utilizzo e scadenze",
            controlli: cinque,
          },
        ]
      : []),
    {
      chiave: 'rendiconto',
      titolo: 'Rendiconto annuale',
      descrizione: 'Modello e verifiche finali',
      controlli: rendiconto,
    },
  ];
  const tutti = sezioni.flatMap((s) => s.controlli);
  return {
    sezioni,
    bloccanti: tutti.filter((c) => c.gravita === 'bloccante').length,
    avvisi: tutti.filter((c) => c.gravita === 'avviso').length,
    esercizioChiuso: es.stato === 'chiuso',
  };
}

/** Chiusura dalla procedura guidata: rifiutata se restano anomalie bloccanti. */
export async function chiudiEsercizioVerificato(
  db: Db,
  esercizioId: number,
  opzioni: { oggi?: DataISO; anticipata?: boolean } = {},
) {
  const esito = await controlliChiusura(db, esercizioId, opzioni.oggi);
  if (esito.bloccanti > 0) {
    throw new ErroreUtente(
      `Restano ${esito.bloccanti} anomalie bloccanti: risolvile prima di chiudere l'esercizio.`,
    );
  }
  return chiudiEsercizio(db, esercizioId, opzioni);
}
