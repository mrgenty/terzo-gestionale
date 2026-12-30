// SPDX-License-Identifier: EUPL-1.2
/**
 * Storni e rimborsi: un movimento che corregge una categoria del tipo opposto riducendola, invece di
 * sommarsi all'altro lato del rendiconto. Es. il fornitore che restituisce una somma pagata in eccesso
 * è un'entrata sul conto, ma nel rendiconto diminuisce l'uscita a cui si riferisce.
 */
import type { Centesimi } from './money';
import type { TipoMovimento } from './types';

type MovimentoConStorno = { tipo: TipoMovimento; storno?: boolean };

/** Tipo della categoria (e lato del rendiconto) su cui agisce il movimento. */
export function latoMovimento<M extends MovimentoConStorno>(m: M): M['tipo'];
export function latoMovimento(m: MovimentoConStorno): TipoMovimento {
  if (!m.storno || m.tipo === 'giroconto') return m.tipo;
  return m.tipo === 'entrata' ? 'uscita' : 'entrata';
}

/** Effetto sulla categoria: positivo se la aumenta, negativo se la riduce (storno). */
export const effettoSullaVoce = (m: { storno?: boolean; importo: Centesimi }): Centesimi =>
  m.storno ? -m.importo : m.importo;
