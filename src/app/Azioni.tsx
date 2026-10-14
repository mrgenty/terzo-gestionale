// SPDX-License-Identifier: EUPL-1.2
/** Azioni globali: pannelli laterali (movimento, socio, quota, donazione) e palette comandi Ctrl+K. */
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  FileChartColumn,
  HeartHandshake,
  IdCard,
  Search,
  UserPlus,
  User,
} from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { TipoMovimento } from '@/domain/types';
import { formatEuro } from '@/domain/money';
import { formatData } from '@/domain/date';
import { normalizza } from '@/domain/suggerimento';
import { elencoSoci, type SocioEsteso } from '@/data/repo/soci';
import { elencoMovimenti, type MovimentoEsteso } from '@/data/repo/movimenti';
import { useApp } from './stato';
import { PannelloMovimento } from './pannelli/PannelloMovimento';
import { PannelloSocio } from './pannelli/PannelloSocio';
import { PannelloQuota } from './pannelli/PannelloQuota';
import { PannelloDonazione } from './pannelli/PannelloDonazione';
import { navigazioneVisibile } from './navigazione';
import { useModuli } from './componenti/Attribuzioni';

/** Filtro della palette: tutte le parole cercate devono comparire (niente corrispondenze "sparse"). */
function filtraPalette(valore: string, ricerca: string) {
  const v = normalizza(valore);
  const parti = normalizza(ricerca).split(' ').filter(Boolean);
  if (!parti.length) return 1;
  if (!parti.every((p) => v.includes(p))) return 0;
  return v.startsWith(parti[0]) || v.includes(` ${parti[0]}`) ? 1 : 0.5;
}

interface Azioni {
  nuovoMovimento: (tipo: TipoMovimento, preset?: { categoriaId?: number; contoId?: number }) => void;
  modificaMovimento: (id: number) => void;
  nuovoSocio: () => void;
  modificaSocio: (id: number) => void;
  nuovoPagamentoQuota: (socioId?: number) => void;
  nuovaDonazione: (personaId?: number) => void;
  apriPalette: () => void;
}

const Contesto = React.createContext<Azioni | null>(null);
export const useAzioni = () => {
  const c = React.useContext(Contesto);
  if (!c) throw new Error('useAzioni fuori dal provider');
  return c;
};

type Pannello =
  | {
      tipo: 'movimento';
      tipoMovimento: TipoMovimento;
      id?: number;
      preset?: { categoriaId?: number; contoId?: number };
    }
  | { tipo: 'socio'; id?: number }
  | { tipo: 'quota'; socioId?: number }
  | { tipo: 'donazione'; personaId?: number }
  | null;

export function AzioniProvider({ children }: { children: React.ReactNode }) {
  const [pannello, setPannello] = React.useState<Pannello>(null);
  const [palette, setPalette] = React.useState(false);
  const azioni: Azioni = React.useMemo(
    () => ({
      nuovoMovimento: (tipoMovimento, preset) => setPannello({ tipo: 'movimento', tipoMovimento, preset }),
      modificaMovimento: (id) => setPannello({ tipo: 'movimento', tipoMovimento: 'uscita', id }),
      nuovoSocio: () => setPannello({ tipo: 'socio' }),
      modificaSocio: (id) => setPannello({ tipo: 'socio', id }),
      nuovoPagamentoQuota: (socioId) => setPannello({ tipo: 'quota', socioId }),
      nuovaDonazione: (personaId) => setPannello({ tipo: 'donazione', personaId }),
      apriPalette: () => setPalette(true),
    }),
    [],
  );

  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const chiudi = () => setPannello(null);
  return (
    <Contesto.Provider value={azioni}>
      {children}
      <DialogPrimitive.Root open={pannello?.tipo === 'movimento'} onOpenChange={(v) => !v && chiudi()}>
        {pannello?.tipo === 'movimento' && (
          <PannelloMovimento
            key={`${pannello.id ?? 'nuovo'}-${pannello.tipoMovimento}`}
            id={pannello.id}
            tipoIniziale={pannello.tipoMovimento}
            preset={pannello.preset}
            onChiudi={chiudi}
          />
        )}
      </DialogPrimitive.Root>
      <DialogPrimitive.Root open={pannello?.tipo === 'socio'} onOpenChange={(v) => !v && chiudi()}>
        {pannello?.tipo === 'socio' && (
          <PannelloSocio key={pannello.id ?? 'nuovo'} id={pannello.id} onChiudi={chiudi} />
        )}
      </DialogPrimitive.Root>
      <DialogPrimitive.Root open={pannello?.tipo === 'quota'} onOpenChange={(v) => !v && chiudi()}>
        {pannello?.tipo === 'quota' && <PannelloQuota socioId={pannello.socioId} onChiudi={chiudi} />}
      </DialogPrimitive.Root>
      <DialogPrimitive.Root open={pannello?.tipo === 'donazione'} onOpenChange={(v) => !v && chiudi()}>
        {pannello?.tipo === 'donazione' && (
          <PannelloDonazione personaId={pannello.personaId} onChiudi={chiudi} />
        )}
      </DialogPrimitive.Root>
      <Palette aperta={palette} onAperta={setPalette} azioni={azioni} />
    </Contesto.Provider>
  );
}

