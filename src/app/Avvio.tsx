// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import {
  Building2,
  ChevronRight,
  CloudDownload,
  FlaskConical,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import { Button } from '@/ui/button';
import { Input, Label } from '@/ui/form';
import { Card, Avviso } from '@/ui/misc';
import {
  Conferma,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/ui/overlay';
import { formatData } from '@/domain/date';
import { piattaforma, type VoceEnte } from '@/platform';
import { verificaPassword, type HashPassword } from '@/lib/password';
import { Logo } from './Logo';
import { cloudDisponibile } from './cloud';
import { DialogoScaricaDalCloud } from './componenti/Cloud';

export function Caricamento({ messaggio }: { messaggio?: string }) {
  return (
    <div
      className="flex h-screen flex-col items-center justify-center gap-4 text-muted-foreground"
      aria-busy="true"
    >
      <Logo className="size-12" />
      <div className="flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" />
        <span>{messaggio ?? 'Avvio in corso…'}</span>
      </div>
    </div>
  );
}

function Cornice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,var(--primary-soft),transparent_60%)] p-6">
      <div className="w-full max-w-2xl">{children}</div>
    </div>
  );
}

export function SelezioneEnte({
  enti,
  onApri,
  onNuovo,
  onDemo,
  onRimuovi,
}: {
  enti: VoceEnte[];
  onApri: (v: VoceEnte) => void;
  onNuovo: () => void;
  onDemo: () => void;
  onRimuovi: (v: VoceEnte) => Promise<void>;
}) {
  const [daRimuovere, setDaRimuovere] = React.useState<VoceEnte | null>(null);
  const [dalCloud, setDalCloud] = React.useState(false);
  const scaricaDalCloud = cloudDisponibile() && (
    <DialogoScaricaDalCloud aperto={dalCloud} onAperto={setDalCloud} onScaricato={onApri} />
  );
  const [archivio, setArchivio] = React.useState('');
  React.useEffect(() => {
    void piattaforma.descrizioneArchivio().then(setArchivio);
  }, []);

  if (!enti.length) {
    return (
      <Cornice>
        <div className="text-center">
          <Logo className="mx-auto size-16" />
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Benvenuto in Terzo Gestionale</h1>
          <p className="mx-auto mt-3 max-w-lg text-lg text-muted-foreground">
            Il gestionale gratuito per associazioni ed enti del Terzo settore: soci, prima nota e rendiconto
            ministeriale, tutto sul tuo computer.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <button
            onClick={onNuovo}
            className="group flex flex-col items-start rounded-2xl border bg-card p-6 text-left shadow-sm transition hover:border-primary hover:shadow-md"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Building2 className="size-5" />
            </span>
            <span className="mt-4 text-lg font-semibold">Configura la tua associazione</span>
            <span className="mt-1 text-muted-foreground">4 passi guidati, meno di 3 minuti.</span>
            <span className="mt-4 inline-flex items-center gap-1 font-medium text-primary">
              Inizia <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
            </span>
          </button>
          <button
            onClick={onDemo}
            className="group flex flex-col items-start rounded-2xl border bg-card p-6 text-left shadow-sm transition hover:border-primary hover:shadow-md"
          >
            <span className="flex size-11 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
              <FlaskConical className="size-5" />
            </span>
            <span className="mt-4 text-lg font-semibold">Prova con dati di esempio</span>
            <span className="mt-1 text-muted-foreground">
              Un'associazione finta con un anno di movimenti per fare pratica.
            </span>
            <span className="mt-4 inline-flex items-center gap-1 font-medium text-primary">
              Esplora <ChevronRight className="size-4 transition group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
        {cloudDisponibile() && (
          <p className="mt-6 text-center">
            <Button variant="link" onClick={() => setDalCloud(true)}>
              <CloudDownload /> Hai già un ente nel cloud? Scaricalo su questo PC
            </Button>
          </p>
        )}
        {scaricaDalCloud}
        {piattaforma.tipo === 'browser' && (
          <Avviso tono="info" className="mt-8" titolo="Modalità browser">
            Stai usando la versione di prova nel browser: i dati restano solo in questo browser. Per l'uso
            reale installa l'app desktop.
          </Avviso>
        )}
      </Cornice>
    );
  }

  return (
    <Cornice>
      <div className="mb-8 flex items-center gap-3">
        <Logo className="size-10" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Quale ente vuoi aprire?</h1>
          <p className="text-muted-foreground">Ogni ente ha il suo archivio separato.</p>
        </div>
      </div>
      <Card className="divide-y overflow-hidden">
        {enti.map((e) => (
          <div key={e.id} className="flex items-center gap-2 pr-2 hover:bg-accent/60">
            <button
              className="flex min-w-0 flex-1 items-center gap-4 px-5 py-4 text-left"
              onClick={() => onApri(e)}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft font-semibold text-primary">
                {e.denominazione.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 truncate font-medium">
                  {e.denominazione}
                  {e.protetto && (
                    <Lock className="size-3.5 text-muted-foreground" aria-label="Protetto da password" />
                  )}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {e.ultimoAccesso
                    ? `Ultimo accesso ${formatData(e.ultimoAccesso.slice(0, 10))}`
                    : 'Mai aperto'}
                </span>
              </span>
              <ChevronRight className="size-5 text-muted-foreground" />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Altre azioni per ${e.denominazione}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => setDaRimuovere(e)} className="text-uscita">
                  <Trash2 /> Togli dall'elenco
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ))}
      </Card>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onNuovo}>
          <Plus /> Nuovo ente
        </Button>
        <Button variant="outline" onClick={onDemo}>
          <FlaskConical /> Ente di esempio
        </Button>
        {cloudDisponibile() && (
          <Button variant="outline" onClick={() => setDalCloud(true)}>
            <CloudDownload /> Scarica dal cloud
          </Button>
        )}
      </div>
      {scaricaDalCloud}
      {archivio && <p className="mt-6 text-sm text-muted-foreground">Archivio: {archivio}</p>}
      <Conferma
        aperto={!!daRimuovere}
        onAperto={(v) => !v && setDaRimuovere(null)}
        titolo={`Togliere "${daRimuovere?.denominazione}" dall'elenco?`}
        descrizione={
          piattaforma.tipo === 'desktop'
            ? "L'ente sparisce dall'elenco, ma il file con i dati resta nella cartella dell'archivio e i backup non vengono toccati."
            : 'Nel browser i dati di questo ente verranno cancellati definitivamente.'
        }
        testoConferma="Togli dall'elenco"
        pericolosa
        onConferma={() => onRimuovi(daRimuovere!)}
      />
    </Cornice>
  );
}

