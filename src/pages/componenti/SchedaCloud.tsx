// SPDX-License-Identifier: EUPL-1.2
/** Impostazioni › Cloud: account, attivazione dell'ente, sincronizzazione, versioni, dispositivi. */
import * as React from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  FileDown,
  History,
  KeyRound,
  LogOut,
  MonitorSmartphone,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Unlink,
} from 'lucide-react';
import {
  avviaDopoAttivazione,
  cloud,
  dispositivi,
  iscriviSincronizzazione,
  scaricaVerificata,
  scollegaEnte,
  sincronizzazioneAttiva,
  smettiDiTracciare,
  tracciaModificheLocali,
  versioniEnte,
  type Dispositivo,
  type InfoVersione,
  type StatoCloud,
  type StatoSincronizzazione,
} from '@/app/cloud';
import {
  AccessoCloud,
  DialogoPassword,
  EntiDelCloud,
  messaggioCloud,
  useStatoCloud,
} from '@/app/componenti/Cloud';
import { eseguiBackup } from '@/app/backup';
import { useApp } from '@/app/stato';
import { piattaforma } from '@/platform';
import { pdfCodiceRecupero } from '@/lib/pdf/documenti';
import { salvaPdf } from '@/lib/salva';
import { Button } from '@/ui/button';
import { Campo, Checkbox, Input } from '@/ui/form';
import { Avviso, Badge, Card, CardHeader, Progress } from '@/ui/misc';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';

const dataOra = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const mb = (n: number) => `${(n / 1048576).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`;

function useSincronizzazione(): StatoSincronizzazione | null {
  const [, forza] = React.useReducer((x: number) => x + 1, 0);
  React.useEffect(() => {
    let smetti = sincronizzazioneAttiva()?.iscrivi(forza);
    const off = iscriviSincronizzazione(() => {
      smetti?.();
      smetti = sincronizzazioneAttiva()?.iscrivi(forza);
      forza();
    });
    return () => {
      off();
      smetti?.();
    };
  }, []);
  return sincronizzazioneAttiva()?.istantanea ?? null;
}

export function SchedaCloud() {
  const { stato, ricarica } = useStatoCloud();
  if (!stato) return null;
  if (!stato.collegato)
    return (
      <div className="grid gap-6">
        <Card>
          <CardHeader
            titolo="Cloud di Terzo Gestionale"
            descrizione="Facoltativo: una copia cifrata degli enti, per lavorare da più PC (uno alla volta) e avere punti di ripristino fuori da questo computer."
          />
          <div className="px-5 pb-5">
            <AccessoCloud stato={stato} onFatto={() => void ricarica()} />
          </div>
        </Card>
      </div>
    );
  return (
    <div className="grid gap-6">
      <EnteCorrente stato={stato} ricarica={ricarica} />
      <AltriEnti stato={stato} />
      <Dispositivi />
      <Account stato={stato} ricarica={ricarica} />
    </div>
  );
}

// ---------- ente aperto ----------

