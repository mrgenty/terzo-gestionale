// SPDX-License-Identifier: EUPL-1.2
/**
 * Import da Excel/CSV: abbinamento guidato delle colonne, conversione e validazione riga per riga.
 * Il parsing dei file (xlsx/csv → righe) sta in src/lib/fogli.ts; qui solo logica pura.
 */
import { parseData, type DataISO } from './date';
import { parseEuro, type Centesimi } from './money';
import { normalizza } from './suggerimento';
import { codiceFiscaleValido, emailValida } from './validazione';

export type TipoImport = 'soci' | 'movimenti';

export interface CampoImport {
  chiave: string;
  etichetta: string;
  obbligatorio?: boolean;
  sinonimi: string[];
  aiuto?: string;
}

export const CAMPI_SOCI: CampoImport[] = [
  {
    chiave: 'cognome',
    etichetta: 'Cognome',
    obbligatorio: true,
    sinonimi: ['cognome', 'surname', 'last name'],
  },
  {
    chiave: 'nome',
    etichetta: 'Nome',
    obbligatorio: true,
    sinonimi: ['nome', 'name', 'first name', 'nominativo'],
  },
  {
    chiave: 'codiceFiscale',
    etichetta: 'Codice fiscale',
    sinonimi: ['codice fiscale', 'cf', 'cod fiscale', 'c f'],
  },
  {
    chiave: 'dataNascita',
    etichetta: 'Data di nascita',
    sinonimi: ['data di nascita', 'nato il', 'data nascita', 'nascita'],
  },
  {
    chiave: 'luogoNascita',
    etichetta: 'Luogo di nascita',
    sinonimi: ['luogo di nascita', 'nato a', 'luogo nascita'],
  },
  { chiave: 'indirizzo', etichetta: 'Indirizzo', sinonimi: ['indirizzo', 'via', 'residenza'] },
  { chiave: 'cap', etichetta: 'CAP', sinonimi: ['cap', 'codice postale'] },
  { chiave: 'comune', etichetta: 'Comune', sinonimi: ['comune', 'citta', 'localita', 'paese'] },
  { chiave: 'provincia', etichetta: 'Provincia', sinonimi: ['provincia', 'prov', 'pr'] },
  { chiave: 'email', etichetta: 'Email', sinonimi: ['email', 'e mail', 'mail', 'posta elettronica'] },
  { chiave: 'telefono', etichetta: 'Telefono', sinonimi: ['telefono', 'tel', 'cellulare', 'cell', 'mobile'] },
  {
    chiave: 'numeroTessera',
    etichetta: 'Numero tessera',
    sinonimi: ['tessera', 'numero tessera', 'n tessera', 'matricola', 'numero socio'],
  },
  {
    chiave: 'dataDomanda',
    etichetta: 'Data domanda',
    sinonimi: ['data domanda', 'domanda', 'data richiesta'],
  },
  {
    chiave: 'dataAmmissione',
    etichetta: 'Data ammissione',
    sinonimi: ['data ammissione', 'ammissione', 'data iscrizione', 'iscrizione', 'socio dal'],
    aiuto: 'Se manca, il socio resta "in attesa di ammissione"',
  },
  { chiave: 'qualifica', etichetta: 'Qualifica', sinonimi: ['qualifica', 'tipo socio', 'categoria socio'] },
];

