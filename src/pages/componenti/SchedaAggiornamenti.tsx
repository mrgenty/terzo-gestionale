// SPDX-License-Identifier: EUPL-1.2
/** Impostazioni › Aggiornamenti: controllo, installazione con punto di ripristino, ritorno indietro. */
import * as React from 'react';
import { toast } from 'sonner';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CheckCircle2, Download, History, RefreshCw, RotateCcw, ShieldCheck, Undo2 } from 'lucide-react';
import {
  apriPaginaVersione,
  cercaAggiornamento,
  controlloAutomaticoAttivo,
  creaPuntoRipristino,
  elencoPuntiRipristino,
  impostaControlloAutomatico,
  installaAggiornamento,
  ripristinaPunto,
  verificaPunto,
  versioneInstallata,
  type EsitoControllo,
  type FaseInstallazione,
  type PuntoRipristino,
} from '@/app/aggiornamenti';
import { messaggioErrore, useApp } from '@/app/stato';
import { confrontaVersioni } from '@/domain/puntiRipristino';
import { Button } from '@/ui/button';
import { Interruttore } from '@/ui/form';
import { Avviso, Badge, Card, CardHeader, Progress } from '@/ui/misc';
import { Conferma } from '@/ui/overlay';

const MOTIVI = {
  aggiornamento: 'Prima di un aggiornamento',
  'prima-ripristino': 'Prima di un ripristino',
  manuale: 'Creato a mano',
} as const;

const formatDataOra = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });

const mb = (n: number) => `${(n / 1048576).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`;

function testoFase(f: FaseInstallazione | null): string {
  if (!f) return '';
  if (f.fase === 'download')
    return f.totale
      ? `Scaricamento: ${mb(f.scaricati)} di ${mb(f.totale)}`
      : `Scaricamento: ${mb(f.scaricati)}`;
  if (f.fase === 'punto') return 'Creazione e verifica del punto di ripristino…';
  return 'Installazione: il programma si riavvierà da solo.';
}

