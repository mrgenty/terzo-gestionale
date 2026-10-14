// SPDX-License-Identifier: EUPL-1.2
/** Salvataggio di PDF ed Excel con dialogo nativo (desktop) o download (browser). */
import { toast } from 'sonner';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { piattaforma } from '@/platform';
import { creaPdf } from './pdf/render';

const pulisci = (n: string) =>
  n
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

export async function salvaPdf(nome: string, dd: TDocumentDefinitions) {
  const id = toast.loading('Preparo il PDF…');
  try {
    const bytes = await creaPdf(dd);
    const p = await piattaforma.salvaFile(pulisci(nome) + '.pdf', bytes, {
      nome: 'PDF',
      estensioni: ['pdf'],
    });
    toast.dismiss(id);
    if (p) toast.success('PDF salvato', { description: piattaforma.tipo === 'desktop' ? p : undefined });
    return p;
  } catch (e) {
    toast.dismiss(id);
    toast.error(`Impossibile creare il PDF: ${(e as Error).message}`);
    return null;
  }
}

export async function salvaXlsx(nome: string, bytes: Uint8Array) {
  const p = await piattaforma.salvaFile(pulisci(nome) + '.xlsx', bytes, {
    nome: 'Excel',
    estensioni: ['xlsx'],
  });
  if (p) toast.success('File Excel salvato', { description: piattaforma.tipo === 'desktop' ? p : undefined });
  return p;
}

export async function salvaJson(nome: string, dati: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(dati, null, 2));
  const p = await piattaforma.salvaFile(pulisci(nome) + '.json', bytes, {
    nome: 'JSON',
    estensioni: ['json'],
  });
  if (p) toast.success('File salvato');
  return p;
}
