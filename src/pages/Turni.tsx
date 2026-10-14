// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  MapPin,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import {
  eliminaTurno,
  elencoEventi,
  elencoTurni,
  impostaPartecipazione,
  partecipazioni,
  salvaTurno,
} from '@/data/repo/gestione';
import { elencoVolontari } from '@/data/repo/registri';
import {
  copertura,
  durataMinuti,
  ETICHETTE_PARTECIPAZIONE,
  formatOre,
  minutiSvolti,
  orePerVolontario,
  type StatoPartecipazione,
  type Turno,
} from '@/domain/turni';
import { volontarioAttivo } from '@/domain/volontari';
import { aggiungiMesi, formatData, formatDataEstesa, giorniNelMese, oggiISO } from '@/domain/date';
import { Button } from '@/ui/button';
import {
  Badge,
  Card,
  CardHeader,
  PageHeader,
  SkeletonPagina,
  StatoVuoto,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/ui/misc';
import { Campo, DataInput, Input, Select, Textarea } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';
import { esportaTabella } from '@/lib/excel';
import { salvaXlsx } from '@/lib/salva';

const NOMI_MESI = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

const tonoStato = (s: StatoPartecipazione) =>
  s === 'presente' ? 'entrata' : s === 'assente' ? 'uscita' : s === 'assegnato' ? 'primario' : 'neutro';

export function Turni() {
  const { esercizio } = useApp();
  const [params, setParams] = useSearchParams();
  const eventoFiltro = params.get('evento') ? Number(params.get('evento')) : null;
  const oggi = oggiISO();
  const [meseInizio, setMeseInizio] = React.useState(oggi.slice(0, 7) + '-01');
  const fineMese = `${meseInizio.slice(0, 8)}${String(giorniNelMese(Number(meseInizio.slice(0, 4)), Number(meseInizio.slice(5, 7)))).padStart(2, '0')}`;
  const [modifica, setModifica] = React.useState<Turno | 'nuovo' | null>(null);
  const [aperto, setAperto] = React.useState<number | null>(null);
  const { dati } = useDati(async (d) => {
    const [turni, eventi, volontari] = await Promise.all([
      elencoTurni(d),
      elencoEventi(d),
      elencoVolontari(d),
    ]);
    const parte = await partecipazioni(d);
    return { turni, eventi, volontari, parte };
  }, []);
  if (!dati) return <SkeletonPagina />;
  const { turni, eventi, volontari, parte } = dati;
  const eventoNome = (id: number | null) => eventi.find((e) => e.id === id)?.nome;
  const visibili = turni.filter((t) =>
    eventoFiltro ? t.eventoId === eventoFiltro : t.data >= meseInizio && t.data <= fineMese,
  );
  const perGiorno = new Map<string, Turno[]>();
  for (const t of visibili) perGiorno.set(t.data, [...(perGiorno.get(t.data) ?? []), t]);
  const turnoAperto = turni.find((t) => t.id === aperto) ?? null;

  return (
    <div>
      <PageHeader
        titolo="Turni dei volontari"
        descrizione="Calendario, disponibilità, assegnazioni e ore svolte"
        icona={CalendarClock}
        azioni={
          <Button onClick={() => setModifica('nuovo')}>
            <Plus /> Nuovo turno
          </Button>
        }
      />
      <Tabs defaultValue="calendario">
        <TabsList>
          <TabsTrigger value="calendario">Calendario</TabsTrigger>
          <TabsTrigger value="ore">Ore per volontario</TabsTrigger>
        </TabsList>
        <TabsContent value="calendario">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {eventoFiltro ? (
              <>
                <Badge tono="primario">Evento: {eventoNome(eventoFiltro) ?? '—'}</Badge>
                <Button variant="ghost" size="sm" onClick={() => setParams({})}>
                  Mostra tutti i turni
                </Button>
                <Button variant="ghost" size="sm" asChild>
                  <Link to={`/eventi/${eventoFiltro}`}>Torna all'evento</Link>
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Mese precedente"
                  onClick={() => setMeseInizio(aggiungiMesi(meseInizio, -1))}
                >
                  <ChevronLeft />
                </Button>
                <div className="min-w-40 text-center font-medium capitalize">
                  {NOMI_MESI[Number(meseInizio.slice(5, 7)) - 1]} {meseInizio.slice(0, 4)}
                </div>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Mese successivo"
                  onClick={() => setMeseInizio(aggiungiMesi(meseInizio, 1))}
                >
                  <ChevronRight />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setMeseInizio(oggi.slice(0, 7) + '-01')}>
                  Oggi
                </Button>
              </>
            )}
          </div>
          {visibili.length === 0 ? (
            <Card>
              <StatoVuoto
                icona={CalendarClock}
                titolo={eventoFiltro ? 'Nessun turno per questo evento' : 'Nessun turno in questo mese'}
                testo="Crea un turno, poi segna chi è disponibile, chi è assegnato e, a turno svolto, chi era presente."
                azione={
                  <Button onClick={() => setModifica('nuovo')}>
                    <Plus /> Nuovo turno
                  </Button>
                }
              />
            </Card>
          ) : (
            <div className="space-y-5">
              {[...perGiorno.entries()].map(([giorno, lista]) => (
                <section key={giorno}>
                  <h2
                    className={cn(
                      'mb-2 text-sm font-semibold text-muted-foreground',
                      giorno === oggi && 'text-primary',
                    )}
                  >
                    {formatDataEstesa(giorno)}
                    {giorno === oggi ? ' · oggi' : ''}
                  </h2>
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {lista.map((t) => {
                      const p = parte.filter((x) => x.turnoId === t.id);
                      const c = copertura(t, p);
                      return (
                        <button
                          key={t.id}
                          onClick={() => setAperto(t.id)}
                          className="rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/40"
                          data-testid="turno"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-medium">{t.titolo}</div>
                            <Badge tono={c.completo ? 'entrata' : t.data < oggi ? 'neutro' : 'avviso'}>
                              {c.occupati}/{t.postiRichiesti}
                            </Badge>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Clock className="size-3.5" /> {t.oraInizio}–{t.oraFine}
                            </span>
                            {t.luogo && (
                              <span className="flex items-center gap-1">
                                <MapPin className="size-3.5" /> {t.luogo}
                              </span>
                            )}
                          </div>
                          {t.eventoId && (
                            <div className="mt-1 text-sm text-primary">{eventoNome(t.eventoId)}</div>
                          )}
                          {!c.completo && t.data >= oggi && (
                            <div className="mt-1 text-sm text-avviso">Mancano {c.mancanti} volontari</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="ore">
          <OreVolontari
            turni={turni}
            parte={parte}
            volontari={volontari}
            dalPredefinito={esercizio.dataInizio}
            alPredefinito={esercizio.dataFine}
          />
        </TabsContent>
      </Tabs>
      <DialogoTurno
        turno={modifica === 'nuovo' ? null : modifica}
        aperto={modifica !== null}
        onAperto={(v) => !v && setModifica(null)}
        eventi={eventi
          .filter((e) => e.stato !== 'annullato')
          .map((e) => ({ valore: String(e.id), etichetta: e.nome }))}
        eventoPredefinito={eventoFiltro}
        onSalvato={(id) => setAperto(id)}
      />
      <PannelloTurno
        turno={turnoAperto}
        onChiudi={() => setAperto(null)}
        onModifica={(t) => {
          setAperto(null);
          setModifica(t);
        }}
        volontari={volontari}
        parte={parte.filter((p) => p.turnoId === aperto)}
        eventoNome={eventoNome}
      />
    </div>
  );
}

function DialogoTurno({
  turno,
  aperto,
  onAperto,
  eventi,
  eventoPredefinito,
  onSalvato,
}: {
  turno: Turno | null;
  aperto: boolean;
  onAperto: (v: boolean) => void;
  eventi: { valore: string; etichetta: string }[];
  eventoPredefinito: number | null;
  onSalvato: (id: number) => void;
}) {
  const { db } = useApp();
  const vuoto = {
    titolo: '',
    data: oggiISO(),
    oraInizio: '09:00',
    oraFine: '12:00',
    luogo: '',
    attivita: '',
    eventoId: '',
    postiRichiesti: '2',
    note: '',
  };
  const [f, setF] = React.useState(vuoto);
  React.useEffect(() => {
    if (!aperto) return;
    setF(
      turno
        ? {
            titolo: turno.titolo,
            data: turno.data,
            oraInizio: turno.oraInizio,
            oraFine: turno.oraFine,
            luogo: turno.luogo,
            attivita: turno.attivita,
            eventoId: turno.eventoId ? String(turno.eventoId) : '',
            postiRichiesti: String(turno.postiRichiesti),
            note: turno.note ?? '',
          }
        : { ...vuoto, eventoId: eventoPredefinito ? String(eventoPredefinito) : '' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto, turno]);
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent titolo={turno ? 'Modifica turno' : 'Nuovo turno'}>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const id = await esegui(() =>
              salvaTurno(db, {
                id: turno?.id,
                titolo: f.titolo,
                data: f.data,
                oraInizio: f.oraInizio,
                oraFine: f.oraFine,
                luogo: f.luogo,
                attivita: f.attivita,
                eventoId: f.eventoId ? Number(f.eventoId) : null,
                postiRichiesti: Number(f.postiRichiesti) || 0,
                note: f.note || null,
              }),
            );
            if (id) {
              toast.success('Turno salvato');
              onAperto(false);
              onSalvato(id);
            }
          }}
        >
          <Campo etichetta="Titolo" className="sm:col-span-2">
            <Input
              autoFocus
              value={f.titolo}
              placeholder="Es. Allestimento stand"
              onChange={(e) => setF({ ...f, titolo: e.target.value })}
            />
          </Campo>
          <Campo etichetta="Data">
            <DataInput value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
          </Campo>
          <Campo etichetta="Volontari richiesti">
            <Input
              type="number"
              min={1}
              value={f.postiRichiesti}
              onChange={(e) => setF({ ...f, postiRichiesti: e.target.value })}
            />
          </Campo>
          <Campo etichetta="Dalle ore">
            <Input
              type="time"
              value={f.oraInizio}
              onChange={(e) => setF({ ...f, oraInizio: e.target.value })}
            />
          </Campo>
          <Campo etichetta="Alle ore">
            <Input type="time" value={f.oraFine} onChange={(e) => setF({ ...f, oraFine: e.target.value })} />
          </Campo>
          <Campo etichetta="Luogo">
            <Input value={f.luogo} onChange={(e) => setF({ ...f, luogo: e.target.value })} />
          </Campo>
          <Campo etichetta="Attività">
            <Input value={f.attivita} onChange={(e) => setF({ ...f, attivita: e.target.value })} />
          </Campo>
          <Campo etichetta="Evento" className="sm:col-span-2">
            <Select
              valore={f.eventoId || 'nessuno'}
              onValore={(v) => setF({ ...f, eventoId: v === 'nessuno' ? '' : v })}
              opzioni={[{ valore: 'nessuno', etichetta: 'Nessun evento' }, ...eventi]}
            />
          </Campo>
          <Campo etichetta="Note" className="sm:col-span-2">
            <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Campo>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onAperto(false)}>
              Annulla
            </Button>
            <Button type="submit">Salva</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PannelloTurno({
  turno: t,
  onChiudi,
  onModifica,
  volontari,
  parte,
  eventoNome,
}: {
  turno: Turno | null;
  onChiudi: () => void;
  onModifica: (t: Turno) => void;
  volontari: Awaited<ReturnType<typeof elencoVolontari>>;
  parte: Awaited<ReturnType<typeof partecipazioni>>;
  eventoNome: (id: number | null) => string | undefined;
}) {
  const { db } = useApp();
  const [aggiungi, setAggiungi] = React.useState('');
  const [elimina, setElimina] = React.useState(false);
  if (!t) return null;
  const attivi = volontari.filter((v) => volontarioAttivo(v, t.data));
  const nonInTurno = attivi.filter((v) => !parte.some((p) => p.volontarioId === v.id));
  const nome = (id: number) => volontari.find((v) => v.id === id)?.nominativo ?? `#${id}`;
  const c = copertura(t, parte);
  const imposta = (volontarioId: number, stato: StatoPartecipazione | null, minuti?: number | null) =>
    esegui(() => impostaPartecipazione(db, { turnoId: t.id, volontarioId, stato, minuti }).then(() => true));
  const statiPossibili: StatoPartecipazione[] =
    t.data > oggiISO() ? ['disponibile', 'assegnato'] : ['disponibile', 'assegnato', 'presente', 'assente'];
  return (
    <Dialog open onOpenChange={(v) => !v && onChiudi()}>
      <DialogContent
        titolo={t.titolo}
        larghezza="max-w-2xl"
        descrizione={`${formatDataEstesa(t.data)}, ${t.oraInizio}–${t.oraFine} (${formatOre(durataMinuti(t))})${t.luogo ? ` · ${t.luogo}` : ''}${t.eventoId ? ` · ${eventoNome(t.eventoId) ?? ''}` : ''}`}
      >
        {t.attivita && <p className="text-sm">{t.attivita}</p>}
        {t.note && <p className="text-sm text-muted-foreground">{t.note}</p>}
        <div className="flex items-center gap-2 text-sm">
          <Users className="size-4" /> {c.occupati} di {t.postiRichiesti} posti coperti
          {!c.completo && <Badge tono="avviso">mancano {c.mancanti}</Badge>}
        </div>
        <ul className="divide-y rounded-lg border">
          {parte.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">Nessun volontario ancora.</li>
          )}
          {parte.map((p) => (
            <li key={p.volontarioId} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="min-w-0 flex-1 truncate font-medium">{nome(p.volontarioId)}</span>
              <Select
                aria-label={`Stato di ${nome(p.volontarioId)}`}
                className="w-36"
                valore={p.stato}
                onValore={(v) => void imposta(p.volontarioId, v as StatoPartecipazione, p.minuti)}
                opzioni={[...new Set([...statiPossibili, p.stato])].map((s) => ({
                  valore: s,
                  etichetta: ETICHETTE_PARTECIPAZIONE[s],
                }))}
              />
              {p.stato === 'presente' && (
                <Input
                  aria-label={`Ore svolte da ${nome(p.volontarioId)}`}
                  className="w-24"
                  type="number"
                  step="0.25"
                  min={0}
                  defaultValue={String(minutiSvolti(t, p) / 60)}
                  title="Ore effettivamente svolte"
                  onBlur={(e) => {
                    const ore = Number(e.target.value.replace(',', '.'));
                    const minuti = Math.round(ore * 60);
                    if (Number.isFinite(ore) && minuti !== minutiSvolti(t, p))
                      void imposta(p.volontarioId, 'presente', minuti === durataMinuti(t) ? null : minuti);
                  }}
                />
              )}
              <Badge tono={tonoStato(p.stato)} className="hidden sm:inline-flex">
                {ETICHETTE_PARTECIPAZIONE[p.stato]}
              </Badge>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Togli ${nome(p.volontarioId)}`}
                onClick={() => void imposta(p.volontarioId, null)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          <Select
            aria-label="Volontario da aggiungere"
            className="min-w-56 flex-1"
            valore={aggiungi || undefined}
            segnaposto={nonInTurno.length ? 'Aggiungi un volontario…' : 'Nessun altro volontario attivo'}
            onValore={setAggiungi}
            opzioni={nonInTurno.map((v) => ({ valore: String(v.id), etichetta: v.nominativo }))}
          />
          <Button
            variant="outline"
            disabled={!aggiungi}
            onClick={async () => {
              if (await imposta(Number(aggiungi), 'disponibile')) setAggiungi('');
            }}
          >
            Disponibile
          </Button>
          <Button
            disabled={!aggiungi}
            onClick={async () => {
              if (await imposta(Number(aggiungi), 'assegnato')) setAggiungi('');
            }}
          >
            Assegna
          </Button>
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" className="text-uscita" onClick={() => setElimina(true)}>
            <Trash2 /> Elimina turno
          </Button>
          <Button variant="outline" onClick={() => onModifica(t)}>
            Modifica turno
          </Button>
        </DialogFooter>
        <Conferma
          aperto={elimina}
          onAperto={setElimina}
          titolo="Eliminare il turno?"
          descrizione="Vengono cancellate anche disponibilità e presenze registrate. Potrai annullare subito dopo."
          testoConferma="Elimina"
          pericolosa
          onConferma={async () => {
            const ist = await esegui(() => eliminaTurno(db, t.id));
            if (ist) {
              onChiudi();
              notificaConAnnulla(db, 'Turno eliminato', ist);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function OreVolontari({
  turni,
  parte,
  volontari,
  dalPredefinito,
  alPredefinito,
}: {
  turni: Turno[];
  parte: Awaited<ReturnType<typeof partecipazioni>>;
  volontari: Awaited<ReturnType<typeof elencoVolontari>>;
  dalPredefinito: string;
  alPredefinito: string;
}) {
  const [dal, setDal] = React.useState(dalPredefinito);
  const [al, setAl] = React.useState(alPredefinito);
  const ore = orePerVolontario(turni, parte, dal, al);
  const righe = volontari
    .map((v) => ({ v, r: ore.get(v.id) ?? { minuti: 0, presenze: 0, assenze: 0 } }))
    .filter((x) => x.r.presenze || x.r.assenze || x.r.minuti)
    .sort((a, b) => b.r.minuti - a.r.minuti);
  const totale = righe.reduce((t, x) => t + x.r.minuti, 0);
  return (
    <Card>
      <CardHeader
        titolo="Ore svolte per volontario"
        descrizione="Contano solo le presenze confermate. Utile per la relazione di missione e per il registro dei volontari."
        azioni={
          <Button
            size="sm"
            variant="outline"
            disabled={!righe.length}
            onClick={async () => {
              const bytes = await esportaTabella(
                'Ore volontari',
                [
                  {
                    titolo: 'Volontario',
                    valore: (x: (typeof righe)[number]) => x.v.nominativo,
                    larghezza: 32,
                  },
                  {
                    titolo: 'Presenze',
                    valore: (x: (typeof righe)[number]) => x.r.presenze,
                    tipo: 'numero' as const,
                  },
                  {
                    titolo: 'Assenze',
                    valore: (x: (typeof righe)[number]) => x.r.assenze,
                    tipo: 'numero' as const,
                  },
                  {
                    titolo: 'Ore',
                    valore: (x: (typeof righe)[number]) => Math.round((x.r.minuti / 60) * 100) / 100,
                    tipo: 'numero' as const,
                  },
                ],
                righe,
              );
              await salvaXlsx(
                `Ore volontari ${formatData(dal).replace(/\//g, '-')} - ${formatData(al).replace(/\//g, '-')}`,
                bytes,
              );
            }}
          >
            <FileSpreadsheet /> Esporta Excel
          </Button>
        }
      />
      <div className="flex flex-wrap gap-4 px-5 pb-4">
        <Campo etichetta="Dal">
          <DataInput value={dal} onChange={(e) => setDal(e.target.value)} />
        </Campo>
        <Campo etichetta="Al">
          <DataInput value={al} onChange={(e) => setAl(e.target.value)} />
        </Campo>
      </div>
      {righe.length === 0 ? (
        <p className="px-5 pb-5 text-muted-foreground">Nessuna presenza registrata nel periodo.</p>
      ) : (
        <table className="w-full text-[0.9375rem]" data-testid="ore-volontari">
          <thead className="border-y bg-muted/40 text-sm text-muted-foreground">
            <tr>
              <th className="px-5 py-2 text-left font-medium">Volontario</th>
              <th className="px-3 py-2 text-right font-medium">Presenze</th>
              <th className="px-3 py-2 text-right font-medium">Assenze</th>
              <th className="px-5 py-2 text-right font-medium">Ore</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {righe.map(({ v, r }) => (
              <tr key={v.id}>
                <td className="px-5 py-2">{v.nominativo}</td>
                <td className="px-3 py-2 text-right tabular">{r.presenze}</td>
                <td className="px-3 py-2 text-right tabular">{r.assenze}</td>
                <td className="px-5 py-2 text-right tabular">{formatOre(r.minuti)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 font-semibold">
            <tr>
              <td className="px-5 py-2" colSpan={3}>
                Totale
              </td>
              <td className="px-5 py-2 text-right tabular">{formatOre(totale)}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </Card>
  );
}
