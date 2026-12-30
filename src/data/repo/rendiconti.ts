// SPDX-License-Identifier: EUPL-1.2
/** Servizio rendiconti: raccoglie i dati di un esercizio e applica il dominio (calcolo, soglie, quadratura, chiusura). */
import {
  aggregaPerVoce,
  calcolaColonna,
  saldiPerTipo,
  type ColonnaRendiconto,
  type RisultatoAggregazione,
} from '@/domain/rendiconto/calcolo';
import { calcolaSaldi, verificaQuadratura, type EsitoQuadratura } from '@/domain/quadratura';
import {
  entrateRilevanti,
  scegliEntrateRiferimento,
  valutaAmmissibilita,
  type EsitoAmmissibilita,
} from '@/domain/ammissibilita';
import { pianificaChiusura, precedente, problemiBloccanti } from '@/domain/esercizi';
import { oggiISO, type DataISO } from '@/domain/date';
import type { Esercizio } from '@/domain/types';
import type { Db } from '../db';
import { ErroreUtente, inserisci, notificaModifica, registra } from './comune';
import {
  elencoCategorie,
  elencoConti,
  elencoEsercizi,
  leggiEnte,
  leggiEsercizio,
  parametriNormativi,
  saldiEsercizio,
} from './ente';
import { leggiFigurativi } from './registri';

export interface DatiColonna {
  esercizio: Esercizio;
  colonna: ColonnaRendiconto;
  aggregazione: RisultatoAggregazione;
  quadratura: EsitoQuadratura;
}

export async function calcolaEsercizio(db: Db, esercizioId: number): Promise<DatiColonna> {
  const esercizio = await leggiEsercizio(db, esercizioId);
  if (!esercizio) throw new ErroreUtente('Esercizio inesistente.');
  const [movimenti, categorie, conti, saldi, figurativi] = await Promise.all([
    db.select<{
      id: number;
      tipo: 'entrata' | 'uscita' | 'giroconto';
      importo: number;
      categoriaId: number | null;
      contoId: number;
      contoDestinazioneId: number | null;
    }>(
      'SELECT id, tipo, importo, categoriaId, contoId, contoDestinazioneId FROM movimenti WHERE esercizioId = ?',
      [esercizioId],
    ),
    elencoCategorie(db),
    elencoConti(db),
    saldiEsercizio(db, esercizioId),
    leggiFigurativi(db, esercizioId),
  ]);
  const aggregazione = aggregaPerVoce(movimenti, categorie);
  const saldiConti = calcolaSaldi(
    conti,
    movimenti,
    new Map(saldi.map((s) => [s.contoId, s.iniziale])),
    new Map(saldi.map((s) => [s.contoId, s.dichiaratoFine])),
  );
  const colonna = calcolaColonna(
    aggregazione.perVoce,
    saldiPerTipo(conti, new Map(saldiConti.map((s) => [s.contoId, s.saldoFinale]))),
    figurativi,
  );
  const quadratura = verificaQuadratura(
    saldiConti,
    colonna.avanzoComplessivo,
    new Set(conti.filter((c) => c.tipo === 'cassa').map((c) => c.id)),
  );
  return { esercizio, colonna, aggregazione, quadratura };
}

export interface VoceChecklist {
  chiave: string;
  testo: string;
  ok: boolean;
  dettaglio?: string;
  bloccante: boolean;
}

export interface AnalisiRendiconto {
  corrente: DatiColonna;
  precedente: DatiColonna | null;
  ammissibilita: EsitoAmmissibilita;
  checklist: VoceChecklist[];
  /** La generazione è bloccata da anomalie (movimenti senza categoria, incoerenti o fuori esercizio). */
  bloccato: boolean;
  /** Definitivo solo a esercizio chiuso e senza anomalie bloccanti; altrimenti provvisorio. */
  stato: 'provvisorio' | 'definitivo';
  incoerenti: { tipoCategoria: number[]; fuoriEsercizio: number[] };
}

