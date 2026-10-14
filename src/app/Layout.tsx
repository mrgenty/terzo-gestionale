// SPDX-License-Identifier: EUPL-1.2
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronsUpDown,
  HeartHandshake,
  IdCard,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Plus,
  ScrollText,
  Search,
  Sun,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/ui/button';
import { Kbd, Badge } from '@/ui/misc';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { useApp } from './stato';
import { useTema } from './preferenze';
import { Logo } from './Logo';
import { AzioniProvider, useAzioni } from './Azioni';
import { navigazioneVisibile } from './navigazione';
import { useModuli } from './componenti/Attribuzioni';
import { Home } from '@/pages/Home';
import { PrimaNota } from '@/pages/PrimaNota';
import { PianoConti } from '@/pages/PianoConti';
import { Soci } from '@/pages/Soci';
import { Quote } from '@/pages/Quote';
import { Volontari } from '@/pages/Volontari';
import { Donazioni } from '@/pages/Donazioni';
import { Rendiconti } from '@/pages/Rendiconti';
import { Verbali, EditorVerbale } from '@/pages/Verbali';
import { Scadenze } from '@/pages/Scadenze';
import { Privacy } from '@/pages/Privacy';
import { Backup } from '@/pages/Backup';
import { Importa } from '@/pages/Importa';
import { Impostazioni } from '@/pages/Impostazioni';
import { Eventi, SchedaEvento } from '@/pages/Eventi';
import { Raccolte, SchedaRaccolta } from '@/pages/Raccolte';
import { CinquePerMille, SchedaCinquePerMille } from '@/pages/CinquePerMille';
import { Documenti } from '@/pages/Documenti';
import { Turni } from '@/pages/Turni';
import { Budget } from '@/pages/Budget';
import { Chiusura } from '@/pages/Chiusura';

function Sidebar() {
  const { ente, chiudiEnte } = useApp();
  const [tema, setTema] = useTema();
  const navigazione = navigazioneVisibile(useModuli());
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Logo className="size-7" />
        <span className="font-semibold tracking-tight">Terzo Gestionale</span>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2" aria-label="Navigazione principale">
        {navigazione.map((g, i) => (
          <div key={i}>
            {g.sezione && (
              <div className="px-2.5 pb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {g.sezione}
              </div>
            )}
            <ul className="space-y-0.5">
              {g.voci.map((v) => (
                <li key={v.to}>
                  <NavLink
                    to={v.to}
                    end={v.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[0.9375rem] transition-colors',
                        isActive
                          ? 'bg-card font-medium text-foreground shadow-sm ring-1 ring-border'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <v.icona className={cn('size-[1.1rem]', isActive && 'text-primary')} />
                        {v.etichetta}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-accent">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-sm font-semibold text-primary">
                {ente.denominazione.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium leading-tight" title={ente.denominazione}>
                  {ente.denominazione}
                </span>
                <span className="block text-xs text-muted-foreground">{ente.formaGiuridica}</span>
              </span>
              <ChevronsUpDown className="size-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <DropdownMenuLabel>Aspetto</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => setTema('chiaro')}>
              <Sun /> Chiaro {tema === 'chiaro' && '✓'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTema('scuro')}>
              <Moon /> Scuro {tema === 'scuro' && '✓'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setTema('auto')}>
              <Monitor /> Automatico {tema === 'auto' && '✓'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void chiudiEnte()}>
              <LogOut /> Cambia ente
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}

function SelettoreEsercizio() {
  const { esercizi, esercizio, setEsercizioId } = useApp();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2" aria-label="Cambia esercizio">
          <span className="text-muted-foreground">Esercizio</span>
          <span className="font-semibold">{esercizio.nome}</span>
          {esercizio.stato === 'chiuso' && <Lock className="text-muted-foreground" />}
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Esercizi</DropdownMenuLabel>
        {[...esercizi].reverse().map((e) => (
          <DropdownMenuItem key={e.id} onSelect={() => setEsercizioId(e.id)}>
            <span className="flex-1">{e.nome}</span>
            {e.stato === 'chiuso' ? <Badge>chiuso</Badge> : <Badge tono="entrata">aperto</Badge>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuNuovo() {
  const a = useAzioni();
  const nav = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button data-testid="nuovo">
          <Plus /> Nuovo
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuItem onSelect={() => a.nuovoMovimento('entrata')}>
          <ArrowDownLeft className="text-entrata" /> Entrata
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => a.nuovoMovimento('uscita')}>
          <ArrowUpRight className="text-uscita" /> Uscita
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => a.nuovoMovimento('giroconto')}>
          <ArrowLeftRight /> Giroconto
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => a.nuovoSocio()}>
          <UserPlus /> Socio
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => a.nuovoPagamentoQuota()}>
          <IdCard /> Quota
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => a.nuovaDonazione()}>
          <HeartHandshake /> Donazione
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => nav('/verbali/nuovo')}>
          <ScrollText /> Verbale
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Topbar() {
  const a = useAzioni();
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-6 backdrop-blur">
      <SelettoreEsercizio />
      <button
        onClick={a.apriPalette}
        className="ml-auto flex h-9 w-80 items-center gap-2 rounded-lg border bg-card px-3 text-sm text-muted-foreground hover:bg-accent"
      >
        <Search className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left">Cerca o esegui un comando…</span>
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </button>
      <MenuNuovo />
    </header>
  );
}

export function Layout() {
  return (
    <AzioniProvider>
      <div className="flex h-screen overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="min-h-0 flex-1 overflow-y-auto" id="contenuto">
            <div className="mx-auto max-w-[1400px] px-8 py-7">
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/prima-nota" element={<PrimaNota />} />
                <Route path="/piano-dei-conti" element={<PianoConti />} />
                <Route path="/soci" element={<Soci />} />
                <Route path="/quote" element={<Quote />} />
                <Route path="/volontari" element={<Volontari />} />
                <Route path="/donazioni" element={<Donazioni />} />
                <Route path="/rendiconti" element={<Rendiconti />} />
                <Route path="/verbali" element={<Verbali />} />
                <Route path="/verbali/:id" element={<EditorVerbale />} />
                <Route path="/scadenze" element={<Scadenze />} />
                <Route path="/privacy" element={<Privacy />} />
                <Route path="/backup" element={<Backup />} />
                <Route path="/importa" element={<Importa />} />
                <Route path="/impostazioni" element={<Impostazioni />} />
                <Route path="/eventi" element={<Eventi />} />
                <Route path="/eventi/:id" element={<SchedaEvento />} />
                <Route path="/raccolte" element={<Raccolte />} />
                <Route path="/raccolte/:id" element={<SchedaRaccolta />} />
                <Route path="/cinque-per-mille" element={<CinquePerMille />} />
                <Route path="/cinque-per-mille/:id" element={<SchedaCinquePerMille />} />
                <Route path="/documenti" element={<Documenti />} />
                <Route path="/turni" element={<Turni />} />
                <Route path="/budget" element={<Budget />} />
                <Route path="/chiusura" element={<Chiusura />} />
                <Route path="*" element={<Home />} />
              </Routes>
            </div>
          </main>
        </div>
      </div>
    </AzioniProvider>
  );
}
