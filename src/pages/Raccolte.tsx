// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  FileDown,
  FileSpreadsheet,
  Gift,
  Info,
  Link2,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  beniRaccolta,
  eliminaBeneRaccolta,
  eliminaRaccolta,
  elencoEventi,
  elencoRaccolte,
  leggiRaccolta,
  occasionaliNonAttribuiti,
  rendicontoDiRaccolta,
  rimuoviImputazione,
  salvaBeneRaccolta,
  salvaRaccolta,
} from '@/data/repo/gestione';
import {
  controlliRaccolte,
  type RaccoltaFondi,
  type RelazioneRaccolta,
  type TipoRaccolta,
} from '@/domain/raccolte';
import {
  ETICHETTE_RACCOLTA,
  SOTTOTITOLO_RENDICONTO_RACCOLTA,
  VOCI_ONERI_RACCOLTA,
  VOCI_PROVENTI_RACCOLTA,
} from '@/domain/config/raccolteFondi';
import { trovaEsercizio } from '@/domain/esercizi';
import { formatData, oggiISO } from '@/domain/date';
import { formatEuro, formatImporto } from '@/domain/money';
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
  Termine,
} from '@/ui/misc';
import { Campo, DataInput, ImportoInput, Input, Select, Textarea } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { cn } from '@/ui/cn';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';
import { CollegaMovimenti } from '@/app/componenti/Attribuzioni';
import { DocumentiCollegati } from '@/app/componenti/DocumentiCollegati';
import { ElencoImputazioni } from './Eventi';
import { salvaPdf, salvaXlsx } from '@/lib/salva';
import { pdfRendicontoRaccolta } from '@/lib/pdf/moduli';
import { esportaTabella } from '@/lib/excel';

const etichettaVoce = (v: string | null) =>
  [...VOCI_PROVENTI_RACCOLTA, ...VOCI_ONERI_RACCOLTA].find((x) => x.codice === v)?.etichetta ?? 'da indicare';

type Riga = RaccoltaFondi & { totaleA: number; totaleB: number; risultato: number };