export function BloccoPassword({
  voce,
  hash,
  onSblocca,
  onIndietro,
}: {
  voce: VoceEnte;
  hash: HashPassword;
  onSblocca: () => void;
  onIndietro: () => void;
}) {
  const [pwd, setPwd] = React.useState('');
  const [errore, setErrore] = React.useState(false);
  const [verifica, setVerifica] = React.useState(false);
  return (
    <Cornice>
      <Card className="mx-auto max-w-md p-8">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <Lock className="size-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold">{voce.denominazione}</h1>
        <p className="mt-1 text-muted-foreground">Questo ente è protetto da password.</p>
        <form
          className="mt-6 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setVerifica(true);
            const ok = await verificaPassword(pwd, hash);
            setVerifica(false);
            if (ok) onSblocca();
            else setErrore(true);
          }}
        >
          <Label htmlFor="pwd">Password</Label>
          <Input
            id="pwd"
            type="password"
            autoFocus
            value={pwd}
            onChange={(e) => {
              setPwd(e.target.value);
              setErrore(false);
            }}
            aria-invalid={errore}
          />
          {errore && <p className="text-sm text-uscita">Password non corretta.</p>}
          <div className="flex justify-between pt-2">
            <Button type="button" variant="ghost" onClick={onIndietro}>
              Indietro
            </Button>
            <Button type="submit" caricamento={verifica}>
              Apri
            </Button>
          </div>
        </form>
      </Card>
    </Cornice>
  );
}