export const CAMPI_MOVIMENTI: CampoImport[] = [
  {
    chiave: 'data',
    etichetta: 'Data',
    obbligatorio: true,
    sinonimi: ['data', 'data operazione', 'data valuta', 'date'],
  },
  {
    chiave: 'descrizione',
    etichetta: 'Descrizione',
    obbligatorio: true,
    sinonimi: ['descrizione', 'causale', 'oggetto', 'dettaglio', 'note'],
  },
  {
    chiave: 'importo',
    etichetta: 'Importo (con segno)',
    sinonimi: ['importo', 'ammontare', 'valore', 'euro'],
    aiuto: 'Positivo = entrata, negativo = uscita. In alternativa usa le colonne Entrate e Uscite.',
  },
  {
    chiave: 'entrata',
    etichetta: 'Entrate',
    sinonimi: ['entrate', 'entrata', 'avere', 'accrediti', 'dare in'],
  },
  { chiave: 'uscita', etichetta: 'Uscite', sinonimi: ['uscite', 'uscita', 'dare', 'addebiti', 'spese'] },
  {
    chiave: 'categoria',
    etichetta: 'Categoria',
    sinonimi: ['categoria', 'voce', 'conto economico', 'tipo spesa'],
  },
  {
    chiave: 'conto',
    etichetta: 'Conto (cassa/banca)',
    sinonimi: ['conto', 'cassa banca', 'pagamento', 'metodo'],
  },
  {
    chiave: 'controparte',
    etichetta: 'Controparte',
    sinonimi: ['controparte', 'fornitore', 'cliente', 'beneficiario', 'ordinante'],
  },
];

export const campiPer = (t: TipoImport) => (t === 'soci' ? CAMPI_SOCI : CAMPI_MOVIMENTI);

/** Abbinamento automatico: per ogni campo, l'indice della colonna con intestazione più simile (o -1). */
export function abbinaColonne(
  intestazioni: readonly string[],
  campi: readonly CampoImport[],
): Record<string, number> {
  const norm = intestazioni.map((h) => normalizza(String(h ?? '')));
  const usate = new Set<number>();
  const out: Record<string, number> = {};
  // prima gli abbinamenti esatti, poi quelli parziali
  for (const passaggio of ['esatto', 'parziale'] as const) {
    for (const c of campi) {
      if (out[c.chiave] !== undefined && out[c.chiave] >= 0) continue;
      const idx = norm.findIndex(
        (h, i) =>
          !usate.has(i) &&
          h !== '' &&
          c.sinonimi.some((s) =>
            passaggio === 'esatto' ? h === s : h.startsWith(s + ' ') || h.endsWith(' ' + s),
          ),
      );
      out[c.chiave] = idx;
      if (idx >= 0) usate.add(idx);
    }
  }
  return out;
}

export interface ErroreRiga {
  riga: number;
  messaggi: string[];
}

export interface SocioImport {
  riga: number;
  nome: string;
  cognome: string;
  codiceFiscale: string | null;
  dataNascita: DataISO | null;
  luogoNascita: string | null;
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  email: string | null;
  telefono: string | null;
  numeroTessera: number | null;
  dataDomanda: DataISO | null;
  dataAmmissione: DataISO | null;
  qualifica: string;
  avvisi: string[];
}

export interface MovimentoImport {
  riga: number;
  data: DataISO;
  descrizione: string;
  tipo: 'entrata' | 'uscita';
  importo: Centesimi;
  categoriaId: number | null;
  contoId: number;
  controparte: string | null;
  avvisi: string[];
  /** Sembra già registrato (stessa data, tipo, importo, conto e descrizione): di norma si salta. */
  duplicato: boolean;
}

export interface EsitoValidazione<T> {
  valide: T[];
  errori: ErroreRiga[];
}

const testo = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
const cella = (riga: readonly unknown[], idx: number | undefined) =>
  idx === undefined || idx < 0 ? '' : riga[idx];

/** Righe completamente vuote: ignorate senza errore. */
const vuota = (r: readonly unknown[]) => r.every((c) => testo(c) === '');

