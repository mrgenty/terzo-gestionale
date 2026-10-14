// SPDX-License-Identifier: EUPL-1.2
/**
 * Tabella dati: ricerca istantanea, filtri a chip, ordinamento, modifica inline delle celle semplici,
 * esportazione Excel con un clic. Basata su TanStack Table.
 */
import * as React from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown, FileSpreadsheet, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { normalizza } from '@/domain/suggerimento';
import { esportaTabella, type ColonnaExport } from '@/lib/excel';
import { piattaforma } from '@/platform';
import { Button } from './button';
import { Input } from './form';
import { cn } from './cn';
import { Skeleton } from './misc';

export interface FiltroChip<T> {
  id: string;
  etichetta: string;
  test: (r: T) => boolean;
  conteggio?: boolean;
}

export interface ColonnaTabella<T> {
  id: string;
  titolo: string;
  cella: (r: T) => React.ReactNode;
  /** Valore per ordinamento, ricerca ed export. */
  valore?: (r: T) => string | number | null;
  tipo?: 'testo' | 'euro' | 'data' | 'numero';
  allinea?: 'destra';
  larghezza?: string;
  /** Modifica inline: salva il nuovo testo (Invio per confermare, Esc per annullare). */
  modifica?: {
    salva: (r: T, valore: string) => Promise<void>;
    testo: (r: T) => string;
    disabilitata?: (r: T) => boolean;
  };
  ordinabile?: boolean;
  esporta?: boolean;
  nascondiSotto?: 'lg' | 'xl';
  /** Il testo può andare a capo (descrizioni lunghe). */
  avvolgi?: boolean;
  /** La colonna occupa lo spazio rimasto e il testo troppo lungo viene troncato. */
  riempi?: boolean;
}

function CellaModificabile<T>({
  riga,
  def,
}: {
  riga: T;
  def: NonNullable<ColonnaTabella<T>['modifica']> & { cella: React.ReactNode };
}) {
  const [modifica, setModifica] = React.useState(false);
  const [valore, setValore] = React.useState('');
  if (def.disabilitata?.(riga)) return <>{def.cella}</>;
  if (!modifica)
    return (
      <button
        type="button"
        className="-mx-1.5 -my-0.5 w-full cursor-text rounded px-1.5 py-0.5 text-left hover:bg-accent hover:ring-1 hover:ring-border"
        title="Fai clic per modificare"
        onClick={(e) => {
          e.stopPropagation();
          setValore(def.testo(riga));
          setModifica(true);
        }}
      >
        {def.cella}
      </button>
    );
  return (
    <Input
      autoFocus
      value={valore}
      className="h-8"
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setValore(e.target.value)}
      onKeyDown={async (e) => {
        if (e.key === 'Escape') setModifica(false);
        if (e.key === 'Enter') {
          e.preventDefault();
          try {
            await def.salva(riga, valore);
            setModifica(false);
          } catch (err) {
            toast.error((err as Error).message);
          }
        }
      }}
      onBlur={() => setModifica(false)}
    />
  );
}

