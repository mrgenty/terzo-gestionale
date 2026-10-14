// SPDX-License-Identifier: EUPL-1.2
/**
 * Dati di esempio per eventi, raccolte fondi, 5 per mille, budget, turni e documenti.
 * Si appoggia ai movimenti già creati dall'ente demo: nessun importo viene inserito due volte.
 */
import { aggiungiGiorni, type DataISO } from '@/domain/date';
import type { Db } from '../db';
import { scriviImpostazione } from './ente';
import {
  budgetDaConsuntivo,
  impostaPartecipazione,
  salvaAttivita,
  salvaCinquePerMille,
  salvaEvento,
  salvaImputazione,
  salvaRaccolta,
  salvaBeneRaccolta,
  salvaTurno,
} from './gestione';
import { archiviaDocumento } from './documenti';

/** Un PDF minimo valido, per i documenti di esempio. */
export function pdfDiProva(testo: string): Uint8Array {
  const t = testo.replace(/[()\\]/g, ' ');
  const corpo = `BT /F1 14 Tf 72 720 Td (${t}) Tj ET`;
  const oggetti = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offset: number[] = [];
  oggetti.forEach((o, i) => {
    offset.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n${offset.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

async function movimento(db: Db, like: string, data: string) {
  return (
    await db.select<{ id: number; importo: number }>(
      'SELECT id, importo FROM movimenti WHERE descrizione LIKE ? AND data = ?',
      [like, data],
    )
  )[0];
}

export async function caricaDemoGestione(
  db: Db,
  oggi: DataISO,
  persone: Map<string, number>,
  volontari: number[],
) {
  const anno = Number(oggi.slice(0, 4));
  const prec = anno - 1;
  await scriviImpostazione(db, 'moduli', { cinquePerMille: true });

  // ---- eventi e raccolte fondi occasionali (feste d'estate e mercatino)
  for (const a of [prec, anno]) {
    const data = `${a}-06-14`;
    const concluso = data < oggi;
    const eventoId = await salvaEvento(db, {
      nome: `Festa d'estate ${a}`,
      descrizione:
        'Festa di quartiere con cena, musica e giochi per bambini, aperta a tutta la cittadinanza.',
      dataInizio: data,
      dataFine: `${a}-06-15`,
      luogo: 'Giardini di via Roma, Bologna',
      responsabile: 'Giulia Rossi',
      stato: concluso ? 'concluso' : 'in_preparazione',
      note: null,
    });
    const raccoltaId = await salvaRaccolta(db, {
      nome: `Raccolta fondi Festa d'estate ${a}`,
      tipo: 'occasionale',
      dataInizio: data,
      dataFine: `${a}-06-15`,
      occasione: "Festa d'estate di quartiere, ricorrenza annuale dell'associazione",
      finalita: 'Sostegno al doposcuola gratuito per i bambini del quartiere',
      responsabili: 'Giulia Rossi, Marco Bruno',
      eventoId,
      relazione: concluso
        ? {
            dettaglioCosti:
              'Acquisto di cibo e bevande per la cena (circa 300 coperti); noleggio del service audio e diritti SIAE per la serata musicale.',
            impiego:
              "Attività di interesse generale lett. d) e l) art. 5 CTS: acquisto di materiale didattico e merende per il doposcuola dell'anno scolastico.",
          }
        : {},
      stato: concluso ? 'conclusa' : 'aperta',
    });
    for (const [like, giorno, voce] of [
      ["Festa d'estate: acquisto cibo%", 14, 'beni'],
      ["Festa d'estate: noleggio service%", 14, 'noleggi'],
      ["Festa d'estate: offerte%", 15, 'liberalita'],
    ] as const) {
      const m = await movimento(db, like, `${a}-06-${giorno}`);
      if (!m) continue;
      await salvaImputazione(db, {
        movimentoId: m.id,
        ambito: 'raccolta',
        riferimentoId: raccoltaId,
        importo: m.importo,
        voce,
        daAccantonamento: false,
      });
      await salvaImputazione(db, {
        movimentoId: m.id,
        ambito: 'evento',
        riferimentoId: eventoId,
        importo: m.importo,
        voce: null,
        daAccantonamento: false,
      });
    }
    if (concluso && persone.get('impresa')) {
      await salvaBeneRaccolta(db, {
        raccoltaId,
        data,
        descrizione: 'Pane e dolci offerti da un forno del quartiere per la cena',
        valore: 18000,
        criterio: 'Prezzo di listino del fornitore (DM 28/11/2019)',
      });
    }
    for (const [titolo, giorni, fatta] of [
      ['Richiesta occupazione suolo pubblico al Comune', -40, true],
      ['Prenotazione service audio', -20, true],
      ['Turni volontari e acquisti per la cena', -7, concluso],
      ['Rendiconto della raccolta fondi', 20, concluso],
    ] as const) {
      await salvaAttivita(db, {
        eventoId,
        titolo,
        responsabile: 'Marco Bruno',
        scadenza: aggiungiGiorni(data, giorni),
        fatta: fatta && aggiungiGiorni(data, giorni) < oggi,
      });
    }
    // turni dei volontari per la festa
    const turni = [
      { titolo: 'Allestimento', oraInizio: '15:00', oraFine: '19:00', posti: 4 },
      { titolo: 'Cucina e cassa', oraInizio: '19:00', oraFine: '23:30', posti: 5 },
    ];
    for (const [k, t] of turni.entries()) {
      const turnoId = await salvaTurno(db, {
        titolo: `${t.titolo} – Festa d'estate ${a}`,
        data,
        oraInizio: t.oraInizio,
        oraFine: t.oraFine,
        luogo: 'Giardini di via Roma',
        attivita: t.titolo,
        eventoId,
        postiRichiesti: t.posti,
        note: null,
      });
      for (const [j, v] of volontari.slice(k * 4, k * 4 + t.posti).entries()) {
        const stato = !concluso ? 'assegnato' : j === 0 && k === 1 ? 'assente' : 'presente';
        await impostaPartecipazione(db, { turnoId, volontarioId: v, stato }).catch(() => undefined);
      }
    }
  }
  const mercatino = await movimento(db, 'Mercatino di Natale%', `${prec}-12-13`);
  if (mercatino) {
    const id = await salvaRaccolta(db, {
      nome: `Mercatino di Natale ${prec}`,
      tipo: 'occasionale',
      dataInizio: `${prec}-12-13`,
      dataFine: `${prec}-12-13`,
      occasione: 'Mercatino solidale in occasione delle festività natalizie',
      finalita: 'Acquisto di libri per la biblioteca del doposcuola',
      responsabili: 'Francesca Rizzo',
      eventoId: null,
      relazione: {
        impiego: 'Attività di interesse generale lett. d) art. 5 CTS: acquisto di libri per il doposcuola.',
      },
      stato: 'conclusa',
    });
    await salvaImputazione(db, {
      movimentoId: mercatino.id,
      ambito: 'raccolta',
      riferimentoId: id,
      importo: mercatino.importo,
      voce: 'liberalita',
      daAccantonamento: false,
    });
  }

  // ---- 5 per mille: annualità incassata nell'esercizio precedente, spesa nell'anno
  const incasso = await movimento(db, 'Accredito 5 per mille%', `${prec}-10-21`);
  if (incasso) {
    const id = await salvaCinquePerMille(db, {
      annoFinanziario: prec - 2,
      dataPercezione: `${prec}-10-21`,
      importo: incasso.importo,
      movimentoId: incasso.id,
      accantonato: 22520,
      deliberaAccantonamento: `Delibera del Consiglio direttivo del 12/05/${anno}`,
      finalitaAccantonamento: 'Rinnovo degli arredi della sala del doposcuola',
      relazione: {
        presentazione:
          "L'Associazione Demo APS promuove attività educative e ricreative per bambini e famiglie del quartiere, in particolare un doposcuola gratuito.",
        attivita:
          "Il contributo è stato impiegato per il compenso dell'educatrice del doposcuola e per l'assicurazione dei volontari.",
      },
      redattoIl: null,
      trasmessoIl: null,
      pubblicatoIl: null,
      comunicatoIl: null,
      note: null,
    });
    const assicurazione = await movimento(db, 'Assicurazione volontari%', `${anno}-01-31`);
    const educatrice = await movimento(db, 'Educatrice doposcuola%', `${anno}-09-10`);
    if (assicurazione)
      await salvaImputazione(db, {
        movimentoId: assicurazione.id,
        ambito: 'cinquepermille',
        riferimentoId: id,
        importo: assicurazione.importo,
        voce: '2',
        daAccantonamento: false,
      });
    if (educatrice)
      await salvaImputazione(db, {
        movimentoId: educatrice.id,
        ambito: 'cinquepermille',
        riferimentoId: id,
        importo: 100000,
        voce: '1',
        daAccantonamento: false,
      });
    const fattura = await archiviaDocumento(db, {
      titolo: `Quietanza polizza volontari ${anno}`,
      classe: 'giustificativo5x1000',
      dataDocumento: `${anno}-01-31`,
      nomeFile: `quietanza-polizza-${anno}.pdf`,
      bytes: pdfDiProva(`Quietanza polizza infortuni e RC volontari ${anno} - pagata con 5 per mille`),
      collegamenti: [
        ...(assicurazione ? [{ ambito: 'movimento' as const, riferimentoId: assicurazione.id }] : []),
        { ambito: 'cinquepermille' as const, riferimentoId: id },
      ],
    });
    void fattura;
  }

  // ---- documenti con scadenza
  const affitto = await movimento(db, 'Affitto sede 1/%', `${anno}-01-05`);
  await archiviaDocumento(db, {
    titolo: 'Contratto di locazione della sede',
    classe: 'contratto',
    dataDocumento: `${prec - 1}-09-01`,
    scadenza: `${anno + 1}-08-31`,
    nomeFile: 'contratto-locazione-sede.pdf',
    bytes: pdfDiProva('Contratto di locazione della sede - Associazione Demo APS'),
    collegamenti: affitto ? [{ ambito: 'movimento', riferimentoId: affitto.id }] : [],
  });
  await archiviaDocumento(db, {
    titolo: `Polizza infortuni e RC volontari ${anno}`,
    classe: 'polizza',
    dataDocumento: `${anno}-01-31`,
    scadenza: `${anno}-12-31`,
    nomeFile: `polizza-volontari-${anno}.pdf`,
    bytes: pdfDiProva(`Polizza volontari n. RC-VOL-${anno}/0042`),
    collegamenti: volontari.slice(0, 3).map((v) => ({ ambito: 'volontario' as const, riferimentoId: v })),
  });

  // ---- budget dell'anno in corso, partendo dal consuntivo dell'anno precedente
  const es = await db.select<{ id: number; nome: string }>(
    'SELECT id, nome FROM esercizi ORDER BY dataInizio',
  );
  const ePrec = es.find((e) => e.nome === String(prec));
  const eAnno = es.find((e) => e.nome === String(anno));
  if (ePrec && eAnno) await budgetDaConsuntivo(db, eAnno.id, ePrec.id);
}
