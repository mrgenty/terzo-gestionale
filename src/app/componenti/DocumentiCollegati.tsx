// SPDX-License-Identifier: EUPL-1.2
/** Documenti collegati a un elemento (movimento, evento, raccolta, 5 per mille, persona, volontario). */
import * as React from 'react';
import { Command } from 'cmdk';
import { toast } from 'sonner';
import { FileText, FolderOpen, Link2, Paperclip, Unlink, Upload } from 'lucide-react';
import {
  archiviaDocumento,
  collegaDocumento,
  contenutoDocumento,
  documentiCollegati,
  elencoDocumenti,
  scollegaDocumento,
  CLASSI_DOCUMENTO,
  DIMENSIONE_MASSIMA_DOCUMENTO,
  type AmbitoDocumento,
} from '@/data/repo/documenti';
import { formatData } from '@/domain/date';
import { ESTENSIONI_DOCUMENTO } from '@/domain/fileSicuri';
import { piattaforma } from '@/platform';
import { Button } from '@/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/overlay';
import { esegui, messaggioErrore, useApp, useDati } from '../stato';

const ESTENSIONI = ESTENSIONI_DOCUMENTO;

export async function apriDocumento(db: Parameters<typeof contenutoDocumento>[0], id: number) {
  try {
    const d = await contenutoDocumento(db, id);
    await piattaforma.apriFileTemporaneo(d.nomeFile, d.bytes, d.mime);
  } catch (e) {
    toast.error(messaggioErrore(e));
  }
}

/** Sceglie un file dal computer e lo archivia, collegandolo all'elemento indicato. */
export async function caricaDocumento(
  db: Parameters<typeof archiviaDocumento>[0],
  collegamento: { ambito: AmbitoDocumento; riferimentoId: number } | null,
  classe = 'altro',
) {
  const f = await esegui(() =>
    piattaforma.apriFile({
      nome: 'Documenti',
      estensioni: ESTENSIONI,
      maxByte: DIMENSIONE_MASSIMA_DOCUMENTO,
    }),
  );
  if (!f) return null;
  const r = await esegui(() =>
    archiviaDocumento(db, {
      titolo: f.nome.replace(/\.[^.]+$/, ''),
      classe,
      nomeFile: f.nome,
      bytes: f.bytes,
      collegamenti: collegamento ? [collegamento] : [],
    }),
  );
  if (r) toast.success(r.esistente ? "Il file era già in archivio: l'ho collegato" : 'Documento archiviato');
  return r;
}

export function DocumentiCollegati({
  ambito,
  riferimentoId,
  classe = 'altro',
  disabilitato,
  compatto,
}: {
  ambito: AmbitoDocumento;
  riferimentoId: number;
  classe?: string;
  disabilitato?: boolean;
  compatto?: boolean;
}) {
  const { db } = useApp();
  const { dati } = useDati((d) => documentiCollegati(d, ambito, riferimentoId), [ambito, riferimentoId]);
  const [cerca, setCerca] = React.useState(false);
  const { dati: tutti } = useDati(async (d) => (cerca ? elencoDocumenti(d) : []), [cerca]);
  const etichettaClasse = (c: string) => CLASSI_DOCUMENTO.find((x) => x.valore === c)?.etichetta ?? c;
  return (
    <div className="space-y-2">
      {dati && dati.length === 0 && !compatto && (
        <p className="text-sm text-muted-foreground">Nessun documento collegato.</p>
      )}
      {dati && dati.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {dati.map((d) => (
            <li key={d.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <button
                type="button"
                className="min-w-0 flex-1 truncate text-left text-primary hover:underline"
                onClick={() => void apriDocumento(db, d.id)}
              >
                {d.titolo}
              </button>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {etichettaClasse(d.classe)}
                {d.dataDocumento ? ` · ${formatData(d.dataDocumento)}` : ''}
              </span>
              {!disabilitato && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Scollega ${d.titolo}`}
                  title="Scollega (il documento resta in archivio)"
                  onClick={() =>
                    void esegui(
                      () => scollegaDocumento(db, d.id, ambito, riferimentoId).then(() => true),
                      'Documento scollegato',
                    )
                  }
                >
                  <Unlink />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabilitato && (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void caricaDocumento(db, { ambito, riferimentoId }, classe)}
          >
            <Upload /> Carica documento
          </Button>
          <Popover open={cerca} onOpenChange={setCerca}>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" size="sm">
                <Link2 /> Dall'archivio
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0">
              <Command loop>
                <Command.Input
                  autoFocus
                  placeholder="Cerca nell'archivio…"
                  className="h-10 w-full border-b bg-transparent px-3 outline-none"
                />
                <Command.List className="max-h-64 overflow-y-auto p-1">
                  <Command.Empty className="p-3 text-center text-sm text-muted-foreground">
                    <FolderOpen className="mx-auto mb-1 size-5" /> Nessun documento.
                  </Command.Empty>
                  {(tutti ?? [])
                    .filter((d) => !dati?.some((x) => x.id === d.id))
                    .map((d) => (
                      <Command.Item
                        key={d.id}
                        value={`${d.titolo} ${d.nomeFile} ${d.numero ?? ''} ${d.id}`}
                        onSelect={async () => {
                          setCerca(false);
                          await esegui(
                            () => collegaDocumento(db, d.id, ambito, riferimentoId).then(() => true),
                            'Documento collegato',
                          );
                        }}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm data-[selected=true]:bg-accent"
                      >
                        <Paperclip className="size-3.5 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{d.titolo}</span>
                        <span className="text-xs text-muted-foreground">
                          {d.dataDocumento ? formatData(d.dataDocumento) : ''}
                        </span>
                      </Command.Item>
                    ))}
                </Command.List>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
      )}
    </div>
  );
}