export function validaSoci(
  righe: readonly (readonly unknown[])[],
  mappa: Record<string, number>,
  opzioni: { tessereEsistenti: ReadonlySet<number>; cfEsistenti: ReadonlySet<string> },
): EsitoValidazione<SocioImport> {
  const valide: SocioImport[] = [];
  const errori: ErroreRiga[] = [];
  const tessereViste = new Set<number>();
  const cfVisti = new Set<string>();
  righe.forEach((r, i) => {
    const numero = i + 2; // riga 1 = intestazioni
    if (vuota(r)) return;
    const m: string[] = [];
    const avvisi: string[] = [];
    const get = (k: string) => testo(cella(r, mappa[k]));
    const nome = get('nome');
    const cognome = get('cognome');
    if (!nome) m.push('Nome mancante');
    if (!cognome) m.push('Cognome mancante');
    let cf: string | null = get('codiceFiscale').toUpperCase().replace(/\s/g, '') || null;
    if (cf && !codiceFiscaleValido(cf)) {
      avvisi.push(`Codice fiscale "${cf}" non valido: verrà importato così com'è`);
    }
    if (cf && (opzioni.cfEsistenti.has(cf) || cfVisti.has(cf))) m.push(`Codice fiscale ${cf} già presente`);
    if (cf) cfVisti.add(cf);
    const data = (k: string, nomeCampo: string) => {
      const raw = cella(r, mappa[k]);
      if (testo(raw) === '') return null;
      const d = parseData(raw);
      if (!d) m.push(`${nomeCampo} non valida: "${testo(raw)}" (usa gg/mm/aaaa)`);
      return d;
    };
    const dataNascita = data('dataNascita', 'Data di nascita');
    const dataDomanda = data('dataDomanda', 'Data domanda');
    const dataAmmissione = data('dataAmmissione', 'Data ammissione');
    let numeroTessera: number | null = null;
    const t = get('numeroTessera');
    if (t) {
      const n = Number(t.replace(/\D/g, ''));
      if (!Number.isInteger(n) || n <= 0) m.push(`Numero tessera non valido: "${t}"`);
      else if (opzioni.tessereEsistenti.has(n) || tessereViste.has(n))
        m.push(`Numero tessera ${n} già usato`);
      else {
        numeroTessera = n;
        tessereViste.add(n);
      }
    }
    const email = get('email') || null;
    if (email && !emailValida(email)) avvisi.push(`Email "${email}" non valida`);
    if (m.length) {
      errori.push({ riga: numero, messaggi: m });
      return;
    }
    if (cf === '') cf = null;
    valide.push({
      riga: numero,
      nome,
      cognome,
      codiceFiscale: cf,
      dataNascita,
      luogoNascita: get('luogoNascita') || null,
      indirizzo: get('indirizzo') || null,
      cap: get('cap') || null,
      comune: get('comune') || null,
      provincia: get('provincia').toUpperCase() || null,
      email,
      telefono: get('telefono') || null,
      numeroTessera,
      dataDomanda,
      dataAmmissione,
      qualifica: get('qualifica') || 'Ordinario',
      avvisi,
    });
  });
  return { valide, errori };
}

