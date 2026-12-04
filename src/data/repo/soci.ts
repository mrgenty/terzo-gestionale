// SPDX-License-Identifier: EUPL-1.2
/** Persone, libro soci, quote associative e pagamenti. */
import { prossimoNumero } from '@/domain/numerazione';
import { situazioneQuote, statoSocioAl } from '@/domain/soci';
import { oggiISO, type DataISO } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import {
  nomePersona,
  type CausaCessazione,
  type PagamentoQuota,
  type Persona,
  type QuotaEsercizio,
  type Socio,
} from '@/domain/types';
import type { Db } from '../db';
import {
  aggiorna,
  conBooleani,
  ErroreUtente,
  inserisci,
  istantanea,
  istruzioneInsert,
  istruzioneUpdate,
  notificaModifica,
  prossimoId,
  type Istantanea,
} from './comune';
import { esercizioModificabile, leggiEsercizio } from './ente';
import { istruzioneMovimento } from './movimenti';
import { scritturaPersonaConStorico } from './registri';
import { assicuraModificabile } from '@/domain/esercizi';

// ---------- persone

export type DatiPersona = Omit<Persona, 'id' | 'anonimizzata'>;

export const PERSONA_VUOTA: DatiPersona = {
  tipo: 'fisica',
  nome: '',
  cognome: '',
  ragioneSociale: null,
  codiceFiscale: null,
  dataNascita: null,
  luogoNascita: null,
  indirizzo: null,
  cap: null,
  comune: null,
  provincia: null,
  email: null,
  telefono: null,
  note: null,
};

export async function elencoPersone(db: Db): Promise<Persona[]> {
  const r = await db.select<Record<string, unknown>>(
    'SELECT * FROM persone ORDER BY cognome, nome, ragioneSociale',
  );
  return r.map((x) => conBooleani<Persona>(x, ['anonimizzata']));
}

export async function leggiPersona(db: Db, id: number): Promise<Persona | null> {
  const r = await db.select<Record<string, unknown>>('SELECT * FROM persone WHERE id = ?', [id]);
  return r.length ? conBooleani<Persona>(r[0], ['anonimizzata']) : null;
}

function pulisci(p: Partial<DatiPersona>): Partial<DatiPersona> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p))
    out[k] = typeof v === 'string' ? v.trim() || (k === 'nome' || k === 'cognome' ? '' : null) : v;
  if (typeof out.codiceFiscale === 'string') out.codiceFiscale = (out.codiceFiscale as string).toUpperCase();
  if (typeof out.provincia === 'string') out.provincia = (out.provincia as string).toUpperCase();
  return out as Partial<DatiPersona>;
}

export async function creaPersona(db: Db, p: DatiPersona): Promise<number> {
  if (p.tipo === 'fisica' && (!p.nome.trim() || !p.cognome.trim()))
    throw new ErroreUtente('Nome e cognome sono obbligatori.');
  if (p.tipo === 'giuridica' && !p.ragioneSociale?.trim())
    throw new ErroreUtente('La ragione sociale è obbligatoria.');
  const id = await inserisci(db, 'persone', { ...pulisci(p), anonimizzata: 0 });
  notificaModifica('persone');
  return id;
}

export async function aggiornaPersona(db: Db, id: number, p: Partial<DatiPersona>) {
  const valori = pulisci(p);
  // se la persona è un volontario, la modifica resta nello storico del registro (stessa transazione)
  await scritturaPersonaConStorico(db, id, valori as Partial<Persona>, [
    istruzioneUpdate('persone', id, valori),
  ]);
  notificaModifica('persone');
}

// ---------- soci

export interface SocioEsteso extends Socio {
  persona: Persona;
  nominativo: string;
}

export async function elencoSoci(db: Db): Promise<SocioEsteso[]> {
  const r = await db.select<Record<string, unknown>>(
    `SELECT s.*, p.id AS p_id, p.tipo AS p_tipo, p.nome AS p_nome, p.cognome AS p_cognome, p.ragioneSociale AS p_ragioneSociale,
            p.codiceFiscale AS p_codiceFiscale, p.dataNascita AS p_dataNascita, p.luogoNascita AS p_luogoNascita,
            p.indirizzo AS p_indirizzo, p.cap AS p_cap, p.comune AS p_comune, p.provincia AS p_provincia,
            p.email AS p_email, p.telefono AS p_telefono, p.note AS p_note, p.anonimizzata AS p_anonimizzata
       FROM soci s JOIN persone p ON p.id = s.personaId
      ORDER BY s.numeroTessera IS NULL, s.numeroTessera, p.cognome, p.nome`,
  );
  const oggi = oggiISO();
  return r.map((x) => {
    const persona = {} as Record<string, unknown>;
    const socio = {} as Record<string, unknown>;
    for (const [k, v] of Object.entries(x)) {
      if (k.startsWith('p_')) persona[k.slice(2)] = v;
      else socio[k] = v;
    }
    persona.anonimizzata = persona.anonimizzata === 1;
    const s = socio as unknown as Socio;
    const p = persona as unknown as Persona;
    return { ...s, stato: statoSocioAl(s, oggi), persona: p, nominativo: nomePersona(p) };
  });
}

