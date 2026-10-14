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
  /** La generazione è bloccata da movimenti senza categoria o con mappatura non valida. */
  bloccato: boolean;
}

export async function analizzaRendiconto(db: Db, esercizioId: number): Promise<AnalisiRendiconto> {
  const esercizi = await elencoEsercizi(db);
  const corrente = await calcolaEsercizio(db, esercizioId);
  const esPrec = precedente(esercizi, corrente.esercizio);
  const prec = esPrec ? await calcolaEsercizio(db, esPrec.id) : null;
  const [ente, p] = await Promise.all([leggiEnte(db), parametriNormativi(db)]);
  const precHaDati =
    prec != null && (prec.colonna.totaleEntrateGestione !== 0 || prec.colonna.totaleUsciteGestione !== 0);
  const entrate = scegliEntrateRiferimento(
    {
      precedente: precHaDati
        ? { nome: prec!.esercizio.nome, entrate: entrateRilevanti(prec!.colonna, p) }
        : null,
      dichiarate: corrente.esercizio.entratePrecedentiDichiarate,
      corrente: { nome: corrente.esercizio.nome, entrate: entrateRilevanti(corrente.colonna, p) },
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
  const checklist: VoceChecklist[] = [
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
  return { corrente, precedente: prec, ammissibilita, checklist, bloccato: nc > 0 };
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

/** Entrate e uscite per mese (per il grafico della home). */
export async function andamentoMensile(db: Db, esercizioId: number) {
  return db.select<{ mese: string; entrate: number; uscite: number }>(
    `SELECT substr(data, 1, 7) AS mese,
            SUM(CASE WHEN tipo = 'entrata' THEN importo ELSE 0 END) AS entrate,
            SUM(CASE WHEN tipo = 'uscita' THEN importo ELSE 0 END) AS uscite
       FROM movimenti WHERE esercizioId = ? GROUP BY mese ORDER BY mese`,
    [esercizioId],
  );
}
