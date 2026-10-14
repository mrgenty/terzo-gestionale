// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Info,
  Link2,
  Percent,
  Plus,
  Settings2,
  Trash2,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import {
  eliminaCinquePerMille,
  imputazioniDi,
  elencoCinquePerMille,
  incassiCinquePerMilleLiberi,
  rimuoviImputazione,
  salvaCinquePerMille,
  situazioneAnnualita,
} from '@/data/repo/gestione';
import { leggiImpostazione } from '@/data/repo/ente';
import { adempimenti5x1000, controlli5x1000, type AnnualitaCinquePerMille } from '@/domain/cinquePerMille';
import { TESTI_MOD_A, VOCI_5X1000, COLONNE_GIUSTIFICATIVI } from '@/domain/config/cinquePerMille';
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
} from '@/ui/misc';
import { Campo, Checkbox, DataInput, ImportoInput, Input, Select, Textarea } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { esegui, useApp, useDati } from '@/app/stato';
import { CollegaMovimenti, useModuli } from '@/app/componenti/Attribuzioni';
import { DocumentiCollegati } from '@/app/componenti/DocumentiCollegati';
import { ElencoImputazioni } from './Eventi';
import { salvaPdf, salvaXlsx } from '@/lib/salva';
import { pdfGiustificativi5x1000, pdfModelloA, pdfModelloB, pdfRelazione5x1000 } from '@/lib/pdf/moduli';
import { esportaTabella } from '@/lib/excel';

const etichettaVoce = (v: string | null) => {
  const x = VOCI_5X1000.find((y) => y.codice === v);
  return x ? `${x.codice} ${x.etichetta}` : 'da indicare';
};