function Palette({
  aperta,
  onAperta,
  azioni,
}: {
  aperta: boolean;
  onAperta: (v: boolean) => void;
  azioni: Azioni;
}) {
  const { db, esercizi } = useApp();
  const navigazione = navigazioneVisibile(useModuli());
  const nav = useNavigate();
  const [soci, setSoci] = React.useState<SocioEsteso[]>([]);
  const [movimenti, setMovimenti] = React.useState<MovimentoEsteso[]>([]);
  const [testo, setTesto] = React.useState('');
  React.useEffect(() => {
    if (!aperta) return;
    setTesto('');
    void elencoSoci(db).then(setSoci);
    void elencoMovimenti(db).then(setMovimenti);
  }, [aperta, db]);
  const esegui = (fn: () => void) => {
    onAperta(false);
    setTimeout(fn, 0);
  };
  const voceCls =
    'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-[0.9375rem] data-[selected=true]:bg-accent [&_svg]:size-4 [&_svg]:text-muted-foreground';
  const gruppoCls =
    '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground';
  const mostraDati = testo.trim().length >= 2;
  return (
    <DialogPrimitive.Root open={aperta} onOpenChange={onAperta}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[15vh] z-50 w-[min(40rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl">
          <DialogPrimitive.Title className="sr-only">Cerca e lancia azioni</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Cerca soci, movimenti e pagine, oppure lancia un'azione
          </DialogPrimitive.Description>
          <Command label="Palette comandi" shouldFilter loop filter={filtraPalette}>
            <div className="flex items-center gap-2 border-b px-4">
              <Search className="size-4 text-muted-foreground" />
              <Command.Input
                value={testo}
                onValueChange={setTesto}
                placeholder="Cerca o scrivi un comando, es. «nuova uscita», «genera rendiconto»…"
                className="h-12 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground"
              />
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-6 text-center text-muted-foreground">
                Nessun risultato.
              </Command.Empty>
              <Command.Group heading="Azioni" className={gruppoCls}>
                <Command.Item
                  className={voceCls}
                  value="nuova uscita spesa pagamento"
                  onSelect={() => esegui(() => azioni.nuovoMovimento('uscita'))}
                >
                  <ArrowUpRight /> Nuova uscita
                </Command.Item>
                <Command.Item
                  className={voceCls}
                  value="nuova entrata incasso"
                  onSelect={() => esegui(() => azioni.nuovoMovimento('entrata'))}
                >
                  <ArrowDownLeft /> Nuova entrata
                </Command.Item>
                <Command.Item
                  className={voceCls}
                  value="nuovo giroconto prelievo versamento"
                  onSelect={() => esegui(() => azioni.nuovoMovimento('giroconto'))}
                >
                  <ArrowLeftRight /> Nuovo giroconto
                </Command.Item>
                <Command.Item
                  className={voceCls}
                  value="nuovo socio iscrizione"
                  onSelect={() => esegui(azioni.nuovoSocio)}
                >
                  <UserPlus /> Nuovo socio
                </Command.Item>
                <Command.Item
                  className={voceCls}
                  value="registra quota pagamento quota"
                  onSelect={() => esegui(() => azioni.nuovoPagamentoQuota())}
                >
                  <IdCard /> Registra pagamento quota
                </Command.Item>
                <Command.Item
                  className={voceCls}
                  value="nuova donazione erogazione liberale ricevuta"
                  onSelect={() => esegui(() => azioni.nuovaDonazione())}
                >
                  <HeartHandshake /> Nuova donazione
                </Command.Item>
                {[...esercizi].reverse().map((e) => (
                  <Command.Item
                    key={e.id}
                    className={voceCls}
                    value={`genera rendiconto ${e.nome} bilancio modello d e`}
                    onSelect={() => esegui(() => nav(`/rendiconti?esercizio=${e.id}`))}
                  >
                    <FileChartColumn /> Genera rendiconto {e.nome}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Pagine" className={gruppoCls}>
                {navigazione
                  .flatMap((g) => g.voci)
                  .map((v) => (
                    <Command.Item
                      key={v.to}
                      className={voceCls}
                      value={`vai a ${v.etichetta}`}
                      onSelect={() => esegui(() => nav(v.to))}
                    >
                      <v.icona /> {v.etichetta}
                    </Command.Item>
                  ))}
              </Command.Group>
              {mostraDati && (
                <Command.Group heading="Soci" className={gruppoCls}>
                  {soci.slice(0, 400).map((s) => (
                    <Command.Item
                      key={s.id}
                      className={voceCls}
                      value={`socio ${s.nominativo} ${s.numeroTessera ?? ''} ${s.persona.codiceFiscale ?? ''}`}
                      onSelect={() => esegui(() => azioni.modificaSocio(s.id))}
                    >
                      <User /> <span className="flex-1">{s.nominativo}</span>
                      {s.numeroTessera && (
                        <span className="text-sm text-muted-foreground">tessera {s.numeroTessera}</span>
                      )}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {mostraDati && (
                <Command.Group heading="Movimenti" className={gruppoCls}>
                  {movimenti.slice(0, 1500).map((m) => (
                    <Command.Item
                      key={m.id}
                      className={voceCls}
                      value={`movimento ${m.id} ${m.descrizione} ${m.controparte ?? ''} ${formatData(m.data)}`}
                      onSelect={() => esegui(() => azioni.modificaMovimento(m.id))}
                    >
                      {m.tipo === 'entrata' ? (
                        <ArrowDownLeft />
                      ) : m.tipo === 'uscita' ? (
                        <ArrowUpRight />
                      ) : (
                        <ArrowLeftRight />
                      )}
                      <span className="min-w-0 flex-1 truncate">{m.descrizione}</span>
                      <span className="text-sm text-muted-foreground tabular">
                        {formatData(m.data)} · {formatEuro(m.importo)}
                      </span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
