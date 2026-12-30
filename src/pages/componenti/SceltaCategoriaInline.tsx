// SPDX-License-Identifier: EUPL-1.2
/** Modifica al volo della categoria di un movimento, direttamente dalla tabella. */
import * as React from 'react';
import { Command } from 'cmdk';
import { toast } from 'sonner';
import { CircleAlert } from 'lucide-react';
import type { Categoria } from '@/domain/types';
import { aggiornaMovimento, type MovimentoEsteso } from '@/data/repo/movimenti';
import { latoMovimento } from '@/domain/storni';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/overlay';
import { IconaCategoria } from '@/ui/icona';
import { Badge } from '@/ui/misc';
import { esegui, useApp } from '@/app/stato';

export function SceltaCategoriaInline({
  movimento: m,
  categorie,
  disabilitata,
}: {
  movimento: MovimentoEsteso;
  categorie: Categoria[];
  disabilitata?: boolean;
}) {
  const { db } = useApp();
  const [aperta, setAperta] = React.useState(false);
  const etichetta = m.categoriaNome ? (
    <span className="text-sm">
      {m.categoriaNome}
      {m.storno && <span className="text-muted-foreground"> · storno</span>}
    </span>
  ) : (
    <Badge tono="avviso">
      <CircleAlert /> Da categorizzare
    </Badge>
  );
  const tipo = latoMovimento(m);
  if (disabilitata || tipo === 'giroconto') return etichetta;
  return (
    <Popover open={aperta} onOpenChange={setAperta}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(e) => e.stopPropagation()}
          className="-mx-1.5 rounded px-1.5 py-0.5 text-left hover:bg-accent hover:ring-1 hover:ring-border"
          title="Cambia categoria"
        >
          {etichetta}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" onClick={(e) => e.stopPropagation()}>
        <Command loop>
          <Command.Input
            autoFocus
            placeholder="Cerca categoria…"
            className="h-10 w-full border-b bg-transparent px-3 outline-none"
          />
          <Command.List className="max-h-64 overflow-y-auto p-1">
            <Command.Empty className="p-3 text-center text-sm text-muted-foreground">
              Nessuna categoria.
            </Command.Empty>
            {categorie
              .filter((c) => c.tipo === tipo && c.attiva)
              .map((c) => (
                <Command.Item
                  key={c.id}
                  value={`${c.nome} ${c.paroleChiave}`}
                  onSelect={async () => {
                    setAperta(false);
                    const ok = await esegui(() =>
                      aggiornaMovimento(db, m.id, { categoriaId: c.id }).then(() => true),
                    );
                    if (ok) toast.success(`Categoria: ${c.nome}`);
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 data-[selected=true]:bg-accent"
                >
                  <IconaCategoria nome={c.icona} tipo={tipo} dimensione="sm" />
                  <span className="truncate">{c.nome}</span>
                </Command.Item>
              ))}
          </Command.List>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