export function validaMovimenti(
  righe: readonly (readonly unknown[])[],
  mappa: Record<string, number>,
  ctx: {
    categorie: readonly { id: number; nome: string; tipo: 'entrata' | 'uscita' }[];
    conti: readonly { id: number; nome: string }[];
    contoPredefinitoId: number;
    /** Esercizi modificabili: le righe fuori da questi intervalli sono errori. */
    esercizi: readonly { dataInizio: DataISO; dataFine: DataISO; stato: 'aperto' | 'chiuso' }[];
    /** Movimenti già in archivio, per riconoscere un file importato due volte. */
    esistenti?: readonly {
      data: DataISO;
      tipo: string;
      importo: Centesimi;
      contoId: number;
      descrizione: string;
    }[];
  },
): EsitoValidazione<MovimentoImport> {
  const valide: MovimentoImport[] = [];
  const chiave = (m: { data: string; tipo: string; importo: number; contoId: number; descrizione: string }) =>
    [m.data, m.tipo, m.importo, m.contoId, normalizza(m.descrizione)].join('|');
  // quante volte ogni movimento è già presente: due righe identiche nel file sono legittime
  // solo se in archivio ce ne sono meno
  const giaPresenti = new Map<string, number>();
  for (const e of ctx.esistenti ?? []) giaPresenti.set(chiave(e), (giaPresenti.get(chiave(e)) ?? 0) + 1);
  const errori: ErroreRiga[] = [];
  const catPerNome = new Map(ctx.categorie.map((c) => [normalizza(c.nome), c]));
  const contoPerNome = new Map(ctx.conti.map((c) => [normalizza(c.nome), c]));
  righe.forEach((r, i) => {
    const numero = i + 2;
    if (vuota(r)) return;
    const m: string[] = [];
    const avvisi: string[] = [];
    const get = (k: string) => testo(cella(r, mappa[k]));
    const rawData = cella(r, mappa.data);
    const data = parseData(rawData);
    if (!data) m.push(testo(rawData) ? `Data non valida: "${testo(rawData)}"` : 'Data mancante');
    const descrizione = get('descrizione');
    if (!descrizione) m.push('Descrizione mancante');

    let tipo: 'entrata' | 'uscita' | null = null;
    let importo: number | null = null;
    const rawImp = cella(r, mappa.importo);
    if (testo(rawImp) !== '') {
      const v = parseEuro(rawImp as string | number);
      if (v === null || v === 0) m.push(`Importo non valido: "${testo(rawImp)}"`);
      else {
        tipo = v > 0 ? 'entrata' : 'uscita';
        importo = Math.abs(v);
      }
    } else {
      const ent = testo(cella(r, mappa.entrata))
        ? parseEuro(cella(r, mappa.entrata) as string | number)
        : null;
      const usc = testo(cella(r, mappa.uscita)) ? parseEuro(cella(r, mappa.uscita) as string | number) : null;
      if (ent && usc) m.push('La riga ha sia entrata sia uscita');
      else if (ent) [tipo, importo] = ['entrata', Math.abs(ent)];
      else if (usc) [tipo, importo] = ['uscita', Math.abs(usc)];
      else m.push('Importo mancante');
    }

    let categoriaId: number | null = null;
    const nomeCat = get('categoria');
    if (nomeCat) {
      const c = catPerNome.get(normalizza(nomeCat));
      if (!c) avvisi.push(`Categoria "${nomeCat}" sconosciuta: il movimento resterà senza categoria`);
      else if (tipo && c.tipo !== tipo)
        avvisi.push(`La categoria "${nomeCat}" è di ${c.tipo}: il movimento resterà senza categoria`);
      else categoriaId = c.id;
    }
    let contoId = ctx.contoPredefinitoId;
    const nomeConto = get('conto');
    if (nomeConto) {
      const c = contoPerNome.get(normalizza(nomeConto));
      if (c) contoId = c.id;
      else avvisi.push(`Conto "${nomeConto}" sconosciuto: uso il conto scelto come predefinito`);
    }
    if (data) {
      const es = ctx.esercizi.find((e) => data >= e.dataInizio && data <= e.dataFine);
      if (!es) m.push(`La data ${data.split('-').reverse().join('/')} non appartiene a nessun esercizio`);
      else if (es.stato === 'chiuso') m.push('La data cade in un esercizio chiuso');
    }
    if (m.length || !data || !tipo || importo == null) {
      errori.push({ riga: numero, messaggi: m });
      return;
    }
    const k = chiave({ data, tipo, importo, contoId, descrizione });
    const residui = giaPresenti.get(k) ?? 0;
    const duplicato = residui > 0;
    if (duplicato) {
      giaPresenti.set(k, residui - 1);
      avvisi.push('Sembra già registrato (stessa data, importo, conto e descrizione)');
    }
    valide.push({
      riga: numero,
      data,
      descrizione,
      tipo,
      importo,
      categoriaId,
      contoId,
      controparte: get('controparte') || null,
      avvisi,
      duplicato,
    });
  });
  return { valide, errori };
}