function EnteCorrente({ stato, ricarica }: { stato: StatoCloud; ricarica: () => Promise<void> }) {
  const { voce, db, ente } = useApp();
  const collegato = stato.enti[voce.id];
  const sinc = useSincronizzazione();
  const [chiediPassword, setChiediPassword] = React.useState(false);
  const [codice, setCodice] = React.useState<{ ente: string; codice: string } | null>(null);
  const [scollega, setScollega] = React.useState(false);
  const [elimina, setElimina] = React.useState(false);

  // fuori dai due rami: dopo l'attivazione l'ente risulta già collegato, ma il codice va ancora mostrato
  const dialogoCodice = codice && (
    <DialogoCodiceRecupero
      codice={codice}
      email={stato.email}
      server={stato.server}
      onChiudi={async () => {
        setCodice(null);
        try {
          await avviaDopoAttivazione(voce, db);
          toast.success('Cloud attivo: caricamento della prima versione in corso');
        } catch (e) {
          toast.error(messaggioCloud(e));
        }
        await ricarica();
      }}
    />
  );

  const attiva = async () => {
    const r = await cloud.attivaEnte(voce.id, ente.denominazione);
    setCodice({ ente: r.ente, codice: r.codiceRecupero });
    await ricarica();
  };

  if (!collegato)
    return (
      <Card>
        <CardHeader
          titolo={`${ente.denominazione}: cloud non attivo`}
          descrizione="Attivandolo, l’ente viene cifrato su questo PC e caricato nel cloud. Le copie si aggiornano da sole mentre lavori."
        />
        <div className="space-y-4 px-5 pb-5">
          <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
            <li>Il server conserva solo dati cifrati: nemmeno il nome dell’ente è leggibile.</li>
            <li>Si lavora su un dispositivo alla volta; gli altri possono vedere l’ultima versione.</li>
            <li>Nel cloud restano le ultime 10 versioni, utilizzabili come punti di ripristino.</li>
            <li>Riceverai un codice di recupero da stampare: serve se dimentichi la password.</li>
          </ul>
          <Button
            onClick={() =>
              stato.passwordInMemoria
                ? attiva().catch((e) => toast.error(messaggioCloud(e)))
                : setChiediPassword(true)
            }
          >
            <Cloud /> Attiva il cloud per questo ente
          </Button>
        </div>
        <DialogoPassword
          aperto={chiediPassword}
          onAperto={setChiediPassword}
          titolo="Attiva il cloud"
          descrizione="La password protegge la chiave dell’ente. Non lascia questo PC."
          testoConferma="Attiva"
          onPassword={attiva}
        />
        {dialogoCodice}
      </Card>
    );

  const fase = sinc?.fase;
  return (
    <Card>
      <CardHeader
        titolo={ente.denominazione}
        descrizione="Le modifiche vengono caricate ogni 10 minuti e alla chiusura dell’ente."
        azioni={
          <Button
            variant="outline"
            disabled={!sinc || fase === 'persa' || fase === 'caricamento'}
            caricamento={fase === 'caricamento'}
            onClick={() =>
              sincronizzazioneAttiva()
                ?.caricaOra()
                .then(() => toast.success('Versione caricata nel cloud'))
                .catch((e) => toast.error(messaggioCloud(e)))
            }
          >
            <CloudUpload /> Carica adesso
          </Button>
        }
      />
      <div className="space-y-4 px-5 pb-5">
        {!sinc ? (
          <Avviso tono="avviso" icona={CloudOff} titolo="Non sincronizzato in questa sessione">
            L’ente è stato aperto senza presa in carico (in uso altrove, rete assente o accesso scaduto). Le
            modifiche restano su questo PC: chiudi e riapri l’ente per riprovare.
          </Avviso>
        ) : fase === 'persa' || sinc.errore ? (
          <Avviso tono={fase === 'persa' ? 'uscita' : 'avviso'} icona={CloudOff}>
            {sinc.errore}
          </Avviso>
        ) : (
          <Avviso tono="entrata" icona={CheckCircle2} titolo="Preso in carico da questo PC">
            {sinc.modificato ? 'Ci sono modifiche da caricare.' : 'Tutto caricato.'}
          </Avviso>
        )}
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Versione nel cloud</dt>
            <dd className="font-medium">{sinc?.versione ?? collegato.versione}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Ultimo caricamento</dt>
            <dd className="font-medium">{dataOra(sinc?.ultimoCaricamento)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Identificativo</dt>
            <dd className="truncate font-mono text-xs">{collegato.ente}</dd>
          </div>
        </dl>
        <Versioni
          ente={collegato.ente}
          aggiornamento={sinc?.versione ?? collegato.versione}
          // senza presa una riapertura potrebbe riportare la versione del cloud sopra quella ripristinata
          ripristinabile={!!sinc && fase !== 'persa'}
        />
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button variant="outline" size="sm" onClick={() => setScollega(true)}>
            <Unlink /> Scollega da questo PC
          </Button>
          <Button variant="ghost" size="sm" className="text-uscita" onClick={() => setElimina(true)}>
            <Trash2 /> Elimina dal cloud
          </Button>
        </div>
      </div>
      {dialogoCodice}
      <Conferma
        aperto={scollega}
        onAperto={setScollega}
        titolo="Scollegare questo PC dal cloud per questo ente?"
        descrizione="La copia su questo PC resta e diventa solo locale. Il cloud e gli altri PC non vengono toccati."
        testoConferma="Scollega"
        onConferma={async () => {
          await scollegaEnte(voce);
          await ricarica();
        }}
      />
      <DialogoPassword
        aperto={elimina}
        onAperto={setElimina}
        titolo="Eliminare l’ente dal cloud?"
        descrizione="Tutte le versioni nel cloud vengono eliminate. La copia su questo PC resta. Gli altri PC collegati non potranno più sincronizzare."
        testoConferma="Elimina dal cloud"
        onPassword={async (password) => {
          const s = sincronizzazioneAttiva();
          if (s?.voce.id === voce.id) await s.chiudi();
          try {
            await cloud.eliminaEnte(voce.id, password);
          } catch (x) {
            // l'ente resta collegato: le modifiche da ora vanno segnate per la prossima sincronizzazione
            if (s?.voce.id === voce.id) tracciaModificheLocali(voce.id);
            throw x;
          }
          toast.success('Ente eliminato dal cloud');
          await ricarica();
        }}
      />
    </Card>
  );
}

function Versioni({
  ente,
  aggiornamento,
  ripristinabile,
}: {
  ente: string;
  aggiornamento: number;
  ripristinabile: boolean;
}) {
  const { voce, db, ente: datiEnte, riapri } = useApp();
  const [versioni, setVersioni] = React.useState<InfoVersione[] | null>(null);
  const [corrente, setCorrente] = React.useState(0);
  const [daRipristinare, setDaRipristinare] = React.useState<InfoVersione | null>(null);
  const [etichette, setEtichette] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    versioniEnte(ente)
      .then((r) => {
        setVersioni([...r.versioni].sort((a, b) => b.versione - a.versione));
        setCorrente(r.corrente);
      })
      .catch(() => setVersioni([]));
    dispositivi()
      .then((d) =>
        setEtichette(Object.fromEntries(d.map((x) => [x.id, x.questo ? 'questo PC' : x.etichetta]))),
      )
      .catch(() => undefined);
  }, [ente, aggiornamento]);
  if (!versioni?.length) return null;
  const usato = versioni.reduce((s, v) => s + v.dimensione, 0);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <History className="size-4" /> Versioni nel cloud
        </p>
        <span className="text-muted-foreground">{mb(usato)} di 500 MB</span>
      </div>
      <Progress valore={Math.min(100, (usato / (500 * 1048576)) * 100)} />
      <ul className="divide-y rounded-lg border text-sm">
        {versioni.map((v) => (
          <li key={v.versione} className="flex items-center gap-3 px-4 py-2">
            <span className="w-10 font-medium">n. {v.versione}</span>
            <span className="flex-1 text-muted-foreground">
              {dataOra(v.creata)} · {etichette[v.dispositivo] ?? 'altro dispositivo'} · {mb(v.dimensione)}
            </span>
            {v.versione === corrente ? (
              <Badge>Attuale</Badge>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                disabled={!ripristinabile}
                title={
                  ripristinabile
                    ? undefined
                    : 'Per ripristinare, l’ente deve essere preso in carico da questo PC'
                }
                onClick={() => setDaRipristinare(v)}
              >
                <RotateCcw /> Ripristina
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Conferma
        aperto={!!daRipristinare}
        onAperto={(v) => !v && setDaRipristinare(null)}
        titolo={`Tornare alla versione n. ${daRipristinare?.versione}?`}
        descrizione="La versione viene scaricata e verificata; prima di sostituire i dati di questo PC si crea un backup. Poi diventa una nuova versione nel cloud: quelle successive restano disponibili."
        testoConferma="Ripristina"
        onConferma={async () => {
          try {
            if (sincronizzazioneAttiva()?.voce.id !== voce.id)
              throw new Error(
                'Per ripristinare una versione l’ente deve essere preso in carico da questo PC.',
              );
            const byte = await scaricaVerificata(voce.id, daRipristinare!.versione);
            await eseguiBackup(db, voce, datiEnte.denominazione, 'prima-ripristino');
            await db.close();
            await piattaforma.sostituisciDb(voce, byte);
            await riapri();
            const caricata = await sincronizzazioneAttiva()
              ?.caricaOra()
              .then(() => true)
              .catch(() => false);
            toast.success(`Ripristinata la versione n. ${daRipristinare!.versione}`, {
              description: caricata
                ? 'Caricata nel cloud come nuova versione.'
                : 'Sarà caricata nel cloud come nuova versione.',
            });
          } catch (e) {
            toast.error(messaggioCloud(e));
          }
        }}
      />
    </div>
  );
}

// ---------- codice di recupero ----------

function DialogoCodiceRecupero({
  codice,
  email,
  server,
  onChiudi,
}: {
  codice: { ente: string; codice: string };
  email: string;
  server: string;
  onChiudi: () => void;
}) {
  const { ente } = useApp();
  const [salvato, setSalvato] = React.useState(false);
  const [confermato, setConfermato] = React.useState(false);
  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent
        titolo="Codice di recupero"
        descrizione="Viene mostrato una sola volta. Senza password e senza questo codice, le copie nel cloud non si possono più aprire."
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="space-y-4">
          <p className="rounded-lg border bg-muted/40 p-4 text-center font-mono text-lg font-semibold leading-relaxed tracking-wide">
            {codice.codice.split('-').join(' ')}
          </p>
          <p className="text-sm text-muted-foreground">
            Identificativo dell’ente: <span className="font-mono">{codice.ente}</span>
          </p>
          <Button
            variant="outline"
            onClick={async () => {
              const p = await salvaPdf(
                `Codice di recupero cloud – ${ente.denominazione}`,
                pdfCodiceRecupero(ente, { email, enteCloud: codice.ente, codice: codice.codice, server }),
              );
              if (p) setSalvato(true);
            }}
          >
            <FileDown /> Salva il PDF da stampare
          </Button>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={confermato} onCheckedChange={(v) => setConfermato(v === true)} />
            <span>Ho stampato o conservato il codice in un luogo sicuro, lontano da questo PC.</span>
          </label>
        </div>
        <DialogFooter>
          <Button disabled={!confermato} onClick={onChiudi}>
            <ShieldCheck /> {salvato ? 'Fatto' : 'Continua'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- altri enti, dispositivi, account ----------

function AltriEnti({ stato }: { stato: StatoCloud }) {
  const { chiudiEnte } = useApp();
  return (
    <Card>
      <CardHeader
        titolo="Altri enti del tuo account"
        descrizione="Enti nel cloud che non sono ancora su questo PC."
      />
      <div className="px-5 pb-5">
        <EntiDelCloud
          stato={stato}
          onScaricato={(v) =>
            toast.success(`«${v.denominazione}» è nell’elenco degli enti`, {
              description: 'Aprendolo verrà scaricata l’ultima versione dal cloud.',
              action: { label: 'Vai all’elenco', onClick: () => void chiudiEnte() },
            })
          }
        />
      </div>
    </Card>
  );
}

function Dispositivi() {
  const [elenco, setElenco] = React.useState<Dispositivo[] | null>(null);
  const [daRimuovere, setDaRimuovere] = React.useState<Dispositivo | null>(null);
  const carica = React.useCallback(() => {
    dispositivi()
      .then(setElenco)
      .catch(() => setElenco([]));
  }, []);
  React.useEffect(carica, [carica]);
  if (!elenco?.length) return null;
  return (
    <Card>
      <CardHeader titolo="Dispositivi" descrizione="I PC che hanno accesso al tuo account (massimo 10)." />
      <ul className="mx-5 mb-5 divide-y rounded-lg border text-sm">
        {elenco.map((d) => (
          <li key={d.id} className="flex items-center gap-3 px-4 py-2">
            <MonitorSmartphone className="size-4 text-muted-foreground" />
            <span className="flex-1">
              <span className="font-medium">{d.etichetta}</span>
              {d.questo && <Badge className="ml-2">Questo PC</Badge>}
              <span className="block text-muted-foreground">Ultimo uso: {dataOra(d.ultimoUso)}</span>
            </span>
            {!d.questo && (
              <Button size="sm" variant="ghost" onClick={() => setDaRimuovere(d)}>
                <Trash2 /> Rimuovi
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Conferma
        aperto={!!daRimuovere}
        onAperto={(v) => !v && setDaRimuovere(null)}
        titolo={`Rimuovere «${daRimuovere?.etichetta}»?`}
        descrizione="Il dispositivo esce dall’account: per usare di nuovo il cloud dovrà accedere con la password."
        testoConferma="Rimuovi"
        pericolosa
        onConferma={async () => {
          await cloud.richiesta('DELETE', `/v1/dispositivi/${encodeURIComponent(daRimuovere!.id)}`);
          carica();
        }}
      />
    </Card>
  );
}

function Account({ stato, ricarica }: { stato: StatoCloud; ricarica: () => Promise<void> }) {
  const { voce } = useApp();
  const [cambia, setCambia] = React.useState(false);
  const [esci, setEsci] = React.useState(false);
  const [elimina, setElimina] = React.useState(false);
  return (
    <Card>
      <CardHeader
        titolo="Account del cloud"
        descrizione={`${stato.email} · ${stato.server.replace(/^https:\/\//, '')}`}
        azioni={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setCambia(true)}>
              <KeyRound /> Cambia password
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEsci(true)}>
              <LogOut /> Esci
            </Button>
            <Button variant="ghost" size="sm" className="text-uscita" onClick={() => setElimina(true)}>
              <Trash2 /> Elimina account
            </Button>
          </div>
        }
      />
      <CambiaPassword aperto={cambia} onAperto={setCambia} />
      <Conferma
        aperto={esci}
        onAperto={setEsci}
        titolo="Uscire dal cloud su questo PC?"
        descrizione="Gli enti restano su questo PC ma non si sincronizzano finché non accedi di nuovo con lo stesso account."
        testoConferma="Esci"
        onConferma={async () => {
          await sincronizzazioneAttiva()?.chiudi();
          await cloud.esci();
          // l'ente resta aperto: le modifiche da ora vanno segnate per la prossima sincronizzazione
          if (stato.enti[voce.id]) tracciaModificheLocali(voce.id);
          await ricarica();
        }}
      />
      <DialogoPassword
        aperto={elimina}
        onAperto={setElimina}
        titolo="Eliminare l’account del cloud?"
        descrizione="Vengono eliminati dal cloud l’account, tutti i suoi enti con ogni versione e i dispositivi collegati. Le copie degli enti sui PC restano e diventano solo locali. L’operazione non si può annullare."
        testoConferma="Elimina account"
        onPassword={async (password) => {
          await sincronizzazioneAttiva()?.chiudi();
          try {
            await cloud.eliminaAccount(password);
          } catch (x) {
            // l'account resta: le modifiche da ora vanno segnate per la prossima sincronizzazione
            if (stato.enti[voce.id]) tracciaModificheLocali(voce.id);
            throw x;
          }
          smettiDiTracciare();
          toast.success('Account del cloud eliminato');
          await ricarica();
        }}
      />
    </Card>
  );
}

function CambiaPassword({ aperto, onAperto }: { aperto: boolean; onAperto: (v: boolean) => void }) {
  const [vecchia, setVecchia] = React.useState('');
  const [nuova, setNuova] = React.useState('');
  const [conferma, setConferma] = React.useState('');
  const [errore, setErrore] = React.useState<string | null>(null);
  const [inCorso, setInCorso] = React.useState(false);
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent
        titolo="Cambia la password del cloud"
        descrizione="Le chiavi di tutti gli enti vengono protette con la nuova password. Gli altri PC dovranno accedere di nuovo."
      >
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (nuova.length < 10) return setErrore('La nuova password deve avere almeno 10 caratteri.');
            if (nuova !== conferma) return setErrore('Le due password non coincidono.');
            setErrore(null);
            setInCorso(true);
            try {
              await cloud.cambiaPassword(vecchia, nuova);
              toast.success('Password del cloud cambiata');
              onAperto(false);
            } catch (x) {
              setErrore(messaggioCloud(x));
            } finally {
              setInCorso(false);
            }
          }}
        >
          <Campo etichetta="Password attuale">
            <Input
              type="password"
              autoComplete="current-password"
              value={vecchia}
              onChange={(e) => setVecchia(e.target.value)}
            />
          </Campo>
          <Campo etichetta="Nuova password" aiuto="Almeno 10 caratteri.">
            <Input
              type="password"
              autoComplete="new-password"
              value={nuova}
              onChange={(e) => setNuova(e.target.value)}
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
          {errore && (
            <p className="text-sm text-uscita" role="alert">
              {errore}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onAperto(false)}>
              Annulla
            </Button>
            <Button type="submit" caricamento={inCorso} disabled={!vecchia || !nuova}>
              Cambia password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