export async function leggiSocio(db: Db, id: number) {
  return (await elencoSoci(db)).find((s) => s.id === id) ?? null;
}

export async function prossimaTessera(db: Db): Promise<number> {
  const r = await db.select<{ n: number | null }>('SELECT MAX(numeroTessera) AS n FROM soci');
  return prossimoNumero([r[0].n]);
}

export interface NuovoSocio {
  persona: DatiPersona;
  personaId?: number;
  dataDomanda: DataISO | null;
  dataAmmissione: DataISO | null;
  qualifica: string;
  numeroTessera?: number | null;
}

/** Crea il socio. Se è già ammesso riceve subito il numero di tessera progressivo. */
export async function creaSocio(db: Db, s: NuovoSocio): Promise<number> {
  const personaId = s.personaId ?? (await creaPersona(db, s.persona));
  if ((await db.select('SELECT id FROM soci WHERE personaId = ?', [personaId])).length) {
    throw new ErroreUtente('Questa persona è già nel libro soci.');
  }
  let numeroTessera = s.numeroTessera ?? null;
  if (numeroTessera == null && s.dataAmmissione) numeroTessera = await prossimaTessera(db);
  if (
    numeroTessera != null &&
    (await db.select('SELECT id FROM soci WHERE numeroTessera = ?', [numeroTessera])).length
  ) {
    throw new ErroreUtente(`Il numero di tessera ${numeroTessera} è già usato.`);
  }
  const id = await inserisci(db, 'soci', {
    personaId,
    numeroTessera,
    dataDomanda: s.dataDomanda,
    dataAmmissione: s.dataAmmissione,
    qualifica: s.qualifica || 'Ordinario',
    stato: s.dataAmmissione ? 'attivo' : 'in_attesa',
  });
  notificaModifica('soci');
  return id;
}

export async function ammettiSocio(db: Db, id: number, data: DataISO) {
  const s = (await db.select<Socio>('SELECT * FROM soci WHERE id = ?', [id]))[0];
  if (!s) throw new ErroreUtente('Socio inesistente.');
  const numero = s.numeroTessera ?? (await prossimaTessera(db));
  await aggiorna(db, 'soci', id, { dataAmmissione: data, numeroTessera: numero, stato: 'attivo' });
  notificaModifica('soci');
  return numero;
}

export async function respingiDomanda(db: Db, id: number) {
  await aggiorna(db, 'soci', id, { stato: 'respinto' });
  notificaModifica('soci');
}

export async function cessaSocio(db: Db, id: number, data: DataISO, causa: CausaCessazione) {
  await aggiorna(db, 'soci', id, { dataCessazione: data, causaCessazione: causa, stato: 'cessato' });
  notificaModifica('soci');
}

export async function riattivaSocio(db: Db, id: number) {
  await db.execute(
    "UPDATE soci SET dataCessazione = NULL, causaCessazione = NULL, stato = 'attivo' WHERE id = ?",
    [id],
  );
  notificaModifica('soci');
}

export async function aggiornaSocio(db: Db, id: number, valori: Partial<Omit<Socio, 'id' | 'personaId'>>) {
  await aggiorna(db, 'soci', id, valori);
  notificaModifica('soci');
}

// ---------- quote

export async function leggiQuota(db: Db, esercizioId: number): Promise<QuotaEsercizio | null> {
  return (
    (await db.select<QuotaEsercizio>('SELECT * FROM quote WHERE esercizioId = ?', [esercizioId]))[0] ?? null
  );
}

export async function impostaQuota(db: Db, q: QuotaEsercizio) {
  await db.execute(
    'INSERT INTO quote (esercizioId, importo, scadenza) VALUES (?, ?, ?) ON CONFLICT(esercizioId) DO UPDATE SET importo = excluded.importo, scadenza = excluded.scadenza',
    [q.esercizioId, q.importo, q.scadenza],
  );
  notificaModifica('quote');
}

