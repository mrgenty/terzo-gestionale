// SPDX-License-Identifier: EUPL-1.2
/** Creazione di un nuovo ente (procedura di primo avvio) e caricamento dei dati di esempio. */
import { generaDatiDemo } from '@/domain/demo';
import { esercizioPerData } from '@/domain/esercizi';
import { aggiungiGiorni, oggiISO, type DataISO } from '@/domain/date';
import type { Ente, TipoConto } from '@/domain/types';
import type { Db } from '../db';
import { applicaMigrazioni } from '../migrazioni';
import { inserisci, notificaModifica } from './comune';
import {
  assicuraEsercizio,
  creaConto,
  impostaSaldoIniziale,
  installaPianoPredefinito,
  salvaEnte,
  scriviImpostazione,
} from './ente';
import { creaMovimento } from './movimenti';
import {
  registraDonazione,
  salvaVerbale,
  salvaVolontario,
  salvaFigurativo,
  registraConsenso,
} from './registri';
import { creaPersona, creaSocio, impostaQuota, registraPagamentoQuota } from './soci';
import { chiudiEsercizio } from './rendiconti';
import { caricaDemoGestione } from './demoGestione';

export interface DatiPrimoAvvio {
  ente: Ente;
  /** Primo esercizio gestito: quello che contiene questa data. */
  dataRiferimento: DataISO;
  conti: { nome: string; tipo: TipoConto; iban: string | null; saldoIniziale: number }[];
  quota: { importo: number; scadenza: DataISO } | null;
}

export async function creaEnte(db: Db, d: DatiPrimoAvvio) {
  await applicaMigrazioni(db);
  await salvaEnte(db, d.ente);
  await installaPianoPredefinito(db);
  const es = await assicuraEsercizio(db, d.dataRiferimento);
  for (const c of d.conti) {
    const id = await creaConto(db, { nome: c.nome, tipo: c.tipo, iban: c.iban });
    if (c.saldoIniziale) await impostaSaldoIniziale(db, id, es.id, c.saldoIniziale);
  }
  if (d.quota) await impostaQuota(db, { esercizioId: es.id, ...d.quota });
  await scriviImpostazione(db, 'creatoIl', new Date().toISOString());
  return es;
}

