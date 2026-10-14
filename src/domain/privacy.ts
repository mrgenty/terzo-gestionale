// SPDX-License-Identifier: EUPL-1.2
/**
 * GDPR: diritto alla cancellazione (art. 17) bilanciato con l'obbligo di conservare i libri
 * sociali obbligatori (art. 15 CTS) e i documenti contabili/fiscali (art. 17 par. 3 lett. b GDPR).
 */
import type { Persona } from './types';

export interface LegamiPersona {
  /** Iscritta (anche in passato) nel libro soci. */
  socio: boolean;
  /** Iscritta nel registro dei volontari. */
  volontario: boolean;
  /** Ha donazioni con ricevuta emessa (documenti fiscali). */
  ricevute: boolean;
  /** Ha pagamenti di quote registrati in prima nota (documenti contabili). */
  pagamenti: boolean;
}

type Campo = keyof Pick<
  Persona,
  | 'nome'
  | 'cognome'
  | 'ragioneSociale'
  | 'codiceFiscale'
  | 'dataNascita'
  | 'luogoNascita'
  | 'indirizzo'
  | 'cap'
  | 'comune'
  | 'provincia'
  | 'email'
  | 'telefono'
  | 'note'
>;

export const ETICHETTE_CAMPI: Record<Campo, string> = {
  nome: 'Nome',
  cognome: 'Cognome',
  ragioneSociale: 'Ragione sociale',
  codiceFiscale: 'Codice fiscale',
  dataNascita: 'Data di nascita',
  luogoNascita: 'Luogo di nascita',
  indirizzo: 'Indirizzo',
  cap: 'CAP',
  comune: 'Comune',
  provincia: 'Provincia',
  email: 'Email',
  telefono: 'Telefono',
  note: 'Note',
};

export interface PianoAnonimizzazione {
  completa: boolean;
  cancellati: Campo[];
  conservati: { campo: Campo; motivo: string }[];
  /** Testo spiegato all'utente prima della conferma. */
  spiegazione: string[];
}

const IDENTITA: Campo[] = ['nome', 'cognome', 'ragioneSociale', 'codiceFiscale'];
const ANAGRAFICA_LIBRI: Campo[] = ['dataNascita', 'luogoNascita', 'indirizzo', 'cap', 'comune', 'provincia'];
const SEMPRE_CANCELLABILI: Campo[] = ['email', 'telefono', 'note'];

export function pianoAnonimizzazione(l: LegamiPersona): PianoAnonimizzazione {
  const libri = l.socio || l.volontario;
  const contabili = l.ricevute || l.pagamenti;
  const spiegazione: string[] = [];
  if (!libri && !contabili) {
    return {
      completa: true,
      cancellati: [...IDENTITA, ...ANAGRAFICA_LIBRI, ...SEMPRE_CANCELLABILI],
      conservati: [],
      spiegazione: [
        'La persona non compare in libri obbligatori né in documenti contabili: tutti i suoi dati verranno sostituiti da "Persona anonimizzata".',
        'Verranno cancellati anche i consensi privacy registrati.',
        "L'operazione non si può annullare.",
      ],
    };
  }
  const conservati: PianoAnonimizzazione['conservati'] = [];
  const motivoLibri = l.socio
    ? 'Libro soci: libro sociale obbligatorio da conservare (art. 15 CTS)'
    : 'Registro dei volontari: registro obbligatorio da conservare (art. 17 CTS)';
  const motivoContabili = l.ricevute
    ? 'Ricevute per erogazioni liberali: documenti fiscali da conservare (10 anni)'
    : 'Pagamenti registrati in prima nota: documenti contabili da conservare (10 anni)';
  for (const c of IDENTITA) conservati.push({ campo: c, motivo: libri ? motivoLibri : motivoContabili });
  const cancellati: Campo[] = [...SEMPRE_CANCELLABILI];
  if (libri) for (const c of ANAGRAFICA_LIBRI) conservati.push({ campo: c, motivo: motivoLibri });
  else cancellati.push(...ANAGRAFICA_LIBRI);
  spiegazione.push(
    'Alcuni dati devono essere conservati perché compaiono in libri o documenti che la legge obbliga a tenere: non vengono cancellati.',
    `Verranno cancellati: ${cancellati.map((c) => ETICHETTE_CAMPI[c].toLowerCase()).join(', ')} e i consensi privacy.`,
    'I dati conservati restano visibili solo nei libri e nei documenti obbligatori. Quando l’obbligo di conservazione termina potrai completare la cancellazione.',
  );
  return { completa: false, cancellati, conservati, spiegazione };
}

export function applicaAnonimizzazione<T extends Persona>(p: T, piano: PianoAnonimizzazione): T {
  const out: T = { ...p, anonimizzata: piano.completa };
  for (const c of piano.cancellati) (out as Record<string, unknown>)[c] = null;
  if (piano.completa) {
    out.nome = 'Persona';
    out.cognome = 'anonimizzata';
    out.ragioneSociale = p.tipo === 'giuridica' ? 'Soggetto anonimizzato' : null;
  }
  return out;
}
