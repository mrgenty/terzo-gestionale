// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import * as LabelPrimitive from '@radix-ui/react-label';
import * as SelectPrimitive from '@radix-ui/react-select';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from './cn';
import { formatImporto, parseEuro } from '@/domain/money';

const campoBase =
  'flex w-full rounded-lg border border-input bg-card px-3 text-[0.9375rem] text-foreground placeholder:text-muted-foreground/80 transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-0 disabled:opacity-60 aria-[invalid=true]:border-uscita';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(campoBase, 'h-10', className)} {...props} />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(campoBase, 'min-h-24 py-2 leading-relaxed', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn('text-sm font-medium text-foreground', className)}
    {...props}
  />
));
Label.displayName = 'Label';

/** Etichetta + controllo + aiuto/errore, con collegamenti ARIA. */
export function Campo({
  etichetta,
  aiuto,
  errore,
  children,
  className,
  obbligatorio,
  id,
}: {
  etichetta: React.ReactNode;
  aiuto?: React.ReactNode;
  errore?: string;
  children: React.ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>;
  className?: string;
  obbligatorio?: boolean;
  id?: string;
}) {
  const autoId = React.useId();
  const cid = id ?? children.props.id ?? autoId;
  const descId = `${cid}-desc`;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label htmlFor={cid}>
        {etichetta}
        {obbligatorio && <span className="text-uscita"> *</span>}
      </Label>
      {React.cloneElement(children, {
        id: cid,
        'aria-invalid': errore ? true : undefined,
        'aria-describedby': aiuto || errore ? descId : undefined,
      })}
      {(errore || aiuto) && (
        <p id={descId} className={cn('text-sm', errore ? 'text-uscita' : 'text-muted-foreground')}>
          {errore ?? aiuto}
        </p>
      )}
    </div>
  );
}

/** Campo importo in euro: l'utente scrive "12,50", il valore è in centesimi. */
export const ImportoInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    valore: number | null;
    onValore: (c: number | null) => void;
    grande?: boolean;
  }
>(({ valore, onValore, grande, className, onBlur, ...props }, ref) => {
  const [testo, setTesto] = React.useState(valore != null ? formatImporto(valore) : '');
  const [focus, setFocus] = React.useState(false);
  React.useEffect(() => {
    if (!focus) setTesto(valore != null ? formatImporto(valore) : '');
  }, [valore, focus]);
  return (
    <div className="relative">
      <span
        className={cn(
          'pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground',
          grande ? 'left-4 text-2xl' : 'left-3',
        )}
      >
        €
      </span>
      <input
        ref={ref}
        inputMode="decimal"
        autoComplete="off"
        className={cn(
          campoBase,
          'tabular text-right',
          grande ? 'h-16 pl-10 pr-4 text-3xl font-semibold tracking-tight' : 'h-10 pl-7',
          className,
        )}
        value={testo}
        placeholder="0,00"
        onFocus={(e) => {
          setFocus(true);
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => {
          setTesto(e.target.value);
          const c = parseEuro(e.target.value);
          onValore(c);
        }}
        onBlur={(e) => {
          setFocus(false);
          const c = parseEuro(testo);
          setTesto(c != null ? formatImporto(c) : '');
          onBlur?.(e);
        }}
        {...props}
      />
    </div>
  );
});
ImportoInput.displayName = 'ImportoInput';

export const DataInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      type="date"
      lang="it-IT"
      className={cn(campoBase, 'h-10 tabular', className)}
      {...props}
    />
  ),
);
DataInput.displayName = 'DataInput';

// ---------- Select (Radix)

export interface Opzione {
  valore: string;
  etichetta: React.ReactNode;
  descrizione?: string;
}

export function Select({
  valore,
  onValore,
  opzioni,
  segnaposto = 'Scegli…',
  className,
  id,
  disabled,
  'aria-label': ariaLabel,
}: {
  valore: string | undefined;
  onValore: (v: string) => void;
  opzioni: Opzione[];
  segnaposto?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  return (
    <SelectPrimitive.Root value={valore} onValueChange={onValore} disabled={disabled}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(campoBase, 'h-10 items-center justify-between gap-2 text-left', className)}
      >
        <span className="min-w-0 flex-1 truncate">
          <SelectPrimitive.Value placeholder={<span className="text-muted-foreground">{segnaposto}</span>} />
        </span>
        <SelectPrimitive.Icon>
          <ChevronDown className="size-4 opacity-60" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg"
        >
          <SelectPrimitive.Viewport className="p-1">
            {opzioni.map((o) => (
              <SelectPrimitive.Item
                key={o.valore}
                value={o.valore}
                className="relative flex cursor-pointer select-none items-center rounded-md py-2 pl-8 pr-3 text-[0.9375rem] outline-none data-[highlighted]:bg-accent"
              >
                <SelectPrimitive.ItemIndicator className="absolute left-2">
                  <Check className="size-4 text-primary" />
                </SelectPrimitive.ItemIndicator>
                <div>
                  <SelectPrimitive.ItemText>{o.etichetta}</SelectPrimitive.ItemText>
                  {o.descrizione && <div className="text-sm text-muted-foreground">{o.descrizione}</div>}
                </div>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    className={cn(
      'peer size-5 shrink-0 rounded-md border border-input bg-card data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground',
      className,
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="flex items-center justify-center">
      <Check className="size-3.5" strokeWidth={3} />
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = 'Checkbox';

export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      'inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors data-[state=checked]:bg-primary',
      className,
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb className="block size-5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-5" />
  </SwitchPrimitive.Root>
));
Switch.displayName = 'Switch';

/** Riga con interruttore e testo esplicativo. */
export function Interruttore({
  etichetta,
  descrizione,
  checked,
  onChange,
  id,
}: {
  etichetta: React.ReactNode;
  descrizione?: React.ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  id?: string;
}) {
  const autoId = React.useId();
  const cid = id ?? autoId;
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border bg-card p-3">
      <div>
        <Label htmlFor={cid} className="cursor-pointer">
          {etichetta}
        </Label>
        {descrizione && <p className="mt-0.5 text-sm text-muted-foreground">{descrizione}</p>}
      </div>
      <Switch id={cid} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