/** Popola un database vuoto con l'ente "Associazione Demo APS". */
export async function caricaDemo(db: Db, oggi: DataISO = oggiISO()) {
  const demo = generaDatiDemo(oggi);
  const primo = demo.esercizi[0];
  await creaEnte(db, {
    ente: demo.ente,
    dataRiferimento: primo.dataInizio,
    conti: demo.conti.map((c) => ({
      ...c,
      saldoIniziale: demo.saldiIniziali.find((s) => s.conto === c.chiave)?.importo ?? 0,
    })),
    quota: null,
  });
  const esercizi = new Map<string, number>();
  for (const e of demo.esercizi) esercizi.set(e.nome, (await assicuraEsercizio(db, e.dataInizio)).id);
  const conti = new Map<string, number>();
  const contiDb = await db.select<{ id: number; nome: string }>('SELECT id, nome FROM conti');
  for (const c of demo.conti) conti.set(c.chiave, contiDb.find((x) => x.nome === c.nome)!.id);
  const categorie = new Map(
    (await db.select<{ id: number; nome: string }>('SELECT id, nome FROM categorie')).map((c) => [
      c.nome,
      c.id,
    ]),
  );
  for (const q of demo.quote)
    await impostaQuota(db, {
      esercizioId: esercizi.get(q.esercizio)!,
      importo: q.importo,
      scadenza: q.scadenza,
    });

  const persone = new Map<string, number>();
  for (const p of demo.persone) {
    const { chiave, ...dati } = p;
    persone.set(chiave, await creaPersona(db, { ...dati, note: null }));
  }
  // soci in ordine di ammissione: i numeri di tessera seguono l'ordine cronologico
  const soci = new Map<string, number>();
  const ordinati = [...demo.soci].sort((a, b) =>
    (a.dataAmmissione ?? '9999').localeCompare(b.dataAmmissione ?? '9999'),
  );
  for (const s of ordinati) {
    const id = await creaSocio(db, {
      persona: undefined as never,
      personaId: persone.get(s.persona)!,
      dataDomanda: s.dataDomanda,
      dataAmmissione: s.dataAmmissione,
      qualifica: s.qualifica,
    });
    soci.set(s.persona, id);
    if (s.dataCessazione) {
      await db.execute('UPDATE soci SET dataCessazione = ?, causaCessazione = ?, stato = ? WHERE id = ?', [
        s.dataCessazione,
        s.causaCessazione,
        'cessato',
        id,
      ]);
    }
  }
  for (const p of demo.pagamentiQuote) {
    await registraPagamentoQuota(db, {
      socioId: soci.get(p.persona)!,
      esercizioId: esercizi.get(p.esercizio)!,
      importo: p.importo,
      data: p.data,
      contoId: conti.get(p.conto)!,
    });
  }
  // in ordine di data di inizio, così i numeri di iscrizione seguono l'ordine cronologico
  for (const { persona, ...v } of [...demo.volontari].sort((a, b) =>
    a.dataInizio.localeCompare(b.dataInizio),
  )) {
    await salvaVolontario(db, {
      ...v,
      personaId: persone.get(persona)!,
      socioId: soci.get(persona) ?? null,
      note: null,
    });
  }
  // in ordine di data, così le ricevute sono numerate in ordine cronologico
  for (const d of [...demo.donazioni].sort((a, b) => a.data.localeCompare(b.data))) {
    await registraDonazione(db, {
      personaId: persone.get(d.persona)!,
      data: d.data,
      tipo: d.tipo,
      importo: d.importo,
      descrizioneBeni: d.descrizioneBeni,
      metodo: d.metodo,
      contoId: d.conto ? conti.get(d.conto)! : null,
      finalita: d.finalita,
      emettiRicevuta: d.emettiRicevuta,
      ricevutaData: aggiungiGiorni(d.data, 2) <= oggi ? aggiungiGiorni(d.data, 2) : d.data,
    });
  }
  for (const m of demo.movimenti) {
    await creaMovimento(db, {
      data: m.data,
      tipo: m.tipo,
      contoId: conti.get(m.conto)!,
      contoDestinazioneId: m.contoDestinazione ? conti.get(m.contoDestinazione)! : null,
      importo: m.importo,
      descrizione: m.descrizione,
      controparte: m.controparte,
      categoriaId: m.categoria ? (categorie.get(m.categoria) ?? null) : null,
      allegato: null,
      origine: 'demo',
    });
  }
  for (const v of demo.verbali) await salvaVerbale(db, v);
  for (const f of demo.figurativi)
    await salvaFigurativo(db, { esercizioId: esercizi.get(f.esercizio)!, voce: f.voce, importo: f.importo });
  for (const [i, p] of demo.persone.slice(0, 30).entries()) {
    await registraConsenso(db, {
      personaId: persone.get(p.chiave)!,
      tipo: 'trattamento',
      prestato: true,
      data: demo.soci[i]?.dataDomanda ?? oggi,
    });
    if (i % 3 !== 0)
      await registraConsenso(db, {
        personaId: persone.get(p.chiave)!,
        tipo: 'immagini',
        prestato: i % 2 === 0,
        data: demo.soci[i]?.dataDomanda ?? oggi,
      });
  }
  await scriviImpostazione(db, 'scadenzaCariche', demo.scadenzaCariche);
  await inserisci(db, 'scadenze', {
    titolo: 'Rinnovo affiliazione rete nazionale',
    descrizione: 'Versare la quota annuale di affiliazione alla rete associativa.',
    data: `${Number(oggi.slice(0, 4)) + 1}-02-15`,
    ricorrenza: 'annuale',
    categoria: 'altro',
    completata: 0,
    chiave: null,
  });
  // eventi, raccolte fondi, 5 per mille, budget, turni e documenti (prima della chiusura del 2025)
  const idVolontari = (
    await db.select<{ id: number }>('SELECT id FROM volontari WHERE dataFine IS NULL ORDER BY id')
  ).map((v) => v.id);
  await caricaDemoGestione(db, oggi, persone, idVolontari);
  // chiusura degli esercizi completi (riporto saldi)
  for (const e of demo.esercizi) if (e.chiudi) await chiudiEsercizio(db, esercizi.get(e.nome)!, { oggi });
  // scadenze già sbrigate nell'ente di esempio
  const anno = Number(oggi.slice(0, 4));
  for (const chiave of [
    `approvazione-${anno - 1}`,
    `runts-${anno - 1}`,
    `quote-${anno - 1}`,
    `quote-${anno}`,
  ]) {
    await db.execute("INSERT OR IGNORE INTO scadenzeCompletate (chiave, il) VALUES (?, datetime('now'))", [
      chiave,
    ]);
  }
  await scriviImpostazione(db, 'demo', true);
  notificaModifica('*');
}

export { esercizioPerData };