/** Movimenti incoerenti: categoria di tipo opposto senza essere storni, o data fuori dall'esercizio a cui sono assegnati. */
export async function movimentiIncoerenti(db: Db, esercizioId: number) {
  const tipoCategoria = await db.select<{ id: number }>(
    `SELECT m.id FROM movimenti m JOIN categorie c ON c.id = m.categoriaId
      WHERE m.esercizioId = ? AND m.tipo <> 'giroconto' AND (c.tipo <> m.tipo) <> m.storno`,
    [esercizioId],
  );
  const fuoriEsercizio = await db.select<{ id: number }>(
    `SELECT m.id FROM movimenti m JOIN esercizi e ON e.id = m.esercizioId
      WHERE m.esercizioId = ? AND (m.data < e.dataInizio OR m.data > e.dataFine)`,
    [esercizioId],
  );
  return { tipoCategoria: tipoCategoria.map((r) => r.id), fuoriEsercizio: fuoriEsercizio.map((r) => r.id) };
}

export async function analizzaRendiconto(db: Db, esercizioId: number): Promise<AnalisiRendiconto> {
  const esercizi = await elencoEsercizi(db);
  const corrente = await calcolaEsercizio(db, esercizioId);
  const esPrec = precedente(esercizi, corrente.esercizio);
  const prec = esPrec ? await calcolaEsercizio(db, esPrec.id) : null;
  const [ente, p] = await Promise.all([leggiEnte(db), parametriNormativi(db)]);
  // un esercizio precedente aperto e senza movimenti non è un dato: è come se non ci fosse
  const precHaDati =
    prec != null &&
    (prec.esercizio.stato === 'chiuso' ||
      prec.colonna.totaleEntrateGestione !== 0 ||
      prec.colonna.totaleUsciteGestione !== 0);
  const primoMovimento = precHaDati
    ? ((
        await db.select<{ d: string | null }>('SELECT MIN(data) AS d FROM movimenti WHERE esercizioId = ?', [
          prec!.esercizio.id,
        ])
      )[0]?.d ?? null)
    : null;
  const entrate = scegliEntrateRiferimento(
    {
      precedente: precHaDati
        ? {
            nome: prec!.esercizio.nome,
            entrate: entrateRilevanti(prec!.colonna, p),
            chiuso: prec!.esercizio.stato === 'chiuso',
            dataInizio: prec!.esercizio.dataInizio,
            primoMovimento,
          }
        : null,
      dichiarate: corrente.esercizio.entratePrecedentiDichiarate,
      corrente: {
        nome: corrente.esercizio.nome,
        entrate: entrateRilevanti(corrente.colonna, p),
        chiuso: corrente.esercizio.stato === 'chiuso',
      },
      primoEsercizio: corrente.esercizio.primoEsercizio,
    },
    p,
  );
  const ammissibilita = valutaAmmissibilita(
    ente ?? { personalitaGiuridica: false, impresaSociale: false, attivitaCommercialePrevalente: false },
    corrente.esercizio,
    entrate,
    p,
  );
  const q = corrente.quadratura;
  const nc = corrente.aggregazione.nonCategorizzati.length + corrente.aggregazione.mappaturaNonValida.length;
  const incoerenti = await movimentiIncoerenti(db, esercizioId);
  const ni = incoerenti.tipoCategoria.length + incoerenti.fuoriEsercizio.length;
  const checklist: VoceChecklist[] = [
    {
      chiave: 'coerenza',
      testo: 'Nessun movimento incoerente (categoria di tipo opposto o data fuori esercizio)',
      ok: ni === 0,
      dettaglio: ni ? `${ni} movimenti da correggere` : undefined,
      bloccante: true,
    },
    {
      chiave: 'categorie',
      testo: 'Tutti i movimenti hanno una categoria',
      ok: nc === 0,
      dettaglio: nc ? `${nc} movimenti da sistemare` : undefined,
      bloccante: true,
    },
    {
      chiave: 'quadratura',
      testo: 'I saldi quadrano (saldo iniziale + entrate − uscite = saldo finale)',
      ok: q.coerenteConAvanzo && q.girocontiBilanciati,
      bloccante: false,
    },
    {
      chiave: 'estratti',
      testo: 'I saldi coincidono con gli estratti conto',
      ok: q.contiNonQuadrati.length === 0,
      dettaglio: q.contiNonQuadrati.length
        ? `Differenze su: ${q.contiNonQuadrati.map((s) => s.nome).join(', ')}`
        : q.saldi.some((s) => s.saldoDichiarato == null)
          ? "Inserisci il saldo dell'estratto conto di fine esercizio per un controllo completo"
          : undefined,
      bloccante: false,
    },
    {
      chiave: 'cassa',
      testo: 'La cassa contanti non è mai negativa a fine esercizio',
      ok: q.cassaNegativa.length === 0,
      bloccante: false,
    },
    {
      chiave: 'chiuso',
      testo: "L'esercizio è chiuso",
      ok: corrente.esercizio.stato === 'chiuso',
      dettaglio:
        corrente.esercizio.stato === 'chiuso'
          ? undefined
          : "Chiudi l'esercizio dopo aver registrato tutti i movimenti",
      bloccante: false,
    },
  ];
  const bloccato = nc > 0 || ni > 0;
  return {
    corrente,
    precedente: prec,
    ammissibilita,
    checklist,
    bloccato,
    stato: corrente.esercizio.stato === 'chiuso' && !bloccato ? 'definitivo' : 'provvisorio',
    incoerenti,
  };
}

