// SPDX-License-Identifier: EUPL-1.2
/** Scelta di una persona già registrata, con ricerca. */
import * as React from 'react';
import { Command } from 'cmdk';
import { Check, ChevronDown, User, Building } from 'lucide-react';
import { nomePersona, type Persona } from '@/domain/types';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/overlay';

export function SceltaPersona({
  persone,
  valore,
  onValore,
  segnaposto = 'Cerca per nome o codice fiscale…',
  dettaglio,
  id,
}: {
  persone: (Persona & { extra?: string })[];
  valore: number | null;
  onValore: (id: number) => void;
  segnaposto?: string;
  dettaglio?: (p: Persona) => string | null;
  id?: string;
}) {
  const [aperta, setAperta] = React.useState(false);
  const scelta = persone.find((p) => p.id === valore);
  return (
    <Popover open={aperta} onOpenChange={setAperta}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          className="flex h-10 w-full items-center gap-2 rounded-lg border border-input bg-card px-3 text-left hover:bg-accent/50"
        >
          <span className={scelta ? 'flex-1 truncate' : 'flex-1 truncate text-muted-foreground'}>
            {scelta ? nomePersona(scelta) : segnaposto}
          </span>
          <ChevronDown className="size-4 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command loop>
          <Command.Input
            autoFocus
            placeholder={segnaposto}
            className="h-11 w-full border-b bg-transparent px-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground"
          />
          <Command.List className="max-h-72 overflow-y-auto p-1">
            <Command.Empty className="p-4 text-center text-sm text-muted-foreground">
              Nessuna persona trovata.
            </Command.Empty>
            {persone
              .filter((p) => !p.anonimizzata)
              .map((p) => (
                <Command.Item
                  key={p.id}
                  value={`${nomePersona(p)} ${p.codiceFiscale ?? ''} ${p.extra ?? ''} #${p.id}`}
                  onSelect={() => {
                    onValore(p.id);
                    setAperta(false);
                  }}
                  className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 data-[selected=true]:bg-accent"
                >
                  {p.tipo === 'giuridica' ? (
                    <Building className="size-4 text-muted-foreground" />
                  ) : (
                    <User className="size-4 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{nomePersona(p)}</span>
                    {(dettaglio?.(p) ?? p.codiceFiscale) && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {dettaglio?.(p) ?? p.codiceFiscale}
                      </span>
                    )}
                  </span>
                  {p.id === valore && <Check className="size-4 text-primary" />}
                </Command.Item>
              ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
