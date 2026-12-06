// SPDX-License-Identifier: EUPL-1.2
/** Componenti del cloud comuni a Impostazioni › Cloud e all'elenco degli enti. */
import * as React from 'react';
import { toast } from 'sonner';
import { CloudDownload, KeyRound, LogIn, Plus, ShieldAlert, Trash2, UserPlus } from 'lucide-react';
import {
  cloud,
  etichettaPredefinita,
  ErroreCloud,
  SERVER_PREDEFINITO,
  type EnteRemoto,
  type StatoCloud,
} from '@/app/cloud';
import { apriInformativaPrivacy } from '@/app/informativa';
import { piattaforma, type VoceEnte } from '@/platform';
import { Button } from '@/ui/button';
import { Campo, Checkbox, Input } from '@/ui/form';
import { Avviso, Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/misc';
import { Dialog, DialogContent, DialogFooter } from '@/ui/overlay';

export const messaggioCloud = (e: unknown) =>
  e instanceof ErroreCloud ? e.message : `Errore: ${(e as Error)?.message ?? String(e)}`;

/** Stato del cloud su questo PC, con ricarica. */
export function useStatoCloud() {
  const [stato, setStato] = React.useState<StatoCloud | null>(null);
  const ricarica = React.useCallback(async () => {
    setStato(await cloud.stato());
  }, []);
  React.useEffect(() => {
    void ricarica();
  }, [ricarica]);
  return { stato, ricarica };
}

function Errore({ testo }: { testo: string | null }) {
  if (!testo) return null;
  return (
    <p className="text-sm text-uscita" role="alert">
      {testo}
    </p>
  );
}

// ---------- accesso, registrazione, recupero ----------

export function AccessoCloud({ stato, onFatto }: { stato: StatoCloud | null; onFatto: () => void }) {
  const [scheda, setScheda] = React.useState<'accedi' | 'registrati' | 'recupero'>('accedi');
  const [email, setEmail] = React.useState(stato?.email ?? '');
  const [password, setPassword] = React.useState('');
  const [conferma, setConferma] = React.useState('');
  const [invito, setInvito] = React.useState('');
  const [etichetta, setEtichetta] = React.useState(etichettaPredefinita);
  const [server, setServer] = React.useState(stato?.server || SERVER_PREDEFINITO);
  const [consapevole, setConsapevole] = React.useState(false);
  const [codici, setCodici] = React.useState<{ ente: string; codice: string }[]>(() => {
    const enti = Object.values(stato?.enti ?? {}).map((e) => ({ ente: e.ente, codice: '' }));
    return enti.length ? enti : [{ ente: '', codice: '' }];
  });
  const [errore, setErrore] = React.useState<string | null>(null);
  const [inCorso, setInCorso] = React.useState(false);

  const esegui = async (fn: () => Promise<void>, successo: string) => {
    setErrore(null);
    setInCorso(true);
    try {
      await fn();
      toast.success(successo);
      onFatto();
    } catch (e) {
      setErrore(messaggioCloud(e));
    } finally {
      setInCorso(false);
    }
  };

  const nuovaPasswordValida = () => {
    if (password.length < 10) return 'La password deve avere almeno 10 caratteri.';
    if (password !== conferma) return 'Le due password non coincidono.';
    return null;
  };

  const campiComuni = (
    <>
      <Campo etichetta="Email">
        <Input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Campo>
    </>
  );

  const avanzate = (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">Opzioni avanzate</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Campo etichetta="Nome di questo PC" aiuto="Lo vedono gli altri tuoi dispositivi.">
          <Input value={etichetta} maxLength={120} onChange={(e) => setEtichetta(e.target.value)} />
        </Campo>
        <Campo etichetta="Server" aiuto="Cambialo solo se usi un server tuo.">
          <Input value={server} onChange={(e) => setServer(e.target.value)} />
        </Campo>
      </div>
    </details>
  );

  return (
    <Tabs value={scheda} onValueChange={(v) => (setScheda(v as typeof scheda), setErrore(null))}>
      <TabsList>
        <TabsTrigger value="accedi">
          <LogIn /> Accedi
        </TabsTrigger>
        <TabsTrigger value="registrati">
          <UserPlus /> Crea l’account
        </TabsTrigger>
        <TabsTrigger value="recupero">
          <KeyRound /> Password dimenticata
        </TabsTrigger>
      </TabsList>

      <TabsContent value="accedi">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void esegui(() => cloud.accedi(server, email, password, etichetta), 'Accesso al cloud eseguito');
          }}
        >
          {campiComuni}
          <Campo etichetta="Password del cloud">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Campo>
          {avanzate}
          <Errore testo={errore} />
          <Button type="submit" caricamento={inCorso} disabled={!email || !password}>
            Accedi
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="registrati">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const p = nuovaPasswordValida();
            if (p) return setErrore(p);
            void esegui(
              () => cloud.registra(server, invito, email, password, etichetta),
              'Account del cloud creato',
            );
          }}
        >
          <p className="text-sm text-muted-foreground">
            Il cloud è in beta gratuita e si entra con un invito. Tutto viene cifrato su questo PC prima di
            partire: chi gestisce il servizio non può leggere né i dati né i nomi degli enti.{' '}
            <Button
              type="button"
              variant="link"
              className="text-sm"
              onClick={() => void apriInformativaPrivacy()}
            >
              Informativa privacy
            </Button>
          </p>
          <Campo etichetta="Codice di invito">
            <Input
              value={invito}
              autoComplete="off"
              onChange={(e) => setInvito(e.target.value.toUpperCase())}
            />
          </Campo>
          {campiComuni}
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etichetta="Password del cloud" aiuto="Almeno 10 caratteri. Meglio una frase.">
              <Input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Campo>
            <Campo etichetta="Ripeti la password">
              <Input
                type="password"
                autoComplete="new-password"
                value={conferma}
                onChange={(e) => setConferma(e.target.value)}
              />
            </Campo>
          </div>
          <Avviso tono="avviso" icona={ShieldAlert} titolo="La password non si può recuperare dal server">
            Se la dimentichi servirà il codice di recupero di ogni ente, che il programma ti farà stampare
            quando attivi il cloud. Senza password e senza codici, le copie nel cloud sono perse (restano
            quelle sui PC).
          </Avviso>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={consapevole} onCheckedChange={(v) => setConsapevole(v === true)} />
            <span>Ho capito: conserverò la password e i codici di recupero.</span>
          </label>
          {avanzate}
          <Errore testo={errore} />
          <Button type="submit" caricamento={inCorso} disabled={!consapevole || !invito || !email}>
            Crea l’account
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="recupero">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const p = nuovaPasswordValida();
            if (p) return setErrore(p);
            void esegui(
              () =>
                cloud.reimposta(
                  server,
                  email,
                  password,
                  codici.filter((c) => c.ente.trim() || c.codice.trim()),
                  etichetta,
                ),
              'Nuova password impostata',
            );
          }}
        >
          <p className="text-sm text-muted-foreground">
            Servono il codice di recupero e l’identificativo di <strong>ogni</strong> ente del tuo account: li
            trovi nei fogli stampati all’attivazione.
          </p>
          {campiComuni}
          {codici.map((c, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[14rem_1fr_auto]">
              <Input
                aria-label={`Identificativo dell'ente ${i + 1}`}
                placeholder="ente_…"
                value={c.ente}
                onChange={(e) =>
                  setCodici(codici.map((x, j) => (j === i ? { ...x, ente: e.target.value } : x)))
                }
              />
              <Input
                aria-label={`Codice di recupero dell'ente ${i + 1}`}
                placeholder="XXXX-XXXX-…"
                autoComplete="off"
                value={c.codice}
                onChange={(e) =>
                  setCodici(codici.map((x, j) => (j === i ? { ...x, codice: e.target.value } : x)))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Togli"
                disabled={codici.length === 1}
                onClick={() => setCodici(codici.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCodici([...codici, { ente: '', codice: '' }])}
          >
            <Plus /> Altro ente
          </Button>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo etichetta="Nuova password">
              <Input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Campo>
            <Campo etichetta="Ripeti la nuova password">
              <Input
                type="password"
                autoComplete="new-password"
                value={conferma}
                onChange={(e) => setConferma(e.target.value)}
              />
            </Campo>
          </div>
          {avanzate}
          <Errore testo={errore} />
          <Button type="submit" caricamento={inCorso} disabled={!email}>
            Imposta la nuova password
          </Button>
        </form>
      </TabsContent>
    </Tabs>
  );
}

// ---------- password richiesta per le operazioni sulle chiavi ----------

export function DialogoPassword({
  aperto,
  onAperto,
  titolo,
  descrizione,
  testoConferma = 'Continua',
  onPassword,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  titolo: string;
  descrizione?: string;
  testoConferma?: string;
  /** Riceve la password già verificata (la chiave principale resta in memoria per questa sessione). */
  onPassword: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = React.useState('');
  const [errore, setErrore] = React.useState<string | null>(null);
  const [inCorso, setInCorso] = React.useState(false);
  React.useEffect(() => {
    if (!aperto) {
      setPassword('');
      setErrore(null);
    }
  }, [aperto]);
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent titolo={titolo} descrizione={descrizione}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErrore(null);
            setInCorso(true);
            try {
              await cloud.verificaPassword(password);
              await onPassword(password);
              onAperto(false);
            } catch (x) {
              setErrore(messaggioCloud(x));
            } finally {
              setInCorso(false);
            }
          }}
        >
          <Campo etichetta="Password del cloud">
            <Input
              type="password"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Campo>
          <div className="mt-2">
            <Errore testo={errore} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onAperto(false)}>
              Annulla
            </Button>
            <Button type="submit" caricamento={inCorso} disabled={!password}>
              {testoConferma}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- enti del cloud non ancora su questo PC ----------

/** Crea un archivio locale vuoto collegato all'ente del cloud: all'apertura si scarica l'ultima versione. */
export async function preparaEnteDalCloud(r: EnteRemoto): Promise<VoceEnte> {
  const voce = await piattaforma.nuovoEnte(r.nome ?? 'Ente dal cloud');
  try {
    await cloud.collegaEnte(voce.id, r.id);
  } catch (e) {
    await piattaforma.rimuoviEnte(voce.id).catch(() => undefined);
    throw e;
  }
  return voce;
}

export function EntiDelCloud({
  stato,
  onScaricato,
}: {
  stato: StatoCloud;
  onScaricato: (voce: VoceEnte) => void;
}) {
  const [enti, setEnti] = React.useState<EnteRemoto[] | null>(null);
  const [errore, setErrore] = React.useState<string | null>(null);
  const [chiediPassword, setChiediPassword] = React.useState(false);
  const [inCorso, setInCorso] = React.useState<string | null>(null);
  const carica = React.useCallback(async () => {
    try {
      setEnti(await cloud.entiRemoti());
    } catch (e) {
      setErrore(messaggioCloud(e));
    }
  }, []);
  React.useEffect(() => {
    void carica();
  }, [carica, stato.passwordInMemoria]);

  if (errore) return <Errore testo={errore} />;
  if (!enti) return <p className="text-sm text-muted-foreground">Caricamento…</p>;
  const daScaricare = enti.filter((e) => !e.idLocale);
  if (!daScaricare.length)
    return (
      <p className="text-sm text-muted-foreground">Tutti gli enti del tuo account sono già su questo PC.</p>
    );
  const bloccati = daScaricare.some((e) => !e.nome);
  return (
    <div className="space-y-3">
      {bloccati && (
        <Avviso
          tono="info"
          titolo="I nomi degli enti sono cifrati"
          azione={
            <Button size="sm" variant="outline" onClick={() => setChiediPassword(true)}>
              Inserisci la password
            </Button>
          }
        >
          Per vederli e scaricarli serve la password del cloud.
        </Avviso>
      )}
      <ul className="divide-y rounded-lg border">
        {daScaricare.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{e.nome ?? 'Ente cifrato'}</p>
              <p className="truncate text-xs text-muted-foreground">{e.id}</p>
            </div>
            <Button
              size="sm"
              disabled={!e.nome}
              caricamento={inCorso === e.id}
              onClick={async () => {
                setInCorso(e.id);
                try {
                  onScaricato(await preparaEnteDalCloud(e));
                } catch (x) {
                  toast.error(messaggioCloud(x));
                } finally {
                  setInCorso(null);
                }
              }}
            >
              <CloudDownload /> Scarica su questo PC
            </Button>
          </li>
        ))}
      </ul>
      <DialogoPassword
        aperto={chiediPassword}
        onAperto={setChiediPassword}
        titolo="Password del cloud"
        descrizione="Serve per aprire le chiavi degli enti. Non lascia questo PC."
        onPassword={carica}
      />
    </div>
  );
}

/** Dall'elenco degli enti: accesso al cloud e scaricamento di un ente su questo PC. */
export function DialogoScaricaDalCloud({
  aperto,
  onAperto,
  onScaricato,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  onScaricato: (voce: VoceEnte) => void;
}) {
  const { stato, ricarica } = useStatoCloud();
  React.useEffect(() => {
    if (aperto) void ricarica();
  }, [aperto, ricarica]);
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent
        titolo="Scarica un ente dal cloud"
        descrizione="Per lavorare su questo PC con un ente già nel cloud."
        larghezza="max-w-2xl"
      >
        {!stato ? null : stato.collegato ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Account: {stato.email}</p>
            <EntiDelCloud
              stato={stato}
              onScaricato={(v) => {
                onAperto(false);
                onScaricato(v);
              }}
            />
          </div>
        ) : (
          <AccessoCloud stato={stato} onFatto={() => void ricarica()} />
        )}
      </DialogContent>
    </Dialog>
  );
}