export function SchedaAggiornamenti() {
  const { voce, db, riapri } = useApp();
  const aperto = React.useMemo(() => ({ voce, db }), [voce, db]);
  const [versione, setVersione] = React.useState('');
  const [controllo, setControllo] = React.useState<EsitoControllo | null>(null);
  const [cercando, setCercando] = React.useState(false);
  const [fase, setFase] = React.useState<FaseInstallazione | null>(null);
  const [automatico, setAutomatico] = React.useState(controlloAutomaticoAttivo);
  const [punti, setPunti] = React.useState<PuntoRipristino[] | null>(null);
  const [verifiche, setVerifiche] = React.useState<Record<string, string[] | 'ok'>>({});
  const [occupato, setOccupato] = React.useState<string | null>(null);
  const [daRipristinare, setDaRipristinare] = React.useState<{
    punto: PuntoRipristino;
    tornaIndietro: boolean;
  } | null>(null);

  const caricaPunti = React.useCallback(
    () =>
      elencoPuntiRipristino()
        .then(setPunti)
        .catch((e) => toast.error(messaggioErrore(e))),
    [],
  );
  React.useEffect(() => {
    void versioneInstallata().then(setVersione);
    void caricaPunti();
  }, [caricaPunti]);

  const cerca = async () => {
    setCercando(true);
    try {
      setControllo(await cercaAggiornamento());
    } catch (e) {
      toast.error('Controllo non riuscito', {
        description: `Verifica la connessione a Internet. (${(e as Error)?.message ?? String(e)})`,
      });
    } finally {
      setCercando(false);
    }
  };

  const installa = async () => {
    if (controllo?.stato !== 'disponibile') return;
    try {
      await installaAggiornamento(controllo.update, aperto, setFase, riapri);
    } catch (e) {
      setFase(null);
      toast.error("L'aggiornamento non è stato installato", {
        description: `${messaggioErrore(e)} I tuoi dati non sono stati toccati.`,
        duration: 15000,
      });
      void caricaPunti();
    }
  };

  const creaOra = async () => {
    setOccupato('crea');
    try {
      const { punto, esclusi } = await creaPuntoRipristino(aperto, 'manuale', null);
      toast.success('Punto di ripristino creato e verificato', {
        description: `${punto.manifesto.enti.length} enti copiati.${esclusi.length ? ` Esclusi: ${esclusi.join('; ')}.` : ''}`,
      });
      await caricaPunti();
    } catch (e) {
      toast.error(messaggioErrore(e));
    } finally {
      setOccupato(null);
    }
  };

  const verifica = async (p: PuntoRipristino) => {
    setOccupato(p.nome);
    try {
      const esito = await verificaPunto(p);
      setVerifiche((v) => ({ ...v, [p.nome]: esito.valido ? 'ok' : esito.errori }));
    } finally {
      setOccupato(null);
    }
  };

  const ripristina = async () => {
    if (!daRipristinare) return;
    const { punto, tornaIndietro } = daRipristinare;
    try {
      const { ripristinati, mancanti } = await ripristinaPunto(punto, aperto, riapri);
      if (mancanti.length)
        toast.warning(`Non più presenti in elenco, non ripristinati: ${mancanti.join(', ')}`, {
          duration: 15000,
        });
      if (tornaIndietro) {
        // i file sono nello schema della versione precedente: non vanno riaperti con questa versione
        await apriPaginaVersione(punto.manifesto!.versioneApp).catch(() => undefined);
        await getCurrentWindow().destroy();
        return;
      }
      toast.success(`Ripristinati: ${ripristinati.join(', ') || 'nessun ente'}`);
      await riapri();
    } catch (e) {
      toast.error('Ripristino non eseguito', { description: messaggioErrore(e), duration: 15000 });
    }
  };

  const valoreProgresso =
    fase?.fase === 'download' && fase.totale
      ? Math.min(100, (fase.scaricati / fase.totale) * 100)
      : fase
        ? 100
        : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          titolo="Aggiornamenti del programma"
          descrizione={versione ? `Versione installata: ${versione}` : undefined}
          azioni={
            <Button variant="outline" onClick={() => void cerca()} caricamento={cercando} disabled={!!fase}>
              <RefreshCw /> Cerca aggiornamenti
            </Button>
          }
        />
        <div className="space-y-4 px-5 pb-5">
          <Avviso
            tono="info"
            icona={ShieldCheck}
            titolo="Prima di ogni aggiornamento, un punto di ripristino certo"
          >
            Il programma scarica l&apos;aggiornamento e ne verifica la firma digitale. Poi copia tutti gli
            enti di questo computer, rilegge le copie e ne controlla l&apos;integrità. Solo se tutto è a posto
            installa la nuova versione; altrimenti non tocca nulla.
          </Avviso>
          {controllo?.stato === 'non-configurato' && (
            <p className="text-sm text-muted-foreground">
              Questa copia del programma non è predisposta per gli aggiornamenti automatici (versione di
              sviluppo). Scarica le nuove versioni dalla pagina dei rilasci.
            </p>
          )}
          {controllo?.stato === 'aggiornato' && (
            <p className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="size-4 text-entrata" /> Hai già l&apos;ultima versione.
            </p>
          )}
          {controllo?.stato === 'disponibile' && (
            <div className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">È disponibile la versione {controllo.versione}</div>
                  {controllo.update.date && (
                    <div className="text-sm text-muted-foreground">
                      Pubblicata il {formatDataOra(controllo.update.date)}
                    </div>
                  )}
                </div>
                <Button onClick={() => void installa()} caricamento={!!fase} disabled={!!fase}>
                  <Download /> Aggiorna in sicurezza
                </Button>
              </div>
              {controllo.update.body && (
                <p className="whitespace-pre-line text-sm text-muted-foreground">{controllo.update.body}</p>
              )}
              {fase && (
                <div className="space-y-1.5">
                  <Progress valore={valoreProgresso} />
                  <p className="text-sm text-muted-foreground">{testoFase(fase)}</p>
                </div>
              )}
            </div>
          )}
          <Interruttore
            etichetta="Controlla gli aggiornamenti all'avvio"
            descrizione="Al massimo una volta al giorno. Il controllo contatta GitHub, dove sono pubblicate le versioni; nessun dato dell'ente viene inviato."
            checked={automatico}
            onChange={(v) => {
              impostaControlloAutomatico(v);
              setAutomatico(v);
            }}
          />
        </div>
      </Card>

      <Card>
        <CardHeader
          titolo="Punti di ripristino"
          descrizione="Copie verificate di tutti gli enti di questo computer. Si conservano gli ultimi tre."
          azioni={
            <Button variant="outline" onClick={() => void creaOra()} caricamento={occupato === 'crea'}>
              <History /> Crea adesso
            </Button>
          }
        />
        <div className="space-y-3 px-5 pb-5">
          {punti?.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nessun punto di ripristino: ne verrà creato uno automaticamente prima del prossimo
              aggiornamento.
            </p>
          )}
          {punti?.map((p) => {
            const m = p.manifesto;
            const esito = verifiche[p.nome];
            const precedente = m ? confrontaVersioni(m.versioneApp, versione) < 0 : false;
            return (
              <div key={p.nome} className="space-y-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {m ? formatDataOra(m.creato) : p.nome}{' '}
                      {m && <Badge tono="neutro">versione {m.versioneApp}</Badge>}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {m
                        ? `${MOTIVI[m.motivo]}${m.versioneNuova ? ` (verso la ${m.versioneNuova})` : ''} · ${m.enti
                            .map((e) => e.denominazione)
                            .join(', ')}`
                        : 'Punto incompleto: non utilizzabile.'}
                    </div>
                  </div>
                  {m && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void verifica(p)}
                        caricamento={occupato === p.nome}
                      >
                        <ShieldCheck /> Verifica
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDaRipristinare({ punto: p, tornaIndietro: false })}
                      >
                        <RotateCcw /> Ripristina
                      </Button>
                      {precedente && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDaRipristinare({ punto: p, tornaIndietro: true })}
                        >
                          <Undo2 /> Torna alla {m.versioneApp}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
                {esito === 'ok' && (
                  <p className="flex items-center gap-2 text-sm text-entrata">
                    <CheckCircle2 className="size-4" /> Tutte le copie sono integre.
                  </p>
                )}
                {Array.isArray(esito) && (
                  <Avviso tono="uscita" titolo="Punto di ripristino non integro">
                    {esito.join(' ')}
                  </Avviso>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Conferma
        aperto={!!daRipristinare}
        onAperto={(v) => !v && setDaRipristinare(null)}
        titolo={
          daRipristinare?.tornaIndietro ? 'Tornare alla versione precedente?' : 'Ripristinare questo punto?'
        }
        testoConferma={daRipristinare?.tornaIndietro ? 'Ripristina e chiudi' : 'Ripristina'}
        pericolosa
        onConferma={ripristina}
        descrizione={
          daRipristinare?.tornaIndietro ? (
            <>
              Tutti gli enti del punto tornano allo stato del{' '}
              {formatDataOra(daRipristinare.punto.manifesto!.creato)}. Lo stato attuale viene prima salvato in
              un nuovo punto di ripristino. Poi il programma si chiude e si apre la pagina da cui scaricare la
              versione {daRipristinare.punto.manifesto!.versioneApp}: installala prima di riaprire il
              programma.
            </>
          ) : (
            daRipristinare && (
              <>
                Tutti gli enti del punto tornano allo stato del{' '}
                {formatDataOra(daRipristinare.punto.manifesto!.creato)}; le modifiche successive si perdono.
                Lo stato attuale viene prima salvato in un nuovo punto di ripristino.
              </>
            )
          )
        }
      />
    </div>
  );
}
