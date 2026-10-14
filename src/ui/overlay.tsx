// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { X } from 'lucide-react';
import { cn } from './cn';
import { Button } from './button';

// ---------- Dialog

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

const overlayCls =
  'fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] data-[state=open]:animate-[fade-in_150ms_ease-out]';

export function DialogContent({
  className,
  children,
  titolo,
  descrizione,
  larghezza = 'max-w-lg',
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  titolo: React.ReactNode;
  descrizione?: React.ReactNode;
  larghezza?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayCls} />
      <DialogPrimitive.Content
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[90vh] data-[state=open]:animate-[pop-in_150ms_ease-out] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-card shadow-2xl',
          larghezza,
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
          <div>
            <DialogPrimitive.Title className="text-lg font-semibold">{titolo}</DialogPrimitive.Title>
            {descrizione ? (
              <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
                {descrizione}
              </DialogPrimitive.Description>
            ) : (
              <DialogPrimitive.Description className="sr-only">{titolo}</DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Chiudi">
              <X />
            </Button>
          </DialogPrimitive.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('-mx-6 -mb-5 mt-6 flex justify-end gap-2 border-t bg-muted/40 px-6 py-4', className)}>
      {children}
    </div>
  );
}

// ---------- Sheet (pannello laterale)

export function SheetContent({
  titolo,
  descrizione,
  children,
  className,
  larghezza = 'w-[min(32rem,100vw)]',
  ...props
}: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
  titolo: React.ReactNode;
  descrizione?: React.ReactNode;
  larghezza?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30" />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex flex-col border-l bg-card shadow-2xl outline-none',
          'data-[state=open]:animate-[slide-in_160ms_ease-out]',
          larghezza,
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-4 border-b px-6 py-4">
          <div>
            <DialogPrimitive.Title className="text-lg font-semibold">{titolo}</DialogPrimitive.Title>
            <DialogPrimitive.Description
              className={descrizione ? 'mt-0.5 text-sm text-muted-foreground' : 'sr-only'}
            >
              {descrizione ?? titolo}
            </DialogPrimitive.Description>
          </div>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Chiudi">
              <X />
            </Button>
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

// ---------- Conferma (solo per azioni irreversibili)

export function Conferma({
  aperto,
  onAperto,
  titolo,
  descrizione,
  testoConferma = 'Conferma',
  pericolosa,
  onConferma,
  children,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  titolo: string;
  descrizione?: React.ReactNode;
  testoConferma?: string;
  pericolosa?: boolean;
  onConferma: () => void | Promise<void>;
  children?: React.ReactNode;
}) {
  const [inCorso, setInCorso] = React.useState(false);
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent titolo={titolo} descrizione={descrizione}>
        {children}
        <DialogFooter>
          <Button variant="outline" onClick={() => onAperto(false)}>
            Annulla
          </Button>
          <Button
            variant={pericolosa ? 'destructive' : 'default'}
            caricamento={inCorso}
            onClick={async () => {
              setInCorso(true);
              try {
                await onConferma();
                onAperto(false);
              } finally {
                setInCorso(false);
              }
            }}
          >
            {testoConferma}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Dropdown

export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;

export function DropdownMenuContent({
  className,
  align = 'end',
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownPrimitive.Content>) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 min-w-52 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg',
          className,
        )}
        {...props}
      />
    </DropdownPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownPrimitive.Item>) {
  return (
    <DropdownPrimitive.Item
      className={cn(
        'flex cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 py-2 text-[0.9375rem] outline-none data-[highlighted]:bg-accent data-[disabled]:opacity-50 [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}

export const DropdownMenuSeparator = () => <DropdownPrimitive.Separator className="my-1 h-px bg-border" />;
export const DropdownMenuLabel = ({ children }: { children: React.ReactNode }) => (
  <DropdownPrimitive.Label className="px-2.5 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
    {children}
  </DropdownPrimitive.Label>
);

// ---------- Popover

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export function PopoverContent({
  className,
  align = 'start',
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg outline-none',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

// ---------- Tooltip

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tooltip({
  contenuto,
  children,
  lato = 'top',
}: {
  contenuto: React.ReactNode;
  children: React.ReactNode;
  lato?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <TooltipPrimitive.Root delayDuration={250}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={lato}
          sideOffset={6}
          className="z-[60] max-w-xs rounded-md bg-foreground px-3 py-2 text-sm leading-snug text-background shadow-lg"
        >
          {contenuto}
          <TooltipPrimitive.Arrow className="fill-foreground" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