/**
 * Chiusura dell'esercizio: blocca le modifiche e riporta i saldi finali come saldi iniziali
 * dell'esercizio successivo (creandolo se serve).
 */
export async function chiudiEsercizio(
  db: Db,
  esercizioId: number,
  opzioni: { oggi?: DataISO; anticipata?: boolean } = {},
) {
  const dati = await calcolaEsercizio(db, esercizioId);
  const piano = pianificaChiusura(
    dati.esercizio,
    dati.quadratura.saldi,
    dati.aggregazione.nonCategorizzati.length + dati.aggregazione.mappaturaNonValida.length,
    opzioni.oggi ?? oggiISO(),
  );
  const bloccanti = problemiBloccanti(piano);
  if (bloccanti.length) throw new ErroreUtente(bloccanti.join(' '));
  if (piano.problemi.length > bloccanti.length && !opzioni.anticipata)
    throw new ErroreUtente(piano.problemi.join(' '));

  let successivo = (
    await db.select<{ id: number; stato: string }>('SELECT id, stato FROM esercizi WHERE dataInizio = ?', [
      piano.nuovoEsercizio.dataInizio,
    ])
  )[0];
  if (!successivo) {
    const id = await inserisci(db, 'esercizi', { ...piano.nuovoEsercizio, stato: 'aperto' });
    successivo = { id, stato: 'aperto' };
  }
  await db.batch([
    {
      sql: "UPDATE esercizi SET stato = 'chiuso', chiusoIl = datetime('now') WHERE id = ?",
      params: [esercizioId],
    },
    ...piano.saldiRiportati.map((s) => ({
      sql: 'INSERT INTO saldi (contoId, esercizioId, iniziale) VALUES (?, ?, ?) ON CONFLICT(contoId, esercizioId) DO UPDATE SET iniziale = excluded.iniziale',
      params: [s.contoId, successivo.id, s.importo],
    })),
  ]);
  await registra(db, 'Chiusura esercizio', dati.esercizio.nome);
  notificaModifica('esercizi', 'saldi');
  return { nuovoEsercizioId: successivo.id, piano };
}

/** Entrate e uscite per mese (per il grafico della home). Gli storni riducono il lato a cui si riferiscono. */
export async function andamentoMensile(db: Db, esercizioId: number) {
  return db.select<{ mese: string; entrate: number; uscite: number }>(
    `SELECT substr(data, 1, 7) AS mese,
            SUM(CASE WHEN tipo = 'entrata' AND storno = 0 THEN importo WHEN tipo = 'uscita' AND storno = 1 THEN -importo ELSE 0 END) AS entrate,
            SUM(CASE WHEN tipo = 'uscita' AND storno = 0 THEN importo WHEN tipo = 'entrata' AND storno = 1 THEN -importo ELSE 0 END) AS uscite
       FROM movimenti WHERE esercizioId = ? GROUP BY mese ORDER BY mese`,
    [esercizioId],
  );
}