export async function elencoPagamenti(
  db: Db,
  esercizioId?: number,
): Promise<(PagamentoQuota & { nominativo: string; numeroTessera: number | null })[]> {
  return db.select(
    `SELECT pq.*, CASE WHEN p.tipo = 'giuridica' THEN p.ragioneSociale ELSE p.cognome || ' ' || p.nome END AS nominativo, s.numeroTessera
       FROM pagamentiQuote pq JOIN soci s ON s.id = pq.socioId JOIN persone p ON p.id = s.personaId
      ${esercizioId ? 'WHERE pq.esercizioId = ?' : ''} ORDER BY pq.data DESC, pq.id DESC`,
    esercizioId ? [esercizioId] : [],
  );
}

/** Registra un pagamento di quota e genera automaticamente il movimento di entrata in prima nota. */
export async function registraPagamentoQuota(
  db: Db,
  p: { socioId: number; esercizioId: number; importo: number; data: DataISO; contoId: number },
): Promise<{ pagamentoId: number; movimentoId: number }> {
  const socio = await leggiSocio(db, p.socioId);
  if (!socio) throw new ErroreUtente('Socio inesistente.');
  const es = await leggiEsercizio(db, p.esercizioId);
  if (!es) throw new ErroreUtente('Esercizio inesistente.');
  assicuraModificabile(es);
  await esercizioModificabile(db, p.data);
  const cat = await db.select<{ id: number }>(
    "SELECT id FROM categorie WHERE ruolo = 'quote' AND attiva = 1 ORDER BY id LIMIT 1",
  );
  const pagamentoId = await prossimoId(db, 'pagamentiQuote');
  const mov = await istruzioneMovimento(db, {
    data: p.data,
    tipo: 'entrata',
    contoId: p.contoId,
    contoDestinazioneId: null,
    importo: p.importo,
    descrizione: `Quota associativa ${es.nome} – ${socio.nominativo}${socio.numeroTessera ? ` (tessera ${socio.numeroTessera})` : ''}`,
    controparte: socio.nominativo,
    categoriaId: cat[0]?.id ?? null,
    allegato: null,
    origine: 'quota',
    origineId: pagamentoId,
  });
  await db.batch([
    mov.istruzione,
    istruzioneInsert('pagamentiQuote', { id: pagamentoId, ...p, movimentoId: mov.id }),
  ]);
  notificaModifica('pagamentiQuote', 'movimenti');
  return { pagamentoId, movimentoId: mov.id };
}

export async function eliminaPagamentoQuota(db: Db, id: number): Promise<Istantanea[]> {
  const p = (await db.select<PagamentoQuota>('SELECT * FROM pagamentiQuote WHERE id = ?', [id]))[0];
  if (!p) return [];
  assicuraModificabile((await leggiEsercizio(db, p.esercizioId)) ?? undefined);
  const ist = [
    await istantanea(db, 'movimenti', 'id = ?', [p.movimentoId ?? -1]),
    await istantanea(db, 'pagamentiQuote', 'id = ?', [id]),
  ];
  await db.batch([
    { sql: 'DELETE FROM pagamentiQuote WHERE id = ?', params: [id] },
    { sql: 'DELETE FROM movimenti WHERE id = ?', params: [p.movimentoId ?? -1] },
  ]);
  notificaModifica('pagamentiQuote', 'movimenti');
  return ist;
}

export async function situazioneQuoteEsercizio(db: Db, esercizioId: number, oggi = oggiISO()) {
  const es = await leggiEsercizio(db, esercizioId);
  if (!es) return [];
  const [soci, pagamenti, quota] = await Promise.all([
    elencoSoci(db),
    elencoPagamenti(db, esercizioId),
    leggiQuota(db, esercizioId),
  ]);
  const sit = situazioneQuote(
    soci.map((s) => ({ ...s, stato: s.stato })),
    pagamenti,
    es,
    quota,
    oggi,
  );
  const perId = new Map(soci.map((s) => [s.id, s]));
  return sit.map((x) => ({ ...x, socio: perId.get(x.socioId)! }));
}

export const descriviQuota = (q: QuotaEsercizio | null) =>
  q ? `${formatEuro(q.importo)} entro il ${q.scadenza.split('-').reverse().join('/')}` : 'non impostata';
