// SPDX-License-Identifier: EUPL-1.2
/** Privacy (export e anonimizzazione dei dati di una persona) e applicazione degli import. */
import { applicaAnonimizzazione, pianoAnonimizzazione, type LegamiPersona } from '@/domain/privacy';
import type { MovimentoImport, SocioImport } from '@/domain/importazione';
import type { Db, Istruzione } from '../db';
import {
  ErroreUtente,
  istruzioneInsert,
  istruzioneUpdate,
  notificaModifica,
  prossimoId,
  registra,
} from './comune';
import { leggiPersona } from './soci';
import { istruzioneMovimento } from './movimenti';
import { scritturaPersonaConStorico } from './registri';

export async function legamiPersona(db: Db, personaId: number): Promise<LegamiPersona> {
  const conta = async (sql: string) => (await db.select<{ n: number }>(sql, [personaId]))[0].n > 0;
  return {
    socio: await conta('SELECT COUNT(*) AS n FROM soci WHERE personaId = ? AND dataAmmissione IS NOT NULL'),
    volontario: await conta('SELECT COUNT(*) AS n FROM volontari WHERE personaId = ?'),
    ricevute: await conta(
      'SELECT COUNT(*) AS n FROM donazioni WHERE personaId = ? AND ricevutaNumero IS NOT NULL',
    ),
    pagamenti: await conta(
      'SELECT COUNT(*) AS n FROM pagamentiQuote pq JOIN soci s ON s.id = pq.socioId WHERE s.personaId = ?',
    ),
  };
}

/** Tutti i dati riferiti a una persona (diritto di accesso e portabilità, artt. 15 e 20 GDPR). */
export async function datiPersona(db: Db, personaId: number) {
  const persona = await leggiPersona(db, personaId);
  if (!persona) throw new ErroreUtente('Persona inesistente.');
  const q = (sql: string) => db.select<Record<string, unknown>>(sql, [personaId]);
  return {
    generatoIl: new Date().toISOString(),
    persona,
    socio:
      (
        await q(
          'SELECT numeroTessera, dataDomanda, dataAmmissione, dataCessazione, causaCessazione, qualifica, stato FROM soci WHERE personaId = ?',
        )
      )[0] ?? null,
    quotePagate: await q(
      'SELECT pq.data, pq.importo, e.nome AS esercizio FROM pagamentiQuote pq JOIN soci s ON s.id = pq.socioId JOIN esercizi e ON e.id = pq.esercizioId WHERE s.personaId = ? ORDER BY pq.data',
    ),
    volontariato: await q(
      'SELECT dataInizio, dataFine, attivita, assicurazioneCompagnia, assicurazionePolizza, assicurazioneScadenza FROM volontari WHERE personaId = ?',
    ),
    donazioni: await q(
      'SELECT data, tipo, importo, descrizioneBeni, metodo, ricevutaNumero, ricevutaAnno FROM donazioni WHERE personaId = ? ORDER BY data',
    ),
    consensi: await q('SELECT tipo, prestato, data, note FROM consensi WHERE personaId = ? ORDER BY data'),
  };
}

export async function anonimizzaPersona(db: Db, personaId: number) {
  const persona = await leggiPersona(db, personaId);
  if (!persona) throw new ErroreUtente('Persona inesistente.');
  const piano = pianoAnonimizzazione(await legamiPersona(db, personaId));
  const nuova = applicaAnonimizzazione(persona, piano);
  const { id: _id, ...valori } = nuova;
  // se è un volontario, l'anonimizzazione resta nello storico del registro (stessa transazione)
  await scritturaPersonaConStorico(db, personaId, nuova, [
    istruzioneUpdate('persone', personaId, { ...valori, anonimizzata: nuova.anonimizzata ? 1 : 0 }),
    { sql: 'DELETE FROM consensi WHERE personaId = ?', params: [personaId] },
    // nelle controparti dei movimenti resta il nome solo se la persona non è stata anonimizzata completamente
    ...(piano.completa
      ? [
          {
            sql: "UPDATE movimenti SET controparte = 'Persona anonimizzata' WHERE controparte = ?",
            params: [`${persona.cognome} ${persona.nome}`.trim()],
          },
        ]
      : []),
  ]);
  await registra(
    db,
    'Anonimizzazione dati personali',
    `persona #${personaId} (${piano.completa ? 'completa' : 'parziale'})`,
  );
  notificaModifica('persone', 'consensi', 'movimenti');
  return piano;
}

/** Inserisce i soci validati in un'unica transazione. */
export async function importaSoci(db: Db, soci: SocioImport[]): Promise<number> {
  let personaId = await prossimoId(db, 'persone');
  let socioId = await prossimoId(db, 'soci');
  const maxTessera =
    (await db.select<{ n: number | null }>('SELECT MAX(numeroTessera) AS n FROM soci'))[0].n ?? 0;
  let prossimaTessera = Math.max(maxTessera, ...soci.map((s) => s.numeroTessera ?? 0)) + 1;
  const istr: Istruzione[] = [];
  for (const s of soci) {
    istr.push(
      istruzioneInsert('persone', {
        id: personaId,
        tipo: 'fisica',
        nome: s.nome,
        cognome: s.cognome,
        codiceFiscale: s.codiceFiscale,
        dataNascita: s.dataNascita,
        luogoNascita: s.luogoNascita,
        indirizzo: s.indirizzo,
        cap: s.cap,
        comune: s.comune,
        provincia: s.provincia,
        email: s.email,
        telefono: s.telefono,
        anonimizzata: 0,
      }),
    );
    const tessera = s.numeroTessera ?? (s.dataAmmissione ? prossimaTessera++ : null);
    istr.push(
      istruzioneInsert('soci', {
        id: socioId,
        personaId,
        numeroTessera: tessera,
        dataDomanda: s.dataDomanda,
        dataAmmissione: s.dataAmmissione,
        qualifica: s.qualifica,
        stato: s.dataAmmissione ? 'attivo' : 'in_attesa',
      }),
    );
    personaId++;
    socioId++;
  }
  await db.batch(istr);
  await registra(db, 'Import soci', `${soci.length} soci`);
  notificaModifica('soci', 'persone');
  return soci.length;
}

/** Inserisce i movimenti validati in un'unica transazione. */
export async function importaMovimenti(db: Db, movimenti: MovimentoImport[]): Promise<number> {
  let id = await prossimoId(db, 'movimenti');
  const istr: Istruzione[] = [];
  for (const m of movimenti) {
    const r = await istruzioneMovimento(
      db,
      {
        data: m.data,
        tipo: m.tipo,
        contoId: m.contoId,
        contoDestinazioneId: null,
        importo: m.importo,
        descrizione: m.descrizione,
        controparte: m.controparte,
        categoriaId: m.categoriaId,
        allegato: null,
        origine: 'import',
      },
      id++,
    );
    istr.push(r.istruzione);
  }
  await db.batch(istr);
  await registra(db, 'Import movimenti', `${movimenti.length} movimenti`);
  notificaModifica('movimenti');
  return movimenti.length;
}