/** "5 per mille 2023: rendiconto e relazione" → "Rendiconto e relazione". */
const titoloBreve = (t: string) => {
  const s = t.split(': ')[1] ?? t;
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function ModuloDisattivo() {
  return (
    <StatoVuoto
      icona={Percent}
      titolo="Sezione 5 per mille non attiva"
      testo="Attivala nelle Impostazioni solo se l'ente è iscritto al riparto del 5 per mille: vale per gli enti del Terzo settore iscritti al RUNTS e accreditati presso il Ministero del Lavoro."
      azione={
        <Button asChild>
          <Link to="/impostazioni">
            <Settings2 /> Vai alle impostazioni
          </Link>
        </Button>
      }
    />
  );
}

export function CinquePerMille() {
  const moduli = useModuli();
  const nav = useNavigate();
  const oggi = oggiISO();
  const [nuova, setNuova] = React.useState(false);
  const { dati } = useDati(async (d) => {
    const elenco = await elencoCinquePerMille(d);
    return Promise.all(elenco.map(async (a) => ({ a, ...(await situazioneAnnualita(d, a.id)) })));
  });
  if (!moduli.cinquePerMille) return <ModuloDisattivo />;
  return (
    <div>
      <PageHeader
        titolo="5 per mille"
        descrizione="Annualità percepite, utilizzo delle somme, accantonamenti e rendiconti (D.Lgs. 111/2017, DPCM 23/7/2020)"
        icona={Percent}
        azioni={
          <Button onClick={() => setNuova(true)}>
            <Plus /> Nuova annualità
          </Button>
        }
      />
      {!dati ? (
        <SkeletonPagina />
      ) : dati.length === 0 ? (
        <Card>
          <StatoVuoto
            icona={Percent}
            titolo="Nessuna annualità registrata"
            testo="Quando ricevi il contributo, registra l'incasso in prima nota (categoria «5 per mille») e poi crea qui l'annualità collegandola."
            azione={
              <Button onClick={() => setNuova(true)}>
                <Plus /> Registra un'annualità
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {dati.map(({ a, situazione: s, incasso }) => {
            const prossimo = adempimenti5x1000(a).find((x) => !x.fatto);
            const c = controlli5x1000(a, s, incasso, oggi);
            return (
              <button
                key={a.id}
                onClick={() => nav(`/cinque-per-mille/${a.id}`)}
                className="rounded-xl border bg-card p-5 text-left shadow-sm transition hover:border-primary/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm text-muted-foreground">Anno finanziario</div>
                    <div className="text-2xl font-semibold">{a.annoFinanziario}</div>
                  </div>
                  <Badge tono={s.modalita === 'piattaforma' ? 'info' : 'neutro'}>
                    {s.modalita === 'piattaforma' ? 'Piattaforma ministeriale' : 'Mod. A / B'}
                  </Badge>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <div className="text-muted-foreground">Percepito</div>
                    <div className="font-semibold tabular">{formatEuro(a.importo)}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Speso</div>
                    <div className="font-semibold tabular">
                      {formatEuro(s.speseDirette + s.speseDaAccantonamento)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Da impiegare</div>
                    <div className={cn('font-semibold tabular', s.daImpiegare > 0 && 'text-avviso')}>
                      {formatEuro(s.daImpiegare)}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-sm">
                  {prossimo && (
                    <Badge tono="avviso">
                      {titoloBreve(prossimo.titolo)} entro il {formatData(prossimo.data)}
                    </Badge>
                  )}
                  {c.some((x) => x.gravita === 'bloccante') && (
                    <Badge tono="uscita">Incoerenze da correggere</Badge>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
      <DialogoAnnualita
        aperto={nuova}
        onAperto={setNuova}
        annualita={null}
        onSalvata={(id) => nav(`/cinque-per-mille/${id}`)}
      />
    </div>
  );
}

function DialogoAnnualita({
  aperto,
  onAperto,
  annualita,
  onSalvata,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  annualita: AnnualitaCinquePerMille | null;
  onSalvata?: (id: number) => void;
}) {
  const { db } = useApp();
  const { dati: incassi } = useDati(async (d) => (aperto ? incassiCinquePerMilleLiberi(d) : []), [aperto]);
  const [f, setF] = React.useState({ anno: '', data: '', importo: null as number | null, movimentoId: '' });
  React.useEffect(() => {
    if (aperto)
      setF(
        annualita
          ? {
              anno: String(annualita.annoFinanziario),
              data: annualita.dataPercezione ?? '',
              importo: annualita.importo,
              movimentoId: annualita.movimentoId ? String(annualita.movimentoId) : '',
            }
          : { anno: String(Number(oggiISO().slice(0, 4)) - 2), data: '', importo: null, movimentoId: '' },
      );
  }, [aperto, annualita]);
  const opzioniIncassi = [
    ...(annualita?.movimentoId
      ? [{ valore: String(annualita.movimentoId), etichetta: 'Incasso attualmente collegato' }]
      : []),
    ...(incassi ?? []).map((m) => ({
      valore: String(m.id),
      etichetta: `${formatData(m.data)} · ${formatEuro(m.importo)} · ${m.descrizione}`,
    })),
  ];
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent
        titolo={annualita ? 'Dati del contributo' : 'Nuova annualità del 5 per mille'}
        descrizione="L'anno finanziario è quello indicato dal Ministero (di solito di due anni precedente all'incasso)."
      >
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const base: Omit<AnnualitaCinquePerMille, 'id'> = annualita ?? {
              annoFinanziario: 0,
              dataPercezione: null,
              importo: 0,
              movimentoId: null,
              accantonato: 0,
              deliberaAccantonamento: null,
              finalitaAccantonamento: null,
              relazione: {},
              redattoIl: null,
              trasmessoIl: null,
              pubblicatoIl: null,
              comunicatoIl: null,
              note: null,
            };
            const id = await esegui(() =>
              salvaCinquePerMille(db, {
                ...base,
                id: annualita?.id,
                annoFinanziario: Number(f.anno),
                dataPercezione: f.data || null,
                importo: f.importo ?? 0,
                movimentoId: f.movimentoId ? Number(f.movimentoId) : null,
              }),
            );
            if (id) {
              toast.success('Annualità salvata');
              onAperto(false);
              onSalvata?.(id);
            }
          }}
        >
          <Campo
            etichetta="Incasso registrato in prima nota"
            className="sm:col-span-2"
            aiuto={
              opzioniIncassi.length
                ? undefined
                : 'Nessun incasso classificato «5 per mille» ancora libero: registralo prima in prima nota.'
            }
          >
            <Select
              valore={f.movimentoId || undefined}
              segnaposto="Scegli l'incasso…"
              onValore={(v) => {
                const m = incassi?.find((x) => String(x.id) === v);
                setF({ ...f, movimentoId: v, ...(m ? { data: m.data, importo: m.importo } : {}) });
              }}
              opzioni={opzioniIncassi}
            />
          </Campo>
          <Campo etichetta="Anno finanziario">
            <Input
              inputMode="numeric"
              maxLength={4}
              value={f.anno}
              onChange={(e) => setF({ ...f, anno: e.target.value.replace(/\D/g, '') })}
            />
          </Campo>
          <Campo etichetta="Data di percezione">
            <DataInput value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
          </Campo>
          <Campo etichetta="Importo percepito" className="sm:col-span-2">
            <ImportoInput valore={f.importo} onValore={(v) => setF({ ...f, importo: v })} />
          </Campo>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onAperto(false)}>
              Annulla
            </Button>
            <Button type="submit" disabled={f.anno.length !== 4 || !f.importo}>
              Salva
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SchedaCinquePerMille() {
  const { id } = useParams();
  const annualitaId = Number(id);
  const nav = useNavigate();
  const { db, ente } = useApp();
  const moduli = useModuli();
  const oggi = oggiISO();
  const { dati } = useDati(
    async (d) => {
      try {
        const s = await situazioneAnnualita(d, annualitaId);
        const imputazioni = await imputazioniDi(d, 'cinquepermille', annualitaId);
        const rappresentante = await leggiImpostazione<{ nome: string; cf: string }>(
          d,
          'rappresentanteLegale',
          { nome: '', cf: '' },
        );
        return { ...s, imputazioni, rappresentante };
      } catch {
        return null;
      }
    },
    [annualitaId],
  );
  const [modifica, setModifica] = React.useState(false);
  const [elimina, setElimina] = React.useState(false);
  const [collega, setCollega] = React.useState(false);
  if (!moduli.cinquePerMille) return <ModuloDisattivo />;
  if (dati === undefined) return <SkeletonPagina />;
  if (dati === null)
    return (
      <StatoVuoto
        icona={Percent}
        titolo="Annualità non trovata"
        azione={
          <Button asChild variant="outline">
            <Link to="/cinque-per-mille">Torna al 5 per mille</Link>
          </Button>
        }
      />
    );
  const { annualita: a, situazione: s, spese, incasso, imputazioni, rappresentante } = dati;
  const controlli = controlli5x1000(a, s, incasso, oggi);
  const adempimenti = adempimenti5x1000(a);
  const salva = (patch: Partial<AnnualitaCinquePerMille>) =>
    esegui(() => salvaCinquePerMille(db, { ...a, ...patch }).then(() => true));
  const sopra = s.modalita === 'piattaforma';
  const nome = `5 per mille AF ${a.annoFinanziario}`;

  return (
    <div>
      <Button variant="ghost" className="-ml-3 mb-3" onClick={() => nav('/cinque-per-mille')}>
        <ArrowLeft /> Tutte le annualità
      </Button>
      <PageHeader
        titolo={`5 per mille – anno finanziario ${a.annoFinanziario}`}
        descrizione={`Percepiti ${formatEuro(a.importo)}${a.dataPercezione ? ` il ${formatData(a.dataPercezione)}` : ''}`}
        azioni={
          <>
            <Button variant="ghost" className="text-uscita" onClick={() => setElimina(true)}>
              <Trash2 /> Elimina
            </Button>
            <Button variant="outline" onClick={() => setModifica(true)}>
              Dati del contributo
            </Button>
          </>
        }
      />
      <Avviso
        tono="info"
        icona={Info}
        className="mb-4"
        titolo={sopra ? 'Importo pari o superiore a 20.000 €' : 'Importo inferiore a 20.000 €'}
      >
        {sopra
          ? "Rendiconto e relazione vanno compilati e trasmessi sulla piattaforma del Ministero del Lavoro (D.D. 396/2022), poi pubblicati sul sito dell'ente. Qui trovi i dati già pronti da riportare."
          : "Si redigono il Mod. A (e il Mod. B per l'accantonamento) con relazione ed elenco dei giustificativi, da conservare per 10 anni: si inviano solo se il Ministero li richiede (D.D. 488/2021)."}
      </Avviso>
      {!sopra && !rappresentante.nome && (
        <Avviso tono="avviso" icona={TriangleAlert} className="mb-4">
          Il Mod. A riporta nome e codice fiscale del rappresentante legale:{' '}
          <Link to="/impostazioni" className="font-medium underline">
            indicali nelle Impostazioni, scheda Moduli
          </Link>
          .
        </Avviso>
      )}
      {controlli.length > 0 && (
        <div className="mb-4 space-y-2">
          {controlli.map((c, i) => (
            <Avviso
              key={i}
              tono={c.gravita === 'bloccante' ? 'uscita' : 'avviso'}
              icona={c.gravita === 'bloccante' ? XCircle : TriangleAlert}
            >
              {c.messaggio}
            </Avviso>
          ))}
        </div>
      )}
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        {[
          ['Percepito', a.importo, ''],
          ['Spese dirette (Mod. A)', s.speseDirette, ''],
          ['Accantonato', a.accantonato, `di cui speso ${formatEuro(s.speseDaAccantonamento)}`],
          ['Da impiegare', s.daImpiegare, s.daImpiegare === 0 ? 'Tutto rendicontato' : ''],
        ].map(([t, v, n]) => (
          <Card key={t as string} className="p-5">
            <div className="text-sm text-muted-foreground">{t}</div>
            <div
              className={cn(
                'text-2xl font-semibold tabular',
                t === 'Da impiegare' && (v as number) !== 0 && 'text-avviso',
              )}
            >
              {formatEuro(v as number)}
            </div>
            {n && <div className="text-sm text-muted-foreground">{n}</div>}
          </Card>
        ))}
      </div>
      <Tabs defaultValue="rendiconto">
        <TabsList className="flex-wrap">
          <TabsTrigger value="rendiconto">Rendiconto</TabsTrigger>
          <TabsTrigger value="spese">Spese ({imputazioni.length})</TabsTrigger>
          <TabsTrigger value="accantonamento">Accantonamento</TabsTrigger>
          <TabsTrigger value="relazione">Relazione</TabsTrigger>
          <TabsTrigger value="adempimenti">Adempimenti</TabsTrigger>
          <TabsTrigger value="documenti">Giustificativi</TabsTrigger>
        </TabsList>
        <TabsContent value="rendiconto">
          <Card className="max-w-3xl">
            <CardHeader
              titolo={
                sopra ? 'Prospetto per la piattaforma ministeriale' : 'Mod. A – Rendiconto del contributo'
              }
              descrizione="Importi calcolati dalle spese attribuite all'annualità."
              azioni={
                <div className="flex flex-wrap gap-2">
                  {!sopra && (
                    <Button
                      size="sm"
                      onClick={() =>
                        void salvaPdf(`${nome} - Mod A`, pdfModelloA(ente, a, s, rappresentante))
                      }
                    >
                      <FileDown /> Mod. A
                    </Button>
                  )}
                  {!sopra && a.accantonato > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void salvaPdf(`${nome} - Mod B`, pdfModelloB(ente, a, s, rappresentante))
                      }
                    >
                      <FileDown /> Mod. B
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void salvaPdf(`${nome} - Relazione`, pdfRelazione5x1000(ente, a, s, spese))
                    }
                  >
                    <FileDown /> Relazione
                  </Button>
                </div>
              }
            />
            <div className="px-5 pb-5">
              <table className="w-full text-[0.9375rem]" data-testid="rendiconto-5x1000">
                <thead className="border-b text-sm text-muted-foreground">
                  <tr>
                    <th className="py-2 text-left font-medium">Voce di spesa</th>
                    <th className="py-2 text-right font-medium">Importo (EUR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {VOCI_5X1000.map((v) => (
                    <tr key={v.codice}>
                      <td className={cn('py-1.5', v.codice.includes('.') ? 'pl-5' : 'font-medium')}>
                        {v.codice.includes('.') ? v.codice : `${v.codice}.`} {v.etichetta}
                      </td>
                      <td className="py-1.5 text-right tabular">
                        {v.gruppo ? '' : formatImporto(s.perVoce[v.codice] ?? 0)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td className="py-1.5 font-medium">5. {TESTI_MOD_A.voceAccantonamento}</td>
                    <td className="py-1.5 text-right tabular">{formatImporto(a.accantonato)}</td>
                  </tr>
                </tbody>
                <tfoot className="border-t-2 font-semibold">
                  <tr>
                    <td className="py-2">TOTALE</td>
                    <td
                      className={cn('py-2 text-right tabular', s.totaleModA !== a.importo && 'text-uscita')}
                    >
                      {formatImporto(s.totaleModA)}
                    </td>
                  </tr>
                </tfoot>
              </table>
              {s.totaleModA !== a.importo && (
                <p className="mt-2 text-sm text-avviso">
                  Il totale deve coincidere con l'importo percepito ({formatEuro(a.importo)}): attribuisci
                  altre spese o accantona la differenza.
                </p>
              )}
            </div>
          </Card>
        </TabsContent>
        <TabsContent value="spese">
          <Card>
            <CardHeader
              titolo="Spese finanziate con il contributo"
              descrizione="Uscite già registrate in prima nota, attribuite (anche in parte) a questa annualità con la voce del modello."
              azioni={
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      const bytes = await esportaTabella(
                        'Giustificativi',
                        [
                          {
                            titolo: COLONNE_GIUSTIFICATIVI[0],
                            valore: (x: (typeof spese)[number]) =>
                              `${x.voce ?? '4.5'}${x.daAccantonamento ? ' (accantonamento)' : ''}`,
                          },
                          {
                            titolo: COLONNE_GIUSTIFICATIVI[1],
                            valore: (x: (typeof spese)[number]) => x.data,
                            tipo: 'data' as const,
                          },
                          {
                            titolo: COLONNE_GIUSTIFICATIVI[2],
                            valore: (x: (typeof spese)[number]) => x.importo,
                            tipo: 'euro' as const,
                          },
                          {
                            titolo: COLONNE_GIUSTIFICATIVI[3],
                            valore: (x: (typeof spese)[number]) => x.descrizione,
                            larghezza: 50,
                          },
                        ],
                        spese,
                      );
                      await salvaXlsx(`${nome} - Elenco giustificativi`, bytes);
                    }}
                  >
                    <FileSpreadsheet /> Elenco giustificativi
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void salvaPdf(
                        `${nome} - Elenco giustificativi`,
                        pdfGiustificativi5x1000(ente, a, spese),
                      )
                    }
                  >
                    <FileDown /> PDF
                  </Button>
                  <Button size="sm" onClick={() => setCollega(true)}>
                    <Link2 /> Attribuisci spese
                  </Button>
                </div>
              }
            />
            <ElencoImputazioni
              imputazioni={imputazioni}
              colonnaVoce={etichettaVoce}
              onRimuovi={(movimentoId) => rimuoviImputazione(db, movimentoId, 'cinquepermille', annualitaId)}
            />
          </Card>
          <CollegaMovimenti
            aperto={collega}
            onAperto={setCollega}
            ambito="cinquepermille"
            riferimentoId={annualitaId}
            titolo={`Attribuisci spese al 5 per mille ${a.annoFinanziario}`}
            filtro={(m) =>
              m.tipo === 'uscita' &&
              !imputazioni.some((i) => i.movimentoId === m.id) &&
              (!a.dataPercezione || m.data >= `${a.annoFinanziario}-01-01`)
            }
          />
        </TabsContent>
        <TabsContent value="accantonamento">
          <Accantonamento annualita={a} speso={s.speseDaAccantonamento} onSalva={salva} />
        </TabsContent>
        <TabsContent value="relazione">
          <RelazioneCinque annualita={a} perVoce={s.perVoce} onSalva={salva} />
        </TabsContent>
        <TabsContent value="adempimenti">
          <Card className="max-w-3xl">
            <CardHeader
              titolo="Scadenze e adempimenti"
              descrizione="Calcolati dalla data di percezione. Segna la data in cui li hai completati."
            />
            <ul className="divide-y px-5 pb-3">
              {adempimenti.length === 0 && (
                <li className="py-4 text-muted-foreground">
                  Indica la data di percezione per calcolare le scadenze.
                </li>
              )}
              {adempimenti.map((x) => {
                const campo = x.chiave.endsWith('redazione')
                  ? 'redattoIl'
                  : x.chiave.endsWith('trasmissione')
                    ? 'trasmessoIl'
                    : x.chiave.endsWith('pubblicazione')
                      ? 'pubblicatoIl'
                      : null;
                return (
                  <li key={x.chiave} className="flex items-start gap-3 py-3">
                    {x.fatto ? (
                      <CheckCircle2 className="mt-0.5 size-5 text-entrata" />
                    ) : (
                      <TriangleAlert
                        className={cn('mt-0.5 size-5', x.data < oggi ? 'text-uscita' : 'text-avviso')}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{titoloBreve(x.titolo)}</div>
                      <div className="text-sm text-muted-foreground">{x.descrizione}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm tabular">entro il {formatData(x.data)}</div>
                      {campo && (
                        <label className="mt-1 flex items-center justify-end gap-1.5 text-sm">
                          <Checkbox
                            checked={!!a[campo]}
                            onCheckedChange={(v) => void salva({ [campo]: v ? oggi : null })}
                          />
                          {a[campo] ? `fatto il ${formatData(a[campo])}` : 'fatto'}
                        </label>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {sopra && (
              <div className="border-t px-5 py-3">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={!!a.comunicatoIl}
                    onCheckedChange={(v) => void salva({ comunicatoIl: v ? oggi : null })}
                  />
                  Link della pubblicazione comunicato al Ministero{' '}
                  {a.comunicatoIl
                    ? `il ${formatData(a.comunicatoIl)}`
                    : '(entro 7 giorni dalla pubblicazione)'}
                </label>
              </div>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="documenti">
          <Card className="p-5">
            <p className="mb-3 text-sm text-muted-foreground">
              Giustificativi, delibera di accantonamento, prova della pubblicazione. Gli originali vanno
              annullati con la dicitura del 5 per mille e conservati per 10 anni.
            </p>
            <DocumentiCollegati
              ambito="cinquepermille"
              riferimentoId={annualitaId}
              classe="giustificativo5x1000"
            />
          </Card>
        </TabsContent>
      </Tabs>
      <DialogoAnnualita aperto={modifica} onAperto={setModifica} annualita={a} />
      <Conferma
        aperto={elimina}
        onAperto={setElimina}
        titolo={`Eliminare l'annualità ${a.annoFinanziario}?`}
        descrizione="Spariscono i dati del rendiconto e le attribuzioni delle spese. I movimenti in prima nota, incasso compreso, restano invariati."
        testoConferma="Elimina annualità"
        pericolosa
        onConferma={async () => {
          const ok = await esegui(
            () => eliminaCinquePerMille(db, annualitaId).then(() => true),
            'Annualità eliminata',
          );
          if (ok) nav('/cinque-per-mille');
        }}
      />
    </div>
  );
}

function Accantonamento({
  annualita: a,
  speso,
  onSalva,
}: {
  annualita: AnnualitaCinquePerMille;
  speso: number;
  onSalva: (p: Partial<AnnualitaCinquePerMille>) => Promise<unknown>;
}) {
  const [f, setF] = React.useState({
    importo: a.accantonato as number | null,
    delibera: a.deliberaAccantonamento ?? '',
    finalita: a.finalitaAccantonamento ?? '',
  });
  React.useEffect(
    () =>
      setF({
        importo: a.accantonato,
        delibera: a.deliberaAccantonamento ?? '',
        finalita: a.finalitaAccantonamento ?? '',
      }),
    [a],
  );
  const salva = () =>
    void onSalva({
      accantonato: f.importo ?? 0,
      deliberaAccantonamento: f.delibera || null,
      finalitaAccantonamento: f.finalita || null,
    });
  return (
    <Card className="max-w-3xl p-5">
      <p className="mb-4 text-sm text-muted-foreground">
        Si può accantonare in tutto o in parte il contributo per progetti pluriennali (al massimo tre anni),
        con delibera dell'organo competente. Le somme vanno spese e rendicontate (Mod. B) entro 36 mesi dalla
        percezione. Le spese pagate con l'accantonamento si segnano «da accantonamento» quando le attribuisci.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etichetta="Importo accantonato" aiuto={`Già speso: ${formatEuro(speso)}`}>
          <ImportoInput valore={f.importo} onValore={(v) => setF({ ...f, importo: v })} onBlur={salva} />
        </Campo>
        <Campo etichetta="Delibera" aiuto="Organo e data, es. Consiglio direttivo del 12/05/2026">
          <Input
            value={f.delibera}
            onChange={(e) => setF({ ...f, delibera: e.target.value })}
            onBlur={salva}
          />
        </Campo>
        <Campo etichetta="Finalità dell'accantonamento" className="sm:col-span-2">
          <Textarea
            value={f.finalita}
            onChange={(e) => setF({ ...f, finalita: e.target.value })}
            onBlur={salva}
          />
        </Campo>
      </div>
    </Card>
  );
}

function RelazioneCinque({
  annualita: a,
  perVoce,
  onSalva,
}: {
  annualita: AnnualitaCinquePerMille;
  perVoce: Record<string, number>;
  onSalva: (p: Partial<AnnualitaCinquePerMille>) => Promise<unknown>;
}) {
  const [r, setR] = React.useState(a.relazione);
  React.useEffect(() => setR(a.relazione), [a.relazione]);
  const salva = () => void onSalva({ relazione: r });
  const vociUsate = VOCI_5X1000.filter((v) => !v.gruppo && perVoce[v.codice]);
  return (
    <Card className="max-w-3xl space-y-4 p-5">
      <Campo
        etichetta="Presentazione dell'ente"
        aiuto="Chi siete e quali attività di interesse generale svolgete (al massimo una pagina)."
      >
        <Textarea
          value={r.presentazione ?? ''}
          onChange={(e) => setR({ ...r, presentazione: e.target.value })}
          onBlur={salva}
          className="min-h-28"
        />
      </Campo>
      <Campo
        etichetta="Attività realizzate con il contributo"
        aiuto="Cosa avete fatto concretamente con le somme ricevute. Attenzione alla privacy dei beneficiari."
      >
        <Textarea
          value={r.attivita ?? ''}
          onChange={(e) => setR({ ...r, attivita: e.target.value })}
          onBlur={salva}
          className="min-h-28"
        />
      </Campo>
      {vociUsate.map((v) => (
        <Campo
          key={v.codice}
          etichetta={`Voce ${v.codice} – ${v.etichetta} (${formatEuro(perVoce[v.codice])})`}
          aiuto={v.nota ? `Per esempio: ${v.nota}` : undefined}
        >
          <Textarea
            value={r.voci?.[v.codice] ?? ''}
            onChange={(e) => setR({ ...r, voci: { ...r.voci, [v.codice]: e.target.value } })}
            onBlur={salva}
            className="min-h-20"
          />
        </Campo>
      ))}
    </Card>
  );
}
