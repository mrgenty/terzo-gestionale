// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Link2,
  MapPin,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  User,
} from 'lucide-react';
import {
  attivitaEvento,
  budgetEsercizio,
  consuntivoEvento,
  eliminaAttivita,
  eliminaEvento,
  elencoEventi,
  elencoRaccolte,
  elencoTurni,
  imputazioniDi,
  leggiEvento,
  rimuoviImputazione,
  salvaAttivita,
  salvaBudget,
  salvaEvento,
  salvaRaccolta,
} from '@/data/repo/gestione';
import { elencoCategorie } from '@/data/repo/ente';
import {
  avanzamentoEvento,
  risultatoEvento,
  STATI_EVENTO,
  type Evento,
  type StatoEvento,
} from '@/domain/eventi';
import { confrontaBudget } from '@/domain/budget';
import { trovaEsercizio } from '@/domain/esercizi';
import { formatData, oggiISO } from '@/domain/date';
import { formatEuro, parseEuro } from '@/domain/money';
import { Button } from '@/ui/button';
import {
  Avviso,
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
import { Campo, Checkbox, DataInput, ImportoInput, Input, Select, Textarea } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { cn } from '@/ui/cn';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';
import { CollegaMovimenti } from '@/app/componenti/Attribuzioni';
import { DocumentiCollegati } from '@/app/componenti/DocumentiCollegati';

const tonoStato = (s: StatoEvento) =>
  s === 'concluso' ? 'entrata' : s === 'annullato' ? 'neutro' : s === 'confermato' ? 'primario' : 'avviso';
const etichettaStato = (s: StatoEvento) => STATI_EVENTO.find((x) => x.valore === s)?.etichetta ?? s;

type RigaEvento = Evento & { entrate: number; uscite: number; percentuale: number; scadute: number };

export function Eventi() {
  const nav = useNavigate();
  const [nuovo, setNuovo] = React.useState(false);
  const oggi = oggiISO();
  const { dati, caricamento } = useDati(async (d) => {
    const eventi = await elencoEventi(d);
    return Promise.all(
      eventi.map(async (e) => {
        const r = risultatoEvento(await imputazioniDi(d, 'evento', e.id));
        const a = avanzamentoEvento(await attivitaEvento(d, e.id), oggi);
        return { ...e, entrate: r.entrate, uscite: r.uscite, percentuale: a.percentuale, scadute: a.scadute };
      }),
    );
  });
  const colonne: ColonnaTabella<RigaEvento>[] = [
    {
      id: 'data',
      titolo: 'Data',
      valore: (e) => e.dataInizio,
      tipo: 'data',
      larghezza: '8rem',
      cella: (e) => <span className="tabular">{formatData(e.dataInizio)}</span>,
    },
    {
      id: 'nome',
      titolo: 'Evento',
      riempi: true,
      valore: (e) => e.nome,
      cella: (e) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{e.nome}</div>
          {e.luogo && <div className="truncate text-sm text-muted-foreground">{e.luogo}</div>}
        </div>
      ),
    },
    {
      id: 'stato',
      titolo: 'Stato',
      valore: (e) => etichettaStato(e.stato),
      cella: (e) => <Badge tono={tonoStato(e.stato)}>{etichettaStato(e.stato)}</Badge>,
    },
    {
      id: 'avanzamento',
      titolo: 'Attività',
      valore: (e) => e.percentuale,
      cella: (e) => (
        <span className="text-sm">
          {e.percentuale}%
          {e.scadute > 0 && <span className="ml-1 text-uscita">· {e.scadute} in ritardo</span>}
        </span>
      ),
    },
    {
      id: 'risultato',
      titolo: 'Risultato',
      tipo: 'euro',
      allinea: 'destra',
      valore: (e) => e.entrate - e.uscite,
      cella: (e) => (
        <span className={cn('font-medium', e.entrate - e.uscite < 0 && 'text-uscita')}>
          {formatEuro(e.entrate - e.uscite)}
        </span>
      ),
    },
  ];
  return (
    <div>
      <PageHeader
        titolo="Eventi e manifestazioni"
        descrizione="Organizzazione, budget, movimenti e documenti di ogni iniziativa"
        icona={CalendarDays}
        azioni={
          <Button onClick={() => setNuovo(true)}>
            <CalendarPlus /> Nuovo evento
          </Button>
        }
      />
      <Tabella
        dati={dati}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport="Eventi"
        segnapostoCerca="Cerca evento o luogo…"
        onRiga={(e) => nav(`/eventi/${e.id}`)}
        filtri={[
          {
            id: 'attivi',
            etichetta: 'In corso',
            test: (e) => e.stato === 'in_preparazione' || e.stato === 'confermato' || e.stato === 'idea',
          },
          { id: 'conclusi', etichetta: 'Conclusi', test: (e) => e.stato === 'concluso' },
        ]}
        vuoto={
          <StatoVuoto
            icona={CalendarDays}
            titolo="Nessun evento"
            testo="Crea un evento per organizzare attività e volontari, e per vedere entrate, uscite e risultato senza registrare nulla due volte."
            azione={
              <Button onClick={() => setNuovo(true)}>
                <CalendarPlus /> Crea il primo evento
              </Button>
            }
          />
        }
      />
      <DialogoEvento
        aperto={nuovo}
        onAperto={setNuovo}
        evento={null}
        onSalvato={(id) => nav(`/eventi/${id}`)}
      />
    </div>
  );
}

