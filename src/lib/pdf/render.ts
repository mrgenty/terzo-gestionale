// SPDX-License-Identifier: EUPL-1.2
/** Generazione dei PDF con pdfmake. I font (Roboto) sono inclusi nel pacchetto: nessuna risorsa esterna. */
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

const pm = pdfMake as unknown as {
  vfs: Record<string, string>;
  createPdf: (d: TDocumentDefinitions) => { getBuffer: (cb: (b: Uint8Array) => void) => void };
};
const fonti = vfs as unknown as Record<string, string> & { pdfMake?: { vfs: Record<string, string> } };
pm.vfs = fonti.pdfMake?.vfs ?? fonti;

export function creaPdf(dd: TDocumentDefinitions): Promise<Uint8Array> {
  return new Promise((ok, ko) => {
    try {
      pm.createPdf(dd).getBuffer((b) => ok(new Uint8Array(b)));
    } catch (e) {
      ko(e);
    }
  });
}
