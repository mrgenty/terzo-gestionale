// SPDX-License-Identifier: EUPL-1.2
/** Scelta della categoria con ricerca, icone e categoria suggerita. */
import * as React from 'react';
import { Command } from 'cmdk';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import type { Categoria } from '@/domain/types';
import { descriviVoce } from '@/domain/config/modelloD';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/overlay';
import { IconaCategoria } from '@/ui/icona';
import { cn } from '@/ui/cn';

export function SceltaCategoria({
  categorie,
  tipo,
  valore,
  onValore,
  suggerita,
  id,
}: {
  categorie: Categoria[];
  tipo: 'entrata' | 'uscita';
  valore: number | null;
  onValore: (id: number | null) => void;
  suggerita: number | null;
  id?: string;
}) {
  const [aperta, setAperta] = React.useState(false);
  const elenco = categorie.filter((c) => c.tipo === tipo && (c.attiva || c.id === valore));
  const scelta = categorie.find((c) => c.id === valore);
  const sugg =
    suggerita != null && suggerita !== valore ? categorie.find((c) => c.id === suggerita) : undefined;
  return (
    <div className="space-y-2">
      <Popover open={aperta} onOpenChange={setAperta}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            className="flex h-12 w-full items-center gap-3 rounded-lg border border-input bg-card px-2.5 text-left hover:bg-accent/50"
          >
            {scelta ? (
              <>
                <IconaCategoria nome={scelta.icona} tipo={tipo} dimensione="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{scelta.nome}</span>
                </span>
              </>
            ) : (
              <span className="flex-1 pl-1 text-muted-foreground">Scegli la categoria…</span>
            )}
            <ChevronDown className="size-4 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command loop>
            <Command.Input
              autoFocus
              placeholder="Cerca categoria…"
              className="h-11 w-full border-b bg-transparent px-3 text-[0.9375rem] outline-none placeholder:text-muted-foreground"
            />
            <Command.List className="max-h-72 overflow-y-auto p-1">
              <Command.Empty className="p-4 text-center text-sm text-muted-foreground">
                Nessuna categoria trovata.
              </Command.Empty>
              {elenco.map((c) => (
                <Command.Item
                  key={c.id}
                  value={`${c.nome} ${c.paroleChiave}`}
                  onSelect={() => {
                    onValore(c.id);
                    setAperta(false);
                  }}
                  className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 data-[selected=true]:bg-accent"
                >
                  <IconaCategoria nome={c.icona} tipo={tipo} dimensione="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{c.nome}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {descriviVoce(c.voceD)}
                    </span>
                  </span>
                  {c.id === valore && <Check className="size-4 text-primary" />}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </PopoverContent>
      </Popover>
      {sugg && (
        <button
          type="button"
          onClick={() => onValore(sugg.id)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-3 py-1 text-sm text-primary hover:border-primary',
          )}
        >
          <Sparkles className="size-3.5" /> Suggerita: <strong className="font-medium">{sugg.nome}</strong>
        </button>
      )}
    </div>
  );
}
