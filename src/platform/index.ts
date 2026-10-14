// SPDX-License-Identifier: EUPL-1.2
import type { Piattaforma } from './tipi';
import { creaPiattaformaBrowser } from './browser';
import { creaPiattaformaDesktop } from './desktop';

export const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Unica istanza della piattaforma, scelta all'avvio. */
export const piattaforma: Piattaforma = inTauri() ? creaPiattaformaDesktop() : creaPiattaformaBrowser();

export type * from './tipi';
