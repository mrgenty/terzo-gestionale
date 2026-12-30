// SPDX-License-Identifier: EUPL-1.2
/**
 * Attribuzione dei movimenti di prima nota a eventi, raccolte fondi e annualità del 5 per mille.
 * Il movimento resta uno solo: l'attribuzione dice "quanta parte" serve a un prospetto. Le regole
 * impediscono di attribuire due volte gli stessi euro nello stesso ambito e combinazioni incoerenti.
 */
import { aggiungiMesi, formatData, type DataISO } from './date';
import { formatEuro, type Centesimi } from './money';
import {
  VOCI_D_PER_TIPO_RACCOLTA,
  VOCI_ONERI_RACCOLTA,
  VOCI_PROVENTI_RACCOLTA,
} from './config/raccolteFondi';
import { TERMINI_5X1000, VOCI_5X1000_SPESA } from './config/cinquePerMille';
import { latoMovimento } from './storni';
import type { TipoMovimento } from './types';

export type Ambito = 'evento' | 'raccolta' | 'cinquepermille';

export const ETICHETTE_AMBITO: Record<Ambito, string> = {
  evento: 'Evento',
  raccolta: 'Raccolta fondi',
  cinquepermille: '5 per mille',
};

export interface Imputazione {
  id: number;
  movimentoId: number;
  ambito: Ambito;
  riferimentoId: number;
  importo: Centesimi;
  /** Voce del prospetto specifico (rendiconto raccolta o Mod. A/B del 5 per mille). */
  voce: string | null;
  /** 5 per mille: spesa pagata con le somme accantonate (va nel Mod. B). */
  daAccantonamento: boolean;
}

export interface MovimentoPerAttribuzione {
  id: number;
  data: DataISO;
  tipo: TipoMovimento;
  storno?: boolean;
  importo: Centesimi;
  voceD: string | null;
}

export type ContestoAttribuzione =
  | { ambito: 'evento' }
  | { ambito: 'raccolta'; tipoRaccolta: 'occasionale' | 'abituale'; nome: string }
  | { ambito: 'cinquepermille'; annoFinanziario: number; dataPercezione: DataISO | null };

export interface EsitoValidazione {
  errori: string[];
  avvisi: string[];
}

export function validaImputazione(
  nuova: Pick<Imputazione, 'ambito' | 'riferimentoId' | 'importo' | 'voce' | 'daAccantonamento'>,
  movimento: MovimentoPerAttribuzione,
  /** Altre attribuzioni dello stesso movimento (esclusa quella che si sta modificando). */
  altre: readonly Pick<Imputazione, 'ambito' | 'riferimentoId' | 'importo'>[],
  ctx: ContestoAttribuzione,
): EsitoValidazione {
  const errori: string[] = [];
  const avvisi: string[] = [];
  if (movimento.tipo === 'giroconto') {
    return { errori: ['I giroconti non sono né entrate né uscite: non si possono attribuire.'], avvisi };
  }
  if (!Number.isSafeInteger(nuova.importo) || nuova.importo <= 0)
    errori.push("L'importo attribuito deve essere maggiore di zero.");
  if (nuova.importo > movimento.importo) {
    errori.push(`Non puoi attribuire più dell'importo del movimento (${formatEuro(movimento.importo)}).`);
  }
  const giaNelloStessoAmbito = altre
    .filter((a) => a.ambito === nuova.ambito && a.riferimentoId !== nuova.riferimentoId)
    .reduce((t, a) => t + a.importo, 0);
  if (giaNelloStessoAmbito + nuova.importo > movimento.importo) {
    const residuo = Math.max(0, movimento.importo - giaNelloStessoAmbito);
    errori.push(
      `Questo movimento è già attribuito per ${formatEuro(giaNelloStessoAmbito)} ad altri elementi dello stesso tipo: puoi attribuire al massimo ${formatEuro(residuo)}.`,
    );
  }

  if (ctx.ambito === 'raccolta') {
    const sezioneC = movimento.voceD != null && /^[EU]C\d$/.test(movimento.voceD);
    if (!sezioneC) {
      errori.push(
        'Alla raccolta fondi si attribuiscono solo movimenti classificati nella sezione C del rendiconto (raccolta fondi). Cambia prima la categoria del movimento.',
      );
    } else if (
      !(VOCI_D_PER_TIPO_RACCOLTA[ctx.tipoRaccolta] as readonly string[]).includes(movimento.voceD!)
    ) {
      avvisi.push(
        `La categoria del movimento è una raccolta ${ctx.tipoRaccolta === 'occasionale' ? 'abituale (C.1)' : 'occasionale (C.2)'}, ma «${ctx.nome}» è una raccolta ${ctx.tipoRaccolta}: controlla la classificazione.`,
      );
    }
    const lato = latoMovimento(movimento);
    const voci: readonly string[] =
      lato === 'entrata'
        ? VOCI_PROVENTI_RACCOLTA.filter((v) => v.codice !== 'nonMonetarie').map((v) => v.codice)
        : VOCI_ONERI_RACCOLTA.map((v) => v.codice);
    if (!nuova.voce || !voci.includes(nuova.voce)) {
      errori.push(
        `Scegli la voce del rendiconto della raccolta (${lato === 'entrata' ? 'proventi' : 'oneri'}).`,
      );
    }
  }

  if (ctx.ambito === 'cinquepermille') {
    if (movimento.tipo !== 'uscita' || movimento.storno) {
      errori.push(
        "Al 5 per mille si attribuiscono le spese (uscite). L'incasso si collega nella scheda dell'annualità.",
      );
    }
    if (!nuova.voce || !VOCI_5X1000_SPESA.some((v) => v.codice === nuova.voce)) {
      errori.push('Scegli la voce di spesa del rendiconto del 5 per mille (1, 2, 3 o 4.1–4.5).');
    }
    if (ctx.dataPercezione) {
      const limite = aggiungiMesi(
        ctx.dataPercezione,
        nuova.daAccantonamento ? TERMINI_5X1000.mesiAccantonamento : TERMINI_5X1000.mesiRedazione,
      );
      if (movimento.data > limite) {
        avvisi.push(
          nuova.daAccantonamento
            ? `La spesa è successiva al ${formatData(limite)}: le somme accantonate vanno utilizzate entro 36 mesi dalla percezione.`
            : `La spesa è successiva al ${formatData(limite)} (un anno dalla percezione): se è pagata con somme accantonate, segnala «da accantonamento».`,
        );
      }
    }
    if (movimento.data < `${ctx.annoFinanziario}-01-01`) {
      avvisi.push(
        `La spesa è precedente all'anno finanziario ${ctx.annoFinanziario}: verifica che sia ammissibile secondo le linee guida ministeriali.`,
      );
    }
  }
  return { errori, avvisi };
}

/** Totale attribuito per riferimento, per un ambito. */
export function totaliPerRiferimento(
  imputazioni: readonly Pick<Imputazione, 'ambito' | 'riferimentoId' | 'importo'>[],
  ambito: Ambito,
) {
  const m = new Map<number, Centesimi>();
  for (const i of imputazioni)
    if (i.ambito === ambito) m.set(i.riferimentoId, (m.get(i.riferimentoId) ?? 0) + i.importo);
  return m;
}