function DialogoEvento({
  aperto,
  onAperto,
  evento,
  onSalvato,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  evento: Evento | null;
  onSalvato?: (id: number) => void;
}) {
  const { db } = useApp();
  const vuoto = {
    nome: '',
    descrizione: '',
    dataInizio: oggiISO(),
    dataFine: '',
    luogo: '',
    responsabile: '',
    stato: 'in_preparazione' as StatoEvento,
    note: '',
  };
  const [f, setF] = React.useState(vuoto);
  React.useEffect(() => {
    if (aperto)
      setF(evento ? { ...evento, dataFine: evento.dataFine ?? '', note: evento.note ?? '' } : vuoto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto, evento]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent titolo={evento ? 'Modifica evento' : 'Nuovo evento'} larghezza="max-w-xl">
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const id = await esegui(() =>
              salvaEvento(db, { ...f, id: evento?.id, dataFine: f.dataFine || null, note: f.note || null }),
            );
            if (id) {
              toast.success(evento ? 'Evento aggiornato' : 'Evento creato');
              onAperto(false);
              onSalvato?.(id);
            }
          }}
        >
          <Campo etichetta="Nome" className="sm:col-span-2" obbligatorio>
            <Input autoFocus value={f.nome} onChange={set('nome')} placeholder="Es. Festa d'estate" />
          </Campo>
          <Campo etichetta="Inizio">
            <DataInput value={f.dataInizio} onChange={set('dataInizio')} required />
          </Campo>
          <Campo etichetta="Fine (se dura più giorni)">
            <DataInput value={f.dataFine} onChange={set('dataFine')} />
          </Campo>
          <Campo etichetta="Luogo">
            <Input value={f.luogo} onChange={set('luogo')} />
          </Campo>
          <Campo etichetta="Responsabile">
            <Input value={f.responsabile} onChange={set('responsabile')} />
          </Campo>
          <Campo etichetta="Stato" className="sm:col-span-2">
            <Select
              valore={f.stato}
              onValore={(v) => setF({ ...f, stato: v as StatoEvento })}
              opzioni={STATI_EVENTO}
            />
          </Campo>
          <Campo etichetta="Descrizione" className="sm:col-span-2">
            <Textarea value={f.descrizione} onChange={set('descrizione')} className="min-h-20" />
          </Campo>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onAperto(false)}>
              Annulla
            </Button>
            <Button type="submit" disabled={!f.nome.trim()}>
              Salva
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SchedaEvento() {
  const { id } = useParams();
  const eventoId = Number(id);
  const nav = useNavigate();
  const { db, esercizi } = useApp();
  const oggi = oggiISO();
  const { dati } = useDati(
    async (d) => {
      const evento = await leggiEvento(d, eventoId);
      if (!evento) return null;
      const es = trovaEsercizio(esercizi, evento.dataInizio) ?? null;
      const [attivita, imputazioni, raccolte, turni, categorie, consuntivo, budget] = await Promise.all([
        attivitaEvento(d, eventoId),
        imputazioniDi(d, 'evento', eventoId),
        elencoRaccolte(d),
        elencoTurni(d),
        elencoCategorie(d),
        consuntivoEvento(d, eventoId),
        es ? budgetEsercizio(d, es.id, eventoId) : Promise.resolve([]),
      ]);
      return {
        evento,
        es,
        attivita,
        imputazioni,
        raccolta: raccolte.find((r) => r.eventoId === eventoId) ?? null,
        turni: turni.filter((t) => t.eventoId === eventoId),
        categorie,
        consuntivo,
        budget,
      };
    },
    [eventoId, esercizi.length],
  );
  const [modifica, setModifica] = React.useState(false);
  const [elimina, setElimina] = React.useState(false);
  const [collega, setCollega] = React.useState(false);
  const [nuovaAttivita, setNuovaAttivita] = React.useState({ titolo: '', responsabile: '', scadenza: '' });
  if (dati === undefined) return <SkeletonPagina />;
  if (dati === null)
    return (
      <StatoVuoto
        icona={CalendarDays}
        titolo="Evento non trovato"
        azione={
          <Button asChild variant="outline">
            <Link to="/eventi">Torna agli eventi</Link>
          </Button>
        }
      />
    );
  const { evento, attivita, imputazioni, raccolta, turni, categorie, consuntivo, budget, es } = dati;
  const r = risultatoEvento(imputazioni);
  const av = avanzamentoEvento(attivita, oggi);
  const confronto = confrontaBudget(categorie, budget, consuntivo);
  const esChiuso = es?.stato === 'chiuso';
  return (
    <div>
      <Button variant="ghost" className="-ml-3 mb-3" onClick={() => nav('/eventi')}>
        <ArrowLeft /> Tutti gli eventi
      </Button>
      <PageHeader
        titolo={evento.nome}
        descrizione={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-4" /> {formatData(evento.dataInizio)}
              {evento.dataFine && evento.dataFine !== evento.dataInizio
                ? ` – ${formatData(evento.dataFine)}`
                : ''}
            </span>
            {evento.luogo && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-4" /> {evento.luogo}
              </span>
            )}
            {evento.responsabile && (
              <span className="flex items-center gap-1.5">
                <User className="size-4" /> {evento.responsabile}
              </span>
            )}
            <Badge tono={tonoStato(evento.stato)}>{etichettaStato(evento.stato)}</Badge>
          </span>
        }
        azioni={
          <>
            <Button variant="ghost" className="text-uscita" onClick={() => setElimina(true)}>
              <Trash2 /> Elimina
            </Button>
            <Button variant="outline" onClick={() => setModifica(true)}>
              <Pencil /> Modifica
            </Button>
          </>
        }
      />
      {evento.descrizione && (
        <p className="-mt-3 mb-5 max-w-3xl text-muted-foreground">{evento.descrizione}</p>
      )}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Entrate attribuite</div>
          <div className="text-2xl font-semibold text-entrata tabular">{formatEuro(r.entrate)}</div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Uscite attribuite</div>
          <div className="text-2xl font-semibold tabular">{formatEuro(r.uscite)}</div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Risultato economico</div>
          <div className={cn('text-2xl font-semibold tabular', r.risultato < 0 && 'text-uscita')}>
            {formatEuro(r.risultato)}
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Attività completate</div>
          <div className="text-2xl font-semibold tabular">
            {av.fatte}/{av.totali}
          </div>
          {av.scadute > 0 && <div className="text-sm text-uscita">{av.scadute} in ritardo</div>}
        </Card>
      </div>
      <Card className="mb-6 flex flex-wrap items-center gap-3 p-4">
        <PiggyBank className="size-5 text-primary" />
        {raccolta ? (
          <>
            <span className="flex-1">
              Raccolta fondi collegata: <strong>{raccolta.nome}</strong> ({raccolta.tipo})
            </span>
            <Button variant="outline" size="sm" asChild>
              <Link to={`/raccolte/${raccolta.id}`}>Apri la raccolta</Link>
            </Button>
          </>
        ) : (
          <>
            <span className="flex-1 text-muted-foreground">
              Durante l'evento raccogliete fondi (offerte, cena, lotteria)? Collegate una raccolta fondi per
              il rendiconto specifico.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                const idR = await esegui(() =>
                  salvaRaccolta(db, {
                    nome: `Raccolta fondi ${evento.nome}`,
                    tipo: 'occasionale',
                    dataInizio: evento.dataInizio,
                    dataFine: evento.dataFine,
                    occasione: evento.descrizione,
                    finalita: '',
                    responsabili: evento.responsabile,
                    eventoId: evento.id,
                    relazione: {},
                    stato: 'aperta',
                  }),
                );
                if (idR) nav(`/raccolte/${idR}`);
              }}
            >
              <Plus /> Crea raccolta fondi
            </Button>
          </>
        )}
      </Card>
      <Tabs defaultValue="attivita">
        <TabsList>
          <TabsTrigger value="attivita">Attività ({attivita.length})</TabsTrigger>
          <TabsTrigger value="movimenti">Movimenti ({imputazioni.length})</TabsTrigger>
          <TabsTrigger value="budget">Budget</TabsTrigger>
          <TabsTrigger value="turni">Turni ({turni.length})</TabsTrigger>
          <TabsTrigger value="documenti">Documenti</TabsTrigger>
        </TabsList>
        <TabsContent value="attivita">
          <Card>
            <ul className="divide-y">
              {attivita.map((a) => {
                const scaduta = !a.fatta && a.scadenza && a.scadenza < oggi;
                return (
                  <li key={a.id} className="flex items-center gap-3 px-5 py-3">
                    <Checkbox
                      checked={a.fatta}
                      aria-label={`Fatta: ${a.titolo}`}
                      onCheckedChange={(v) =>
                        void esegui(() => salvaAttivita(db, { ...a, fatta: !!v }).then(() => true))
                      }
                    />
                    <span className={cn('min-w-0 flex-1', a.fatta && 'text-muted-foreground line-through')}>
                      {a.titolo}
                    </span>
                    {a.responsabile && (
                      <span className="text-sm text-muted-foreground">{a.responsabile}</span>
                    )}
                    {a.scadenza && (
                      <Badge tono={scaduta ? 'uscita' : 'neutro'}>{formatData(a.scadenza)}</Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Elimina ${a.titolo}`}
                      onClick={async () => {
                        const ist = await esegui(() => eliminaAttivita(db, a.id));
                        if (ist) notificaConAnnulla(db, 'Attività eliminata', ist);
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <form
              className="flex flex-wrap items-end gap-2 border-t p-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await esegui(() =>
                  salvaAttivita(db, {
                    eventoId,
                    titolo: nuovaAttivita.titolo,
                    responsabile: nuovaAttivita.responsabile,
                    scadenza: nuovaAttivita.scadenza || null,
                    fatta: false,
                  }).then(() => true),
                );
                if (ok) setNuovaAttivita({ titolo: '', responsabile: '', scadenza: '' });
              }}
            >
              <Input
                className="min-w-56 flex-1"
                placeholder="Nuova attività, es. Chiedere il permesso al Comune"
                aria-label="Nuova attività"
                value={nuovaAttivita.titolo}
                onChange={(e) => setNuovaAttivita({ ...nuovaAttivita, titolo: e.target.value })}
              />
              <Input
                className="w-40"
                placeholder="Responsabile"
                aria-label="Responsabile"
                value={nuovaAttivita.responsabile}
                onChange={(e) => setNuovaAttivita({ ...nuovaAttivita, responsabile: e.target.value })}
              />
              <DataInput
                className="w-40"
                aria-label="Scadenza"
                value={nuovaAttivita.scadenza}
                onChange={(e) => setNuovaAttivita({ ...nuovaAttivita, scadenza: e.target.value })}
              />
              <Button type="submit" disabled={!nuovaAttivita.titolo.trim()}>
                <Plus /> Aggiungi
              </Button>
            </form>
          </Card>
        </TabsContent>
        <TabsContent value="movimenti">
          <Card>
            <CardHeader
              titolo="Movimenti attribuiti all'evento"
              descrizione="Sono i movimenti della prima nota: qui vengono solo collegati, il rendiconto annuale non cambia."
              azioni={
                <Button size="sm" onClick={() => setCollega(true)}>
                  <Link2 /> Collega movimenti
                </Button>
              }
            />
            <ElencoImputazioni
              imputazioni={imputazioni}
              onRimuovi={(movimentoId) => rimuoviImputazione(db, movimentoId, 'evento', eventoId)}
            />
          </Card>
          <CollegaMovimenti
            aperto={collega}
            onAperto={setCollega}
            ambito="evento"
            riferimentoId={eventoId}
            titolo={`Collega movimenti a «${evento.nome}»`}
            filtro={(m) => !imputazioni.some((i) => i.movimentoId === m.id)}
          />
        </TabsContent>
        <TabsContent value="budget">
          {!es ? (
            <Avviso tono="info">La data dell'evento non cade in nessun esercizio registrato.</Avviso>
          ) : (
            <BudgetEvento
              eventoId={eventoId}
              esercizioId={es.id}
              chiuso={esChiuso}
              categorie={categorie}
              confronto={confronto}
            />
          )}
        </TabsContent>
        <TabsContent value="turni">
          <Card className="p-5">
            {turni.length === 0 ? (
              <p className="text-muted-foreground">Nessun turno per questo evento.</p>
            ) : (
              <ul className="divide-y">
                {turni.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <span className="w-24 tabular text-sm">{formatData(t.data)}</span>
                    <span className="w-28 tabular text-sm text-muted-foreground">
                      {t.oraInizio}–{t.oraFine}
                    </span>
                    <span className="flex-1">{t.titolo}</span>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="outline" size="sm" className="mt-3" asChild>
              <Link to={`/turni?evento=${eventoId}`}>Gestisci i turni</Link>
            </Button>
          </Card>
        </TabsContent>
        <TabsContent value="documenti">
          <Card className="p-5">
            <DocumentiCollegati ambito="evento" riferimentoId={eventoId} />
          </Card>
        </TabsContent>
      </Tabs>
      <DialogoEvento aperto={modifica} onAperto={setModifica} evento={evento} />
      <Conferma
        aperto={elimina}
        onAperto={setElimina}
        titolo={`Eliminare «${evento.nome}»?`}
        descrizione="Spariscono l'evento, le sue attività e il budget. I movimenti in prima nota NON vengono toccati: perdono solo l'attribuzione all'evento."
        testoConferma="Elimina evento"
        pericolosa
        onConferma={async () => {
          const ok = await esegui(() => eliminaEvento(db, eventoId).then(() => true), 'Evento eliminato');
          if (ok) nav('/eventi');
        }}
      />
    </div>
  );
}

export function ElencoImputazioni({
  imputazioni,
  onRimuovi,
  colonnaVoce,
}: {
  imputazioni: Awaited<ReturnType<typeof imputazioniDi>>;
  onRimuovi: (movimentoId: number) => Promise<unknown>;
  colonnaVoce?: (voce: string | null) => string;
}) {
  const { db } = useApp();
  if (!imputazioni.length)
    return <p className="px-5 pb-5 text-muted-foreground">Nessun movimento collegato.</p>;
  return (
    <div className="overflow-x-auto px-5 pb-5">
      <table className="w-full text-[0.9375rem]">
        <thead className="border-b text-sm text-muted-foreground">
          <tr>
            <th className="py-2 text-left font-medium">Data</th>
            <th className="py-2 text-left font-medium">Descrizione</th>
            {colonnaVoce && <th className="py-2 text-left font-medium">Voce</th>}
            <th className="py-2 text-right font-medium">Attribuito</th>
            <th className="w-10" />
          </tr>
        </thead>
        <tbody className="divide-y">
          {imputazioni.map((i) => (
            <tr key={i.id}>
              <td className="whitespace-nowrap py-2 tabular">{formatData(i.data)}</td>
              <td className="py-2">
                <div className="truncate">{i.descrizione}</div>
                <div className="text-xs text-muted-foreground">
                  {i.categoriaNome ?? 'Senza categoria'}
                  {i.importo !== i.importoMovimento && ` · movimento di ${formatEuro(i.importoMovimento)}`}
                  {i.daAccantonamento && ' · da accantonamento'}
                </div>
              </td>
              {colonnaVoce && <td className="py-2 text-sm">{colonnaVoce(i.voce)}</td>}
              <td
                className={cn(
                  'whitespace-nowrap py-2 text-right font-medium tabular',
                  i.tipo === 'entrata' && 'text-entrata',
                )}
              >
                {i.tipo === 'entrata' ? '+' : '−'}
                {formatEuro(i.importo)}
              </td>
              <td className="py-2 text-right">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Scollega ${i.descrizione}`}
                  onClick={async () => {
                    const ist = (await esegui(() => onRimuovi(i.movimentoId))) as
                      | Parameters<typeof notificaConAnnulla>[2]
                      | undefined;
                    if (ist) notificaConAnnulla(db, 'Movimento scollegato', ist);
                  }}
                >
                  <Trash2 />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BudgetEvento({
  eventoId,
  esercizioId,
  chiuso,
  categorie,
  confronto,
}: {
  eventoId: number;
  esercizioId: number;
  chiuso: boolean;
  categorie: Awaited<ReturnType<typeof elencoCategorie>>;
  confronto: ReturnType<typeof confrontaBudget>;
}) {
  const { db } = useApp();
  const [cat, setCat] = React.useState<string | undefined>();
  const [importo, setImporto] = React.useState<number | null>(null);
  return (
    <Card>
      <CardHeader
        titolo="Preventivo e consuntivo"
        descrizione="Il consuntivo viene dai movimenti attribuiti all'evento, per categoria."
      />
      <TabellaConfronto
        confronto={confronto}
        onImporto={
          chiuso
            ? undefined
            : (categoriaId, v) => salvaBudget(db, { esercizioId, eventoId, categoriaId, importo: v })
        }
      />
      {!chiuso && (
        <div className="flex flex-wrap items-end gap-2 border-t p-4">
          <Select
            className="min-w-64 flex-1"
            aria-label="Categoria da prevedere"
            valore={cat}
            onValore={setCat}
            segnaposto="Aggiungi una voce di preventivo…"
            opzioni={categorie
              .filter((c) => c.attiva && !confronto.righe.some((r) => r.categoriaId === c.id))
              .map((c) => ({
                valore: String(c.id),
                etichetta: `${c.tipo === 'entrata' ? 'Entrata' : 'Uscita'} · ${c.nome}`,
              }))}
          />
          <div className="w-40">
            <ImportoInput aria-label="Importo previsto" valore={importo} onValore={setImporto} />
          </div>
          <Button
            disabled={!cat || !importo}
            onClick={async () => {
              const ok = await esegui(() =>
                salvaBudget(db, { esercizioId, eventoId, categoriaId: Number(cat), importo: importo! }).then(
                  () => true,
                ),
              );
              if (ok) {
                setCat(undefined);
                setImporto(null);
              }
            }}
          >
            <Plus /> Aggiungi
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Tabella preventivo/consuntivo usata dal budget annuale e da quello degli eventi. */
export function TabellaConfronto({
  confronto,
  onImporto,
}: {
  confronto: ReturnType<typeof confrontaBudget>;
  onImporto?: (categoriaId: number, importo: number) => Promise<unknown>;
}) {
  if (!confronto.righe.length)
    return <p className="px-5 pb-5 text-muted-foreground">Nessuna voce di preventivo né di consuntivo.</p>;
  const sezione = (tipo: 'entrata' | 'uscita') => confronto.righe.filter((r) => r.tipo === tipo);
  return (
    <div className="overflow-x-auto px-5 pb-5">
      <table className="w-full text-[0.9375rem]">
        <thead className="border-b text-sm text-muted-foreground">
          <tr>
            <th className="py-2 text-left font-medium">Categoria</th>
            <th className="w-44 py-2 text-right font-medium">Preventivo</th>
            <th className="py-2 text-right font-medium">Consuntivo</th>
            <th className="py-2 text-right font-medium">Scostamento</th>
            <th className="py-2 text-right font-medium">%</th>
          </tr>
        </thead>
        {(['entrata', 'uscita'] as const).map((tipo) => (
          <tbody key={tipo} className="divide-y">
            <tr className="bg-muted/50">
              <td colSpan={5} className="px-2 py-1.5 text-sm font-semibold">
                {tipo === 'entrata' ? 'Entrate' : 'Uscite'}
              </td>
            </tr>
            {sezione(tipo).map((r) => (
              <tr key={r.categoriaId}>
                <td className="py-1.5">{r.nome}</td>
                <td className="py-1.5 pl-3">
                  {onImporto ? (
                    <ImportoInput
                      aria-label={`Preventivo ${r.nome}`}
                      valore={r.preventivo}
                      onValore={() => undefined}
                      className="h-8"
                      onBlur={(e) => {
                        const v = parseEuro(e.currentTarget.value) ?? 0;
                        if (v !== r.preventivo)
                          void esegui(() => onImporto(r.categoriaId, v).then(() => true));
                      }}
                    />
                  ) : (
                    <div className="text-right tabular">{formatEuro(r.preventivo)}</div>
                  )}
                </td>
                <td className="py-1.5 text-right tabular">{formatEuro(r.consuntivo)}</td>
                <td className={cn('py-1.5 text-right tabular', r.critica && 'font-medium text-uscita')}>
                  {formatEuro(r.scostamento)}
                </td>
                <td className="py-1.5 text-right tabular text-muted-foreground">
                  {r.realizzazione != null ? `${r.realizzazione.toLocaleString('it-IT')}%` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot className="border-t-2 font-semibold">
          <tr>
            <td className="py-2">Risultato</td>
            <td className="py-2 text-right tabular">{formatEuro(confronto.risultato.preventivo)}</td>
            <td className="py-2 text-right tabular">{formatEuro(confronto.risultato.consuntivo)}</td>
            <td className="py-2 text-right tabular">
              {formatEuro(confronto.risultato.consuntivo - confronto.risultato.preventivo)}
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