export function Raccolte() {
  const nav = useNavigate();
  const { esercizio } = useApp();
  const [nuova, setNuova] = React.useState(false);
  const { dati, caricamento } = useDati(
    async (d) => {
      const raccolte = await elencoRaccolte(d);
      const righe = await Promise.all(
        raccolte.map(async (r) => {
          const { rendiconto, imputazioni } = await rendicontoDiRaccolta(d, r.id);
          return { ...r, ...rendiconto, rendiconto, movimenti: imputazioni.length };
        }),
      );
      const delEsercizio = righe.filter(
        (r) => r.dataInizio >= esercizio.dataInizio && r.dataInizio <= esercizio.dataFine,
      );
      const controlli = controlliRaccolte({
        raccolte: delEsercizio,
        occasionaliNonAttribuiti: await occasionaliNonAttribuiti(d, esercizio.id),
      });
      return { righe, controlli };
    },
    [esercizio.id],
  );
  const colonne: ColonnaTabella<Riga>[] = [
    {
      id: 'data',
      titolo: 'Inizio',
      valore: (r) => r.dataInizio,
      tipo: 'data',
      larghezza: '8rem',
      cella: (r) => <span className="tabular">{formatData(r.dataInizio)}</span>,
    },
    {
      id: 'nome',
      titolo: 'Raccolta',
      riempi: true,
      valore: (r) => r.nome,
      cella: (r) => <div className="truncate font-medium">{r.nome}</div>,
    },
    {
      id: 'tipo',
      titolo: 'Tipo',
      valore: (r) => r.tipo,
      cella: (r) => (
        <Badge tono={r.tipo === 'occasionale' ? 'primario' : 'info'}>
          {r.tipo === 'occasionale' ? 'Occasionale' : 'Abituale'}
        </Badge>
      ),
    },
    {
      id: 'a',
      titolo: 'Proventi',
      tipo: 'euro',
      allinea: 'destra',
      valore: (r) => r.totaleA,
      cella: (r) => formatEuro(r.totaleA),
    },
    {
      id: 'b',
      titolo: 'Oneri',
      tipo: 'euro',
      allinea: 'destra',
      valore: (r) => r.totaleB,
      cella: (r) => formatEuro(r.totaleB),
    },
    {
      id: 'r',
      titolo: 'Risultato',
      tipo: 'euro',
      allinea: 'destra',
      valore: (r) => r.risultato,
      cella: (r) => (
        <span className={cn('font-medium', r.risultato < 0 && 'text-uscita')}>{formatEuro(r.risultato)}</span>
      ),
    },
  ];
  return (
    <div>
      <PageHeader
        titolo={<Termine id="raccoltaFondi">Raccolte fondi</Termine>}
        descrizione="Rendiconto specifico di ogni raccolta occasionale (art. 87 c. 6 CTS; DM 9/6/2022)"
        icona={PiggyBank}
        azioni={
          <Button onClick={() => setNuova(true)}>
            <Plus /> Nuova raccolta
          </Button>
        }
      />
      {dati && dati.controlli.length > 0 && (
        <Avviso
          tono="avviso"
          icona={Info}
          className="mb-4"
          titolo={`Da sistemare per l'esercizio ${esercizio.nome}`}
        >
          <ul className="list-disc space-y-0.5 pl-5">
            {dati.controlli.map((c, i) => (
              <li key={i}>{c.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      )}
      <Tabella
        dati={dati?.righe}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport="Raccolte fondi"
        segnapostoCerca="Cerca raccolta…"
        onRiga={(r) => nav(`/raccolte/${r.id}`)}
        filtri={[
          { id: 'occ', etichetta: 'Occasionali', test: (r) => r.tipo === 'occasionale' },
          { id: 'abi', etichetta: 'Abituali', test: (r) => r.tipo === 'abituale' },
        ]}
        vuoto={
          <StatoVuoto
            icona={PiggyBank}
            titolo="Nessuna raccolta fondi"
            testo="Registra le raccolte fondi (feste, cene, campagne): il programma prepara il rendiconto specifico usando i movimenti già in prima nota."
            azione={
              <Button onClick={() => setNuova(true)}>
                <Plus /> Crea la prima raccolta
              </Button>
            }
          />
        }
      />
      <DialogoRaccolta
        aperto={nuova}
        onAperto={setNuova}
        raccolta={null}
        onSalvata={(id) => nav(`/raccolte/${id}`)}
      />
    </div>
  );
}

function DialogoRaccolta({
  aperto,
  onAperto,
  raccolta,
  onSalvata,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  raccolta: RaccoltaFondi | null;
  onSalvata?: (id: number) => void;
}) {
  const { db } = useApp();
  const { dati: eventi } = useDati((d) => elencoEventi(d));
  const vuota = {
    nome: '',
    tipo: 'occasionale' as TipoRaccolta,
    dataInizio: oggiISO(),
    dataFine: '',
    occasione: '',
    finalita: '',
    responsabili: '',
    eventoId: '',
  };
  const [f, setF] = React.useState(vuota);
  React.useEffect(() => {
    if (aperto)
      setF(
        raccolta
          ? {
              ...raccolta,
              dataFine: raccolta.dataFine ?? '',
              eventoId: raccolta.eventoId ? String(raccolta.eventoId) : '',
            }
          : vuota,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto, raccolta]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent
        titolo={raccolta ? 'Modifica raccolta fondi' : 'Nuova raccolta fondi'}
        larghezza="max-w-xl"
      >
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const id = await esegui(() =>
              salvaRaccolta(db, {
                id: raccolta?.id,
                nome: f.nome,
                tipo: f.tipo,
                dataInizio: f.dataInizio,
                dataFine: f.dataFine || null,
                occasione: f.occasione,
                finalita: f.finalita,
                responsabili: f.responsabili,
                eventoId: f.eventoId ? Number(f.eventoId) : null,
                relazione: raccolta?.relazione ?? {},
                stato: raccolta?.stato ?? 'aperta',
              }),
            );
            if (id) {
              toast.success(raccolta ? 'Raccolta aggiornata' : 'Raccolta creata');
              onAperto(false);
              onSalvata?.(id);
            }
          }}
        >
          <Campo etichetta="Nome" className="sm:col-span-2" obbligatorio>
            <Input
              autoFocus
              value={f.nome}
              onChange={set('nome')}
              placeholder="Es. Cena di beneficenza di primavera"
            />
          </Campo>
          <Campo
            etichetta="Tipo"
            className="sm:col-span-2"
            aiuto={
              f.tipo === 'occasionale'
                ? 'In concomitanza di celebrazioni, ricorrenze o campagne di sensibilizzazione: serve un rendiconto specifico con relazione.'
                : 'Raccolte continuative (es. donazioni periodiche): vanno nella voce C.1 del rendiconto, senza rendiconto per singola iniziativa.'
            }
          >
            <Select
              valore={f.tipo}
              onValore={(v) => setF({ ...f, tipo: v as TipoRaccolta })}
              opzioni={[
                { valore: 'occasionale', etichetta: 'Occasionale (celebrazione, ricorrenza, campagna)' },
                { valore: 'abituale', etichetta: 'Abituale (continuativa)' },
              ]}
            />
          </Campo>
          <Campo etichetta="Dal">
            <DataInput value={f.dataInizio} onChange={set('dataInizio')} required />
          </Campo>
          <Campo etichetta="Al">
            <DataInput value={f.dataFine} onChange={set('dataFine')} />
          </Campo>
          <Campo etichetta="Celebrazione, ricorrenza o campagna" className="sm:col-span-2">
            <Input
              value={f.occasione}
              onChange={set('occasione')}
              placeholder="Es. Festa patronale, Giornata mondiale…"
            />
          </Campo>
          <Campo etichetta="Finalità" className="sm:col-span-2">
            <Textarea
              value={f.finalita}
              onChange={set('finalita')}
              className="min-h-16"
              placeholder="A cosa servono i fondi raccolti"
            />
          </Campo>
          <Campo etichetta="Responsabili">
            <Input value={f.responsabili} onChange={set('responsabili')} />
          </Campo>
          <Campo etichetta="Evento collegato">
            <Select
              valore={f.eventoId || 'nessuno'}
              onValore={(v) => setF({ ...f, eventoId: v === 'nessuno' ? '' : v })}
              opzioni={[
                { valore: 'nessuno', etichetta: 'Nessuno (iniziativa autonoma)' },
                ...(eventi ?? []).map((e) => ({ valore: String(e.id), etichetta: e.nome })),
              ]}
            />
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

export function SchedaRaccolta() {
  const { id } = useParams();
  const raccoltaId = Number(id);
  const nav = useNavigate();
  const { db, ente, esercizi } = useApp();
  const { dati } = useDati(
    async (d) => {
      const raccolta = await leggiRaccolta(d, raccoltaId);
      if (!raccolta) return null;
      const { rendiconto, imputazioni, beni } = await rendicontoDiRaccolta(d, raccoltaId);
      const evento = raccolta.eventoId
        ? ((await elencoEventi(d)).find((e) => e.id === raccolta.eventoId) ?? null)
        : null;
      return { raccolta, rendiconto, imputazioni, beni, evento };
    },
    [raccoltaId],
  );
  const [modifica, setModifica] = React.useState(false);
  const [elimina, setElimina] = React.useState(false);
  const [collega, setCollega] = React.useState(false);
  if (dati === undefined) return <SkeletonPagina />;
  if (dati === null)
    return (
      <StatoVuoto
        icona={PiggyBank}
        titolo="Raccolta non trovata"
        azione={
          <Button asChild variant="outline">
            <Link to="/raccolte">Torna alle raccolte</Link>
          </Button>
        }
      />
    );
  const { raccolta: r, rendiconto: rend, imputazioni, beni, evento } = dati;
  const es = trovaEsercizio(esercizi, r.dataInizio);
  const chiuso = es?.stato === 'chiuso';
  const controlli = controlliRaccolte({
    raccolte: [{ ...r, rendiconto: rend, movimenti: imputazioni.length }],
    occasionaliNonAttribuiti: [],
  });

  const esportaXlsx = async () => {
    const righe: (string | number)[][] = [
      [ETICHETTE_RACCOLTA.sezioneA, ''],
      ...VOCI_PROVENTI_RACCOLTA.map((v) => [v.etichetta, rend.proventi[v.codice] ?? 0]),
      [ETICHETTE_RACCOLTA.totaleA, rend.totaleA],
      [ETICHETTE_RACCOLTA.sezioneB, ''],
      ...VOCI_ONERI_RACCOLTA.map((v) => [v.etichetta, rend.oneri[v.codice] ?? 0]),
      [ETICHETTE_RACCOLTA.totaleB, rend.totaleB],
      [ETICHETTE_RACCOLTA.risultato, rend.risultato],
    ];
    const bytes = await esportaTabella(
      'Rendiconto raccolta',
      [
        {
          titolo: `${SOTTOTITOLO_RENDICONTO_RACCOLTA} – ${r.nome}`,
          valore: (x: (string | number)[]) => x[0],
          larghezza: 60,
        },
        {
          titolo: 'Importo (€)',
          valore: (x: (string | number)[]) => (x[1] === '' ? null : x[1]),
          tipo: 'euro' as const,
        },
      ],
      righe,
    );
    await salvaXlsx(`Rendiconto raccolta - ${r.nome}`, bytes);
  };

  return (
    <div>
      <Button variant="ghost" className="-ml-3 mb-3" onClick={() => nav('/raccolte')}>
        <ArrowLeft /> Tutte le raccolte
      </Button>
      <PageHeader
        titolo={r.nome}
        descrizione={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tono={r.tipo === 'occasionale' ? 'primario' : 'info'}>
              {r.tipo === 'occasionale' ? 'Occasionale' : 'Abituale'}
            </Badge>
            dal {formatData(r.dataInizio)}
            {r.dataFine ? ` al ${formatData(r.dataFine)}` : ''}
            {evento && (
              <>
                · evento{' '}
                <Link className="text-primary hover:underline" to={`/eventi/${evento.id}`}>
                  {evento.nome}
                </Link>
              </>
            )}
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
            {r.tipo === 'occasionale' && (
              <>
                <Button variant="outline" onClick={() => void esportaXlsx()}>
                  <FileSpreadsheet /> Excel
                </Button>
                <Button
                  onClick={() =>
                    void salvaPdf(
                      `Rendiconto raccolta fondi - ${r.nome}`,
                      pdfRendicontoRaccolta(ente, r, rend, { nomeEvento: evento?.nome ?? null }),
                    )
                  }
                >
                  <FileDown /> Rendiconto PDF
                </Button>
              </>
            )}
          </>
        }
      />
      {r.tipo === 'abituale' && (
        <Avviso tono="info" icona={Info} className="mb-4">
          Per le raccolte abituali non è previsto un rendiconto per singola iniziativa: confluiscono nella
          voce C.1 del rendiconto annuale. Qui puoi comunque seguirne entrate, uscite e documenti.
        </Avviso>
      )}
      {controlli.length > 0 && (
        <Avviso tono="avviso" icona={Info} className="mb-4" titolo="Da completare">
          <ul className="list-disc pl-5">
            {controlli.map((c, i) => (
              <li key={i}>{c.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      )}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Proventi (a)</div>
          <div className="text-2xl font-semibold text-entrata tabular">{formatEuro(rend.totaleA)}</div>
          <div className="text-sm text-muted-foreground">
            di cui in danaro {formatEuro(rend.danaro)}
            {rend.beniValore ? `, in beni ${formatEuro(rend.beniValore)}` : ''}
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Oneri (b)</div>
          <div className="text-2xl font-semibold tabular">{formatEuro(rend.totaleB)}</div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Risultato (a-b)</div>
          <div className={cn('text-2xl font-semibold tabular', rend.risultato < 0 && 'text-uscita')}>
            {formatEuro(rend.risultato)}
          </div>
        </Card>
      </div>
      <Tabs defaultValue={r.tipo === 'occasionale' ? 'rendiconto' : 'movimenti'}>
        <TabsList>
          {r.tipo === 'occasionale' && <TabsTrigger value="rendiconto">Rendiconto</TabsTrigger>}
          <TabsTrigger value="movimenti">Movimenti ({imputazioni.length})</TabsTrigger>
          <TabsTrigger value="beni">Beni in natura ({beni.length})</TabsTrigger>
          {r.tipo === 'occasionale' && <TabsTrigger value="relazione">Relazione illustrativa</TabsTrigger>}
          <TabsTrigger value="documenti">Documenti</TabsTrigger>
        </TabsList>
        {r.tipo === 'occasionale' && (
          <TabsContent value="rendiconto">
            <Card className="mx-auto max-w-3xl p-6 text-[0.875rem]" data-testid="rendiconto-raccolta">
              <div className="mb-3 text-center font-semibold">{SOTTOTITOLO_RENDICONTO_RACCOLTA}</div>
              <table className="w-full border-collapse">
                <tbody>
                  {[
                    {
                      titolo: ETICHETTE_RACCOLTA.sezioneA,
                      voci: VOCI_PROVENTI_RACCOLTA,
                      valori: rend.proventi,
                      totale: [ETICHETTE_RACCOLTA.totaleA, rend.totaleA] as const,
                    },
                    {
                      titolo: ETICHETTE_RACCOLTA.sezioneB,
                      voci: VOCI_ONERI_RACCOLTA,
                      valori: rend.oneri,
                      totale: [ETICHETTE_RACCOLTA.totaleB, rend.totaleB] as const,
                    },
                  ].map((sez) => (
                    <React.Fragment key={sez.titolo}>
                      <tr>
                        <td className="border bg-muted px-2 py-1 font-semibold" colSpan={2}>
                          {sez.titolo}
                        </td>
                      </tr>
                      {sez.voci.map((v) => (
                        <tr key={v.codice}>
                          <td className="border px-2 py-1 pl-5">{v.etichetta}</td>
                          <td className="w-36 border px-2 py-1 text-right tabular">
                            {formatImporto(sez.valori[v.codice] ?? 0)}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td className="border px-2 py-1 font-semibold">{sez.totale[0]}</td>
                        <td className="border px-2 py-1 text-right font-semibold tabular">
                          {formatImporto(sez.totale[1])}
                        </td>
                      </tr>
                    </React.Fragment>
                  ))}
                  <tr>
                    <td className="border bg-muted/60 px-2 py-1.5 font-semibold">
                      {ETICHETTE_RACCOLTA.risultato}
                    </td>
                    <td
                      className={cn(
                        'border bg-muted/60 px-2 py-1.5 text-right font-semibold tabular',
                        rend.risultato < 0 && 'text-uscita',
                      )}
                    >
                      {formatImporto(rend.risultato)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">
                Schema ufficiale: Allegato 1 alle Linee guida sulla raccolta fondi (DM Lavoro 9 giugno 2022,
                G.U. n. 170 del 22/07/2022).
              </p>
            </Card>
          </TabsContent>
        )}
        <TabsContent value="movimenti">
          <Card>
            <CardHeader
              titolo="Entrate e uscite della raccolta"
              descrizione={`Solo movimenti della sezione C del rendiconto (${r.tipo === 'occasionale' ? 'voce C.2 o C.3' : 'voce C.1 o C.3'}), già registrati in prima nota.`}
              azioni={
                !chiuso && (
                  <Button size="sm" onClick={() => setCollega(true)}>
                    <Link2 /> Collega movimenti
                  </Button>
                )
              }
            />
            <ElencoImputazioni
              imputazioni={imputazioni}
              colonnaVoce={etichettaVoce}
              onRimuovi={(movimentoId) => rimuoviImputazione(db, movimentoId, 'raccolta', raccoltaId)}
            />
          </Card>
          <CollegaMovimenti
            aperto={collega}
            onAperto={setCollega}
            ambito="raccolta"
            riferimentoId={raccoltaId}
            titolo={`Collega movimenti a «${r.nome}»`}
            filtro={(m) =>
              !!m.voceD && /^[EU]C\d$/.test(m.voceD) && !imputazioni.some((i) => i.movimentoId === m.id)
            }
          />
        </TabsContent>
        <TabsContent value="beni">
          <BeniInNatura raccoltaId={raccoltaId} beni={beni} disabilitato={chiuso} />
        </TabsContent>
        {r.tipo === 'occasionale' && (
          <TabsContent value="relazione">
            <Relazione
              raccolta={r}
              danaro={rend.danaro}
              contanti={rend.contanti}
              bancario={rend.bancario}
              risultato={rend.risultato}
              disabilitato={chiuso}
            />
          </TabsContent>
        )}
        <TabsContent value="documenti">
          <Card className="p-5">
            <DocumentiCollegati ambito="raccolta" riferimentoId={raccoltaId} classe="raccoltafondi" />
          </Card>
        </TabsContent>
      </Tabs>
      <DialogoRaccolta aperto={modifica} onAperto={setModifica} raccolta={r} />
      <Conferma
        aperto={elimina}
        onAperto={setElimina}
        titolo={`Eliminare «${r.nome}»?`}
        descrizione="Spariscono la raccolta, i beni in natura registrati e la relazione. I movimenti in prima nota restano: perdono solo l'attribuzione."
        testoConferma="Elimina raccolta"
        pericolosa
        onConferma={async () => {
          const ok = await esegui(
            () => eliminaRaccolta(db, raccoltaId).then(() => true),
            'Raccolta eliminata',
          );
          if (ok) nav('/raccolte');
        }}
      />
    </div>
  );
}

function BeniInNatura({
  raccoltaId,
  beni,
  disabilitato,
}: {
  raccoltaId: number;
  beni: Awaited<ReturnType<typeof beniRaccolta>>;
  disabilitato: boolean;
}) {
  const { db } = useApp();
  const [f, setF] = React.useState({
    data: oggiISO(),
    descrizione: '',
    valore: null as number | null,
    criterio: '',
  });
  return (
    <Card>
      <CardHeader
        titolo={
          <span className="flex items-center gap-2">
            <Gift className="size-4" /> Liberalità non monetarie
          </span>
        }
        descrizione="Beni ricevuti in dono per la raccolta, al valore di mercato. Non sono movimenti di cassa: compaiono solo nel rendiconto della raccolta."
      />
      <ul className="divide-y px-5">
        {beni.map((b) => (
          <li key={b.id} className="flex items-center gap-3 py-2">
            <span className="w-24 tabular text-sm">{formatData(b.data)}</span>
            <span className="min-w-0 flex-1">
              <span className="block">{b.descrizione}</span>
              {b.criterio && <span className="block text-xs text-muted-foreground">{b.criterio}</span>}
            </span>
            <span className="font-medium tabular">{formatEuro(b.valore)}</span>
            {!disabilitato && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Elimina"
                onClick={async () => {
                  const ist = await esegui(() => eliminaBeneRaccolta(db, b.id));
                  if (ist) notificaConAnnulla(db, 'Bene eliminato', ist);
                }}
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!disabilitato && (
        <form
          className="grid gap-2 border-t p-4 sm:grid-cols-[9rem_1fr_9rem_auto]"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await esegui(() =>
              salvaBeneRaccolta(db, {
                raccoltaId,
                data: f.data,
                descrizione: f.descrizione,
                valore: f.valore ?? 0,
                criterio: f.criterio,
              }).then(() => true),
            );
            if (ok) setF({ ...f, descrizione: '', valore: null, criterio: '' });
          }}
        >
          <DataInput
            aria-label="Data"
            value={f.data}
            onChange={(e) => setF({ ...f, data: e.target.value })}
          />
          <Input
            aria-label="Descrizione dei beni"
            placeholder="Descrizione dei beni"
            value={f.descrizione}
            onChange={(e) => setF({ ...f, descrizione: e.target.value })}
          />
          <ImportoInput
            aria-label="Valore di mercato"
            valore={f.valore}
            onValore={(v) => setF({ ...f, valore: v })}
          />
          <Button type="submit" disabled={!f.descrizione.trim() || !f.valore}>
            <Plus /> Aggiungi
          </Button>
          <Input
            className="sm:col-span-4"
            aria-label="Criterio di valutazione"
            placeholder="Criterio di valutazione (es. listino del fornitore, DM 28/11/2019)"
            value={f.criterio}
            onChange={(e) => setF({ ...f, criterio: e.target.value })}
          />
        </form>
      )}
    </Card>
  );
}

function Relazione({
  raccolta,
  danaro,
  contanti,
  bancario,
  risultato,
  disabilitato,
}: {
  raccolta: RaccoltaFondi;
  danaro: number;
  contanti: number;
  bancario: number;
  risultato: number;
  disabilitato: boolean;
}) {
  const { db } = useApp();
  const [rel, setRel] = React.useState<RelazioneRaccolta>(raccolta.relazione);
  React.useEffect(() => setRel(raccolta.relazione), [raccolta.relazione]);
  const salva = () => void esegui(() => salvaRaccolta(db, { ...raccolta, relazione: rel }).then(() => true));
  const campo = (k: keyof RelazioneRaccolta, etichetta: string, aiuto: string, righe = 3) => (
    <Campo etichetta={etichetta} aiuto={aiuto}>
      <Textarea
        value={rel[k] ?? ''}
        onChange={(e) => setRel({ ...rel, [k]: e.target.value })}
        onBlur={salva}
        className={righe > 3 ? 'min-h-32' : 'min-h-20'}
        disabled={disabilitato}
      />
    </Campo>
  );
  return (
    <Card className="max-w-3xl p-5">
      <div className="mb-4 rounded-lg bg-muted/60 p-4 text-sm">
        <p>
          Dati compilati in automatico dai movimenti: fondi raccolti in danaro{' '}
          <strong>{formatEuro(danaro)}</strong> (contanti {formatEuro(contanti)}, banca o posta{' '}
          {formatEuro(bancario)}); fondi netti <strong>{formatEuro(risultato)}</strong>.
        </p>
      </div>
      <div className="space-y-4">
        {campo(
          'altreModalita',
          'Elargizioni ricevute con altre modalità (facoltativo)',
          'Es. pagamenti con carta tramite piattaforma online.',
          2,
        )}
        {campo(
          'dettaglioCosti',
          'Dettaglio dei costi sostenuti',
          'Numero e tipologia dei beni acquistati, noleggi di stand, affitto locali, suolo pubblico, promozione, rimborsi ai volontari…',
          4,
        )}
        {campo(
          'impiego',
          'Impiego dei fondi netti',
          "Attività di interesse generale (con la nomenclatura dell'art. 5 CTS) e finalità a cui sono destinati i fondi.",
          4,
        )}
        {risultato < 0 &&
          campo(
            'motivazioniDisavanzo',
            'Motivazioni del disavanzo',
            'Obbligatorio quando gli oneri superano i proventi.',
            3,
          )}
        {campo(
          'note',
          'Altre informazioni (facoltativo)',
          'Es. numero e prezzo dei beni di modico valore ceduti; offerte da persone fisiche o giuridiche.',
          3,
        )}
      </div>
    </Card>
  );
}