export function Tabella<T>({
  dati,
  colonne,
  filtri = [],
  cerca = true,
  segnapostoCerca = 'Cerca…',
  onRiga,
  nomeExport,
  vuoto,
  caricamento,
  ordinamentoIniziale,
  azioni,
  filtroIniziale,
  rigaClasse,
  testId,
}: {
  dati: T[] | undefined;
  colonne: ColonnaTabella<T>[];
  filtri?: FiltroChip<T>[];
  cerca?: boolean;
  segnapostoCerca?: string;
  onRiga?: (r: T) => void;
  nomeExport?: string;
  vuoto?: React.ReactNode;
  caricamento?: boolean;
  ordinamentoIniziale?: SortingState;
  azioni?: React.ReactNode;
  filtroIniziale?: string | null;
  rigaClasse?: (r: T) => string | undefined;
  testId?: string;
}) {
  const [testo, setTesto] = React.useState('');
  const [filtro, setFiltro] = React.useState<string | null>(filtroIniziale ?? null);
  const [sorting, setSorting] = React.useState<SortingState>(ordinamentoIniziale ?? []);
  const [limite, setLimite] = React.useState(200);
  React.useEffect(() => setFiltro(filtroIniziale ?? null), [filtroIniziale]);

  const filtrati = React.useMemo(() => {
    const f = filtri.find((x) => x.id === filtro);
    return (dati ?? []).filter((r) => !f || f.test(r));
  }, [dati, filtri, filtro]);

  const columns = React.useMemo<ColumnDef<T>[]>(
    () =>
      colonne.map((c) => ({
        id: c.id,
        header: c.titolo,
        // undefined (non null) per mettere i valori mancanti in fondo nell'ordinamento
        accessorFn: (r: T) => c.valore?.(r) ?? undefined,
        enableSorting: c.ordinabile !== false && !!c.valore,
        sortUndefined: 'last',
        cell: (ctx) => {
          const r = ctx.row.original;
          return c.modifica ? (
            <CellaModificabile riga={r} def={{ ...c.modifica, cella: c.cella(r) }} />
          ) : (
            c.cella(r)
          );
        },
      })),
    [colonne],
  );

  const tabella = useReactTable({
    data: filtrati,
    columns,
    state: { sorting, globalFilter: testo },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn: (row, _id, q: string) => {
      const n = normalizza(q);
      if (!n) return true;
      const testoRiga = normalizza(colonne.map((c) => c.valore?.(row.original) ?? '').join(' '));
      return n.split(' ').every((p) => testoRiga.includes(p));
    },
  });

  const righe = tabella.getRowModel().rows;

  const esporta = async () => {
    const col: ColonnaExport<T>[] = colonne
      .filter((c) => c.esporta !== false && c.valore)
      .map((c) => ({ titolo: c.titolo, valore: (r) => c.valore!(r), tipo: c.tipo }));
    const bytes = await esportaTabella(
      nomeExport ?? 'Elenco',
      col,
      righe.map((r) => r.original),
    );
    const p = await piattaforma.salvaFile(`${nomeExport ?? 'elenco'}.xlsx`, bytes, {
      nome: 'Excel',
      estensioni: ['xlsx'],
    });
    if (p) toast.success('File Excel salvato', { description: p });
  };

  const nascondi = (c?: ColonnaTabella<T>) =>
    c?.nascondiSotto === 'lg'
      ? 'hidden lg:table-cell'
      : c?.nascondiSotto === 'xl'
        ? 'hidden xl:table-cell'
        : '';

  return (
    <div data-testid={testId}>
      {(cerca || filtri.length > 0 || nomeExport || azioni) && (
        <div className="mb-3 space-y-2.5">
          <div className="flex items-center gap-2">
            {cerca && (
              <div className="relative w-full max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={testo}
                  onChange={(e) => setTesto(e.target.value)}
                  placeholder={segnapostoCerca}
                  className="h-9 pl-9 pr-8"
                  aria-label={segnapostoCerca}
                />
                {testo && (
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground"
                    onClick={() => setTesto('')}
                    aria-label="Cancella ricerca"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
            )}
            <div className="ml-auto flex items-center gap-2">
              {azioni}
              {nomeExport && (
                <Button variant="outline" size="sm" onClick={esporta} disabled={!righe.length}>
                  <FileSpreadsheet /> Excel
                </Button>
              )}
            </div>
          </div>
          {filtri.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtri">
              <button
                onClick={() => setFiltro(null)}
                aria-pressed={filtro === null}
                className={cn(
                  'h-8 rounded-full border px-3 text-sm transition-colors',
                  filtro === null
                    ? 'border-foreground bg-foreground text-background'
                    : 'bg-card hover:bg-accent',
                )}
              >
                Tutti <span className="opacity-60">{dati?.length ?? 0}</span>
              </button>
              {filtri.map((f) => {
                const n = (dati ?? []).filter(f.test).length;
                return (
                  <button
                    key={f.id}
                    onClick={() => setFiltro(filtro === f.id ? null : f.id)}
                    aria-pressed={filtro === f.id}
                    className={cn(
                      'h-8 rounded-full border px-3 text-sm transition-colors',
                      filtro === f.id
                        ? 'border-foreground bg-foreground text-background'
                        : 'bg-card hover:bg-accent',
                    )}
                  >
                    {f.etichetta} <span className="opacity-60">{n}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <div className="overflow-hidden rounded-xl border bg-card">
        {caricamento && !dati ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 6 }, (_v, i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : !dati?.length && vuoto ? (
          vuoto
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[0.9375rem]">
              <thead className="border-b bg-muted/50">
                {tabella.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => {
                      const def = colonne.find((c) => c.id === h.column.id);
                      const s = h.column.getIsSorted();
                      return (
                        <th
                          key={h.id}
                          scope="col"
                          style={{ width: def?.larghezza }}
                          className={cn(
                            'h-10 whitespace-nowrap px-4 text-left text-sm font-medium text-muted-foreground',
                            def?.allinea === 'destra' && 'text-right',
                            nascondi(def),
                          )}
                          aria-sort={s === 'asc' ? 'ascending' : s === 'desc' ? 'descending' : undefined}
                        >
                          {h.column.getCanSort() ? (
                            <button
                              className={cn(
                                'inline-flex items-center gap-1 hover:text-foreground',
                                def?.allinea === 'destra' && 'flex-row-reverse',
                              )}
                              onClick={h.column.getToggleSortingHandler()}
                            >
                              {flexRender(h.column.columnDef.header, h.getContext())}
                              {s === 'asc' ? (
                                <ArrowUp className="size-3.5" />
                              ) : s === 'desc' ? (
                                <ArrowDown className="size-3.5" />
                              ) : (
                                <ChevronsUpDown className="size-3.5 opacity-40" />
                              )}
                            </button>
                          ) : (
                            flexRender(h.column.columnDef.header, h.getContext())
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y">
                {righe.slice(0, limite).map((r) => (
                  <tr
                    key={r.id}
                    onClick={onRiga ? () => onRiga(r.original) : undefined}
                    onKeyDown={
                      onRiga
                        ? (e) => e.key === 'Enter' && e.target === e.currentTarget && onRiga(r.original)
                        : undefined
                    }
                    tabIndex={onRiga ? 0 : undefined}
                    className={cn(
                      onRiga && 'cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/50',
                      rigaClasse?.(r.original),
                    )}
                  >
                    {r.getVisibleCells().map((c) => {
                      const def = colonne.find((x) => x.id === c.column.id);
                      return (
                        <td
                          key={c.id}
                          className={cn(
                            'px-4 py-2.5 align-middle',
                            !def?.avvolgi && 'whitespace-nowrap',
                            def?.riempi && 'w-full max-w-0',
                            def?.allinea === 'destra' && 'text-right tabular',
                            nascondi(def),
                          )}
                        >
                          {flexRender(c.column.columnDef.cell, c.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {!righe.length && (
                  <tr>
                    <td colSpan={colonne.length} className="px-4 py-10 text-center text-muted-foreground">
                      Nessun risultato{testo ? ` per «${testo}»` : ''}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {righe.length > limite && (
        <div className="mt-3 text-center">
          <Button variant="outline" size="sm" onClick={() => setLimite((l) => l + 500)}>
            Mostra altri ({righe.length - limite})
          </Button>
        </div>
      )}
    </div>
  );
}
