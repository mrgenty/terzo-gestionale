// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { HelpCircle } from 'lucide-react';
import { cn } from './cn';
import { Tooltip } from './overlay';
import { GLOSSARIO } from './glossario';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-card text-card-foreground shadow-[0_1px_2px_rgba(60,40,20,0.04)]',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  titolo,
  descrizione,
  azioni,
  className,
}: {
  titolo: React.ReactNode;
  descrizione?: React.ReactNode;
  azioni?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-5 pt-4 pb-3', className)}>
      <div className="min-w-0">
        <h3 className="font-semibold leading-tight">{titolo}</h3>
        {descrizione && <p className="mt-1 text-sm text-muted-foreground">{descrizione}</p>}
      </div>
      {azioni && <div className="flex shrink-0 items-center gap-2">{azioni}</div>}
    </div>
  );
}

const coloriBadge = {
  neutro: 'bg-secondary text-secondary-foreground',
  primario: 'bg-primary-soft text-primary',
  entrata: 'bg-entrata-soft text-entrata',
  uscita: 'bg-uscita-soft text-uscita',
  avviso: 'bg-avviso-soft text-avviso',
  info: 'bg-info-soft text-info',
} as const;

export function Badge({
  tono = 'neutro',
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tono?: keyof typeof coloriBadge }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[0.8125rem] font-medium [&_svg]:size-3.5',
        coloriBadge[tono],
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton h-4 w-full', className)} aria-hidden />;
}

export function SkeletonPagina() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Caricamento">
      <Skeleton className="h-8 w-64" />
      <div className="grid grid-cols-3 gap-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

// ---------- Tabs

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex h-10 items-center gap-1 rounded-lg bg-muted p-1 text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export const TabsContent = ({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) => (
  <TabsPrimitive.Content className={cn('mt-4 outline-none', className)} {...props} />
);

export function Progress({ valore, className }: { valore: number; className?: string }) {
  return (
    <ProgressPrimitive.Root
      value={valore}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <ProgressPrimitive.Indicator
        className="h-full bg-primary transition-transform duration-200"
        style={{ transform: `translateX(-${100 - valore}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

// ---------- Intestazione di pagina

export function PageHeader({
  titolo,
  descrizione,
  azioni,
  icona: Icona,
}: {
  titolo: React.ReactNode;
  descrizione?: React.ReactNode;
  azioni?: React.ReactNode;
  icona?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3">
        {Icona && (
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <Icona className="size-5" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{titolo}</h1>
          {descrizione && <p className="mt-0.5 text-muted-foreground">{descrizione}</p>}
        </div>
      </div>
      {azioni && <div className="flex flex-wrap items-center gap-2">{azioni}</div>}
    </div>
  );
}

// ---------- Stato vuoto

export function StatoVuoto({
  icona: Icona,
  titolo,
  testo,
  azione,
  className,
}: {
  icona: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  titolo: string;
  testo?: React.ReactNode;
  azione?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 -m-3 rounded-full bg-primary-soft/60" />
        <div className="relative flex size-16 items-center justify-center rounded-2xl border bg-card shadow-sm">
          <Icona className="size-7 text-primary" strokeWidth={1.6} />
        </div>
      </div>
      <h3 className="text-lg font-semibold">{titolo}</h3>
      {testo && <p className="mt-1 max-w-md text-muted-foreground">{testo}</p>}
      {azione && <div className="mt-5 flex flex-wrap justify-center gap-2">{azione}</div>}
    </div>
  );
}

// ---------- Termine tecnico con spiegazione

export function Termine({ id, children }: { id: keyof typeof GLOSSARIO; children?: React.ReactNode }) {
  const voce = GLOSSARIO[id];
  return (
    <Tooltip contenuto={voce.spiegazione}>
      <span
        tabIndex={0}
        className="inline-flex cursor-help items-center gap-1 underline decoration-dotted decoration-muted-foreground/60 underline-offset-4"
      >
        {children ?? voce.termine}
        <HelpCircle className="size-3.5 text-muted-foreground" aria-hidden />
        <span className="sr-only">: {voce.spiegazione}</span>
      </span>
    </Tooltip>
  );
}

export function Aiuto({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip contenuto={children}>
      <button
        type="button"
        className="inline-flex text-muted-foreground hover:text-foreground"
        aria-label="Spiegazione"
      >
        <HelpCircle className="size-4" />
      </button>
    </Tooltip>
  );
}

export function Avviso({
  tono = 'avviso',
  icona: Icona,
  titolo,
  children,
  azione,
  className,
}: {
  tono?: 'avviso' | 'info' | 'uscita' | 'entrata';
  icona?: React.ComponentType<{ className?: string }>;
  titolo?: React.ReactNode;
  children?: React.ReactNode;
  azione?: React.ReactNode;
  className?: string;
}) {
  const toni = {
    avviso: 'border-avviso/30 bg-avviso-soft text-foreground [&_.icona]:text-avviso',
    info: 'border-info/30 bg-info-soft text-foreground [&_.icona]:text-info',
    uscita: 'border-uscita/30 bg-uscita-soft text-foreground [&_.icona]:text-uscita',
    entrata: 'border-entrata/30 bg-entrata-soft text-foreground [&_.icona]:text-entrata',
  };
  return (
    <div
      className={cn('flex items-start gap-3 rounded-lg border px-4 py-3', toni[tono], className)}
      role="status"
    >
      {Icona && <Icona className="icona mt-0.5 size-5 shrink-0" />}
      <div className="min-w-0 flex-1">
        {titolo && <p className="font-medium">{titolo}</p>}
        {children && <div className={cn('text-sm', titolo && 'mt-0.5')}>{children}</div>}
      </div>
      {azione && <div className="shrink-0">{azione}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1.5 font-sans text-[0.7rem] font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}
