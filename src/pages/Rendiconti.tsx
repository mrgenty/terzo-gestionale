// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  CircleCheck,
  CircleX,
  FileDown,
  FileSpreadsheet,
  Info,
  ClipboardCheck,
  LockOpen,
  Scale,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { analizzaRendiconto, type AnalisiRendiconto } from '@/data/repo/rendiconti';
import {
  aggiornaEsercizio,
  impostaSaldoDichiarato,
  leggiImpostazione,
  riapriEsercizio,
  scriviImpostazione,
} from '@/data/repo/ente';
import { elencoMovimenti, type MovimentoEsteso } from '@/data/repo/movimenti';
import { salvaFigurativo } from '@/data/repo/registri';
import { avvisoScelta } from '@/domain/ammissibilita';
import {
  formatQuota,
  testoAnnotazioneAttivitaDiverse,
  verificaAttivitaDiverse,
} from '@/domain/attivitaDiverse';
import {
  colonneEsercizi,
  documentoModelloD,
  documentoModelloE,
  type Riga,
} from '@/domain/rendiconto/documento';
import { ETICHETTE_E } from '@/domain/config/modelloE';
import { FONTI } from '@/domain/config/normativa';
import { scadenzaDepositoRunts, valoreCampoTotaleEntrate } from '@/domain/scadenze';
import { effettoSullaVoce, latoMovimento } from '@/domain/storni';
import { formatData } from '@/domain/date';
import { formatEuro, parseEuro } from '@/domain/money';
import type { Esercizio } from '@/domain/types';
import { Button } from '@/ui/button';
import {
  Avviso,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  SkeletonPagina,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Termine,
} from '@/ui/misc';
import { Conferma, Dialog, DialogContent } from '@/ui/overlay';
import { ImportoInput, Textarea } from '@/ui/form';
import { IconaCategoria } from '@/ui/icona';
import { cn } from '@/ui/cn';
import { esegui, useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';
import { salvaPdf, salvaXlsx } from '@/lib/salva';
import { pdfRendiconto } from '@/lib/pdf/documenti';
import { esportaRendiconto } from '@/lib/excel';
import { AnteprimaRendiconto } from './componenti/AnteprimaRendiconto';

const ETICHETTE_AFFIDABILITA = {
  certa: 'Dato certo (esercizio chiuso)',
  dichiarata: 'Dato dichiarato da te',
  provvisoria: 'Dato provvisorio',
  stimata: 'Stima (primo esercizio)',
  mancante: 'Dato mancante',
} as const;

export function Rendiconti() {
  const { db, esercizi, esercizio: esCorrente, ente, setEsercizioId } = useApp();
  const [params, setParams] = useSearchParams();
  const daParam = Number(params.get('esercizio'));
  React.useEffect(() => {
    if (daParam && daParam !== esCorrente.id && esercizi.some((e) => e.id === daParam))
      setEsercizioId(daParam);
    if (daParam) setParams({}, { replace: true });
  }, [daParam, esCorrente.id, esercizi, setEsercizioId, setParams]);
  const esercizio = esCorrente;
  const { dati } = useDati(
    async (d) => ({
      analisi: await analizzaRendiconto(d, esercizio.id),
      testi: await leggiImpostazione<Record<string, string>>(d, `testiRendiconto:${esercizio.id}`, {}),
    }),
    [esercizio.id],
  );
  const [voce, setVoce] = React.useState<Riga | null>(null);
  const [riapertura, setRiapertura] = React.useState(false);

  if (!dati) return <SkeletonPagina />;
  const { analisi, testi } = dati;
  const modello = esercizio.modello ?? (analisi.ammissibilita.consigliato === 'D' ? 'D' : 'E');
  const colonne = colonneEsercizi(esercizio, analisi.precedente?.esercizio ?? null);
  const doc = {
    ...(modello === 'D'
      ? documentoModelloD(analisi.corrente.colonna, analisi.precedente?.colonna ?? null, colonne)
      : documentoModelloE(analisi.corrente.colonna, analisi.precedente?.colonna ?? null, colonne)),
    stato: analisi.stato,
  };
  const avviso = avvisoScelta(analisi.ammissibilita, modello);
  const prec = analisi.precedente?.esercizio ?? null;

  const intestazione = (
    <div className="mb-4 flex items-start justify-between gap-4 border-b pb-3">
      <div>
        <div className="font-semibold">{ente.denominazione}</div>
        <div className="text-xs text-muted-foreground">
          C.F. {ente.codiceFiscale} · {ente.indirizzo}, {ente.cap} {ente.comune} ({ente.provincia})
        </div>
      </div>
      <div className="text-right">
        <div className="font-semibold">Esercizio {esercizio.nome}</div>
        <div className="text-xs text-muted-foreground">
          dal {formatData(esercizio.dataInizio)} al {formatData(esercizio.dataFine)}
        </div>
      </div>
    </div>
  );

  const esportaPdf = () =>
    salvaPdf(
      `${doc.intestazione} ${esercizio.nome} - ${ente.denominazione}`.replace('.', ''),
      pdfRendiconto(doc, ente, {
        esercizio: esercizio.nome,
        dal: esercizio.dataInizio,
        al: esercizio.dataFine,
        precedente: prec?.nome ?? null,
        testoAggiuntivo: testi,
      }),
    );
  const esportaXlsx = async () =>
    salvaXlsx(
      `${doc.intestazione} ${esercizio.nome} - ${ente.denominazione}`.replace('.', ''),
      await esportaRendiconto(doc, {
        ente: ente.denominazione,
        codiceFiscale: ente.codiceFiscale,
        esercizio: esercizio.nome,
        precedente: prec?.nome ?? null,
      }),
    );

  return (
    <div>
      <PageHeader
        titolo={<Termine id="rendiconto">Rendiconto per cassa</Termine>}
        descrizione={
          <span className="flex flex-wrap items-center gap-2">
            Esercizio {esercizio.nome}
            {prec ? `, con confronto ${prec.nome}` : ''}
            {analisi.stato === 'definitivo' ? (
              <Badge tono="entrata">Definitivo</Badge>
            ) : (
              <Badge tono="avviso">Provvisorio</Badge>
            )}
          </span>
        }
        azioni={
          <>
            <Button variant="outline" onClick={() => void esportaXlsx()} disabled={analisi.bloccato}>
              <FileSpreadsheet /> Excel
            </Button>
            <Button onClick={() => void esportaPdf()} disabled={analisi.bloccato} data-testid="esporta-pdf">
              <FileDown /> Scarica PDF
            </Button>
          </>
        }
      />

      {analisi.bloccato && (
        <Avviso
          tono="uscita"
          icona={CircleAlert}
          className="mb-4"
          titolo={`${analisi.corrente.aggregazione.nonCategorizzati.length + analisi.corrente.aggregazione.mappaturaNonValida.length} movimenti senza categoria bloccano la generazione`}
          azione={
            <Button size="sm" variant="outline" asChild>
              <Link to="/prima-nota?filtro=senza-categoria">Sistemali ora</Link>
            </Button>
          }
        >
          Ogni movimento deve finire in una voce del rendiconto. Puoi comunque vedere l'anteprima qui sotto.
        </Avviso>
      )}

      <ProceduraGuidata analisi={analisi} esercizio={esercizio} modello={modello} avviso={avviso} />

      <Tabs defaultValue="anteprima">
        <TabsList>
          <TabsTrigger value="anteprima">Anteprima</TabsTrigger>
          <TabsTrigger value="quadratura">
            <Scale /> Quadratura
          </TabsTrigger>
          <TabsTrigger value="figurativi">Figurativi</TabsTrigger>
          <TabsTrigger value="note">Note in calce</TabsTrigger>
          <TabsTrigger value="checklist">
            Pronto per l'approvazione{' '}
            {analisi.checklist.every((c) => c.ok) ? (
              <CircleCheck className="text-entrata" />
            ) : (
              <Badge tono="avviso">{analisi.checklist.filter((c) => !c.ok).length}</Badge>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="anteprima">
          <p className="mb-3 text-sm text-muted-foreground">
            <Info className="mr-1 inline size-4" /> Fai clic su una voce per vedere i movimenti che la
            compongono. Il PDF ha la stessa impaginazione.
          </p>
          <AnteprimaRendiconto
            doc={doc}
            intestazione={intestazione}
            onVoce={setVoce}
            testiAggiuntivi={testi}
          />
        </TabsContent>
        <TabsContent value="quadratura">
          <Quadratura analisi={analisi} esercizio={esercizio} />
        </TabsContent>
        <TabsContent value="figurativi">
          <Figurativi analisi={analisi} esercizio={esercizio} />
        </TabsContent>
        <TabsContent value="note">
          <NoteInCalce esercizio={esercizio} testi={testi} analisi={analisi} />
        </TabsContent>
        <TabsContent value="checklist">
          <Card className="max-w-3xl">
            <CardHeader
              titolo="Checklist «pronto per l'approvazione»"
              descrizione="Controlli da superare prima di portare il rendiconto in assemblea"
            />
            <ul className="divide-y px-5 pb-4">
              {analisi.checklist.map((c) => (
                <li key={c.chiave} className="flex items-start gap-3 py-3">
                  {c.ok ? (
                    <CheckCircle2 className="mt-0.5 size-5 text-entrata" />
                  ) : c.bloccante ? (
                    <XCircle className="mt-0.5 size-5 text-uscita" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-5 text-avviso" />
                  )}
                  <div>
                    <div className="font-medium">{c.testo}</div>
                    {c.dettaglio && <div className="text-sm text-muted-foreground">{c.dettaglio}</div>}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 border-t px-5 py-4">
              {esercizio.stato === 'aperto' ? (
                <Button asChild>
                  <Link to="/chiusura">
                    <ClipboardCheck /> Chiusura guidata dell'esercizio {esercizio.nome}
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" onClick={() => setRiapertura(true)}>
                  <LockOpen /> Riapri l'esercizio
                </Button>
              )}
            </div>
          </Card>
          <DepositoRunts analisi={analisi} esercizio={esercizio} />
        </TabsContent>
      </Tabs>

      <DettaglioVoce voce={voce} esercizioId={esercizio.id} onChiudi={() => setVoce(null)} />

      <Conferma
        aperto={riapertura}
        onAperto={setRiapertura}
        titolo={`Riaprire l'esercizio ${esercizio.nome}?`}
        descrizione="Potrai di nuovo modificare i movimenti. Se il rendiconto è già stato approvato, ogni modifica lo renderebbe diverso da quello approvato: fallo solo per correggere errori. Al termine richiudi l'esercizio per aggiornare i saldi riportati."
        testoConferma="Sì, riapri"
        pericolosa
        onConferma={async () => {
          await esegui(() => riapriEsercizio(db, esercizio.id).then(() => true), 'Esercizio riaperto');
        }}
      />
    </div>
  );
}

/** Dati per la pratica di deposito al RUNTS (art. 48 c. 3 CTS; D.D. Lavoro 249/2026, allegato tecnico § 3). */
function DepositoRunts({ analisi, esercizio }: { analisi: AnalisiRendiconto; esercizio: Esercizio }) {
  const totale = analisi.corrente.colonna.totaleEntrateGestione;
  return (
    <Card className="mt-4 max-w-3xl">
      <CardHeader
        titolo="Deposito al RUNTS"
        descrizione={`Entro il ${formatData(scadenzaDepositoRunts(esercizio.dataFine))}: 180 giorni dalla chiusura dell'esercizio (art. 48 c. 3 CTS)`}
      />
      <dl className="grid gap-x-6 gap-y-2 px-5 pb-3 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Campo «Totale ricavi/entrate»</dt>
        <dd>
          <span className="tabular font-semibold">{valoreCampoTotaleEntrate(totale)}</span>{' '}
          <span className="text-muted-foreground">
            (totale entrate della gestione {formatEuro(totale)}, intero arrotondato all'unità superiore)
          </span>
        </dd>
        <dt className="text-muted-foreground">Anno del bilancio</dt>
        <dd>{esercizio.dataFine.slice(0, 4)} (anno di chiusura dell'esercizio)</dd>
      </dl>
      <p className="px-5 pb-5 text-sm text-muted-foreground">
        Gli allegati vanno caricati in formato PDF/A: il PDF di Terzo Gestionale è un PDF normale, quindi
        convertilo in PDF/A (per esempio con LibreOffice o con il programma di firma) e firmalo digitalmente
        prima del caricamento. Allega anche il verbale di approvazione. Fonte: {FONTI.dd249_2026}.
      </p>
    </Card>
  );
}

function ProceduraGuidata({
  analisi,
  esercizio,
  modello,
  avviso,
}: {
  analisi: AnalisiRendiconto;
  esercizio: Esercizio;
  modello: 'D' | 'E';
  avviso: string | null;
}) {
  const { db, ente } = useApp();
  const a = analisi.ammissibilita;
  const fonte =
    a.entrate.fonte === 'precedente'
      ? `entrate dell'esercizio precedente (${a.entrate.esercizio})`
      : a.entrate.fonte === 'dichiarate'
        ? "entrate dell'esercizio precedente indicate da te"
        : a.entrate.fonte === 'corrente'
          ? `entrate di questo esercizio (${a.entrate.esercizio})`
          : 'nessun dato';
  return (
    <Card className="mb-6">
      <CardHeader
        titolo={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" /> Quale modello puoi usare
          </span>
        }
        descrizione="Calcolato dai tuoi dati: puoi sempre scegliere un modello più dettagliato."
      />
      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-[18rem_1fr]">
        <dl className="h-fit space-y-3 rounded-lg bg-muted/60 p-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Entrate di riferimento</dt>
            <dd className="text-lg font-semibold tabular">{formatEuro(a.entrate.valore ?? 0)}</dd>
            <dd className="text-xs text-muted-foreground">{fonte}</dd>
            <dd className="mt-1">
              <Badge
                tono={
                  a.entrate.affidabilita === 'certa' || a.entrate.affidabilita === 'dichiarata'
                    ? 'entrata'
                    : 'avviso'
                }
              >
                {ETICHETTE_AFFIDABILITA[a.entrate.affidabilita ?? 'mancante']}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">
              <Termine id="personalitaGiuridica">Personalità giuridica</Termine>
            </dt>
            <dd className="font-medium">{ente.personalitaGiuridica ? 'Sì' : 'No'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Esercizio</dt>
            <dd className="font-medium">
              {formatData(esercizio.dataInizio)} – {formatData(esercizio.dataFine)}
            </dd>
          </div>
        </dl>
        <div className="space-y-3">
          {a.valutazioni.map((v) => {
            const scelto = v.modello === modello;
            const selezionabile = v.modello !== 'ORDINARIO';
            return (
              <div
                key={v.modello}
                className={cn(
                  'rounded-lg border p-4 transition',
                  scelto && 'border-primary ring-2 ring-primary/25',
                  !v.ammesso && 'bg-muted/30',
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {v.ammesso ? (
                    <CircleCheck className="size-5 text-entrata" />
                  ) : (
                    <CircleX className="size-5 text-muted-foreground" />
                  )}
                  <span className="font-semibold">{v.nome}</span>
                  {v.modello === a.consigliato && <Badge tono="primario">Consigliato</Badge>}
                  {selezionabile && (
                    <Button
                      size="sm"
                      variant={scelto ? 'default' : 'outline'}
                      className="ml-auto"
                      disabled={esercizio.stato === 'chiuso' && !scelto}
                      onClick={() =>
                        void esegui(() =>
                          aggiornaEsercizio(db, esercizio.id, { modello: v.modello as 'D' | 'E' }).then(
                            () => true,
                          ),
                        )
                      }
                    >
                      {scelto ? 'Selezionato' : 'Usa questo'}
                    </Button>
                  )}
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-10 text-sm text-muted-foreground">
                  {v.motivi.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            );
          })}
          {avviso && (
            <Avviso tono="avviso" icona={AlertTriangle}>
              {avviso}
            </Avviso>
          )}
          {a.avvisi.map((x) => (
            <Avviso key={x} tono="info" icona={Info}>
              {x}
            </Avviso>
          ))}
          <p className="text-xs text-muted-foreground">
            Fonti: {FONTI.cts13}; {FONTI.dm2020}; {FONTI.dm2026}; {FONTI.circ6_2026}. Il programma non
            sostituisce la consulenza di un professionista.
          </p>
        </div>
      </div>
    </Card>
  );
}

function Quadratura({ analisi, esercizio }: { analisi: AnalisiRendiconto; esercizio: Esercizio }) {
  const { db } = useApp();
  const q = analisi.corrente.quadratura;
  return (
    <Card>
      <CardHeader
        titolo={<Termine id="quadratura">Quadratura dei conti</Termine>}
        descrizione="Saldo iniziale + entrate − uscite ± giroconti = saldo finale. Inserisci il saldo dell'estratto conto per verificare che coincida."
      />
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full text-[0.9375rem]">
          <thead className="border-b text-sm text-muted-foreground">
            <tr>
              <th className="py-2 text-left font-medium">Conto</th>
              <th className="py-2 text-right font-medium">Saldo iniziale</th>
              <th className="py-2 text-right font-medium">+ Entrate</th>
              <th className="py-2 text-right font-medium">− Uscite</th>
              <th className="py-2 text-right font-medium">± Giroconti</th>
              <th className="py-2 text-right font-medium">= Saldo finale</th>
              <th className="w-44 py-2 text-right font-medium">Estratto conto</th>
              <th className="py-2 text-center font-medium">Esito</th>
            </tr>
          </thead>
          <tbody className="divide-y tabular">
            {q.saldi.map((s) => (
              <tr key={s.contoId}>
                <td className="py-2.5 font-medium">{s.nome}</td>
                <td className="py-2.5 text-right">{formatEuro(s.saldoIniziale)}</td>
                <td className="py-2.5 text-right text-entrata">{formatEuro(s.entrate)}</td>
                <td className="py-2.5 text-right">{formatEuro(s.uscite)}</td>
                <td className="py-2.5 text-right text-muted-foreground">
                  {formatEuro(s.girocontiIn - s.girocontiOut)}
                </td>
                <td className={cn('py-2.5 text-right font-semibold', s.saldoFinale < 0 && 'text-uscita')}>
                  {formatEuro(s.saldoFinale)}
                </td>
                <td className="py-1.5 pl-3">
                  <ImportoInput
                    aria-label={`Saldo estratto conto ${s.nome}`}
                    valore={s.saldoDichiarato}
                    onValore={() => undefined}
                    onBlur={(e) => {
                      const testo = e.currentTarget.value;
                      void esegui(() =>
                        impostaSaldoDichiarato(
                          db,
                          s.contoId,
                          esercizio.id,
                          testo.trim() ? parseEuro(testo) : null,
                        ).then(() => true),
                      );
                    }}
                    className="h-9"
                  />
                </td>
                <td className="py-2.5 text-center">
                  {s.saldoDichiarato == null ? (
                    <span className="text-sm text-muted-foreground">—</span>
                  ) : s.differenza === 0 ? (
                    <Badge tono="entrata">Quadra</Badge>
                  ) : (
                    <Badge tono="uscita">Diff. {formatEuro(s.differenza)}</Badge>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 font-semibold tabular">
            <tr>
              <td className="py-2.5">Totale</td>
              <td className="py-2.5 text-right">{formatEuro(q.totaleIniziale)}</td>
              <td colSpan={3} />
              <td className="py-2.5 text-right">{formatEuro(q.totaleFinale)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <Avviso
            tono={q.coerenteConAvanzo ? 'entrata' : 'avviso'}
            icona={q.coerenteConAvanzo ? CheckCircle2 : AlertTriangle}
          >
            {q.coerenteConAvanzo
              ? `Saldo iniziale ${formatEuro(q.totaleIniziale)} + avanzo/disavanzo ${formatEuro(analisi.corrente.colonna.avanzoComplessivo)} = saldo finale ${formatEuro(q.totaleFinale)}.`
              : `Differenza di ${formatEuro(q.differenzaAvanzo)} tra saldi e rendiconto: dipende dai movimenti senza categoria.`}
          </Avviso>
          {q.cassaNegativa.length > 0 && (
            <Avviso tono="uscita" icona={AlertTriangle}>
              La cassa contanti è negativa: probabilmente manca un'entrata o un prelievo dalla banca.
            </Avviso>
          )}
        </div>
      </div>
    </Card>
  );
}

function Figurativi({ analisi, esercizio }: { analisi: AnalisiRendiconto; esercizio: Esercizio }) {
  const { db } = useApp();
  const f = analisi.corrente.colonna.figurativi;
  const voci = [
    {
      voce: 'CF1' as const,
      etichetta: 'Costi figurativi da attività di interesse generale',
      aiuto: 'Es. valore delle ore dei volontari, sala ricevuta in comodato gratuito',
    },
    { voce: 'CF2' as const, etichetta: 'Costi figurativi da attività diverse', aiuto: '' },
    {
      voce: 'PF1' as const,
      etichetta: 'Proventi figurativi da attività di interesse generale',
      aiuto: 'Di solito pari ai costi figurativi corrispondenti',
    },
    { voce: 'PF2' as const, etichetta: 'Proventi figurativi da attività diverse', aiuto: '' },
  ];
  return (
    <Card className="max-w-3xl">
      <CardHeader
        titolo={<Termine id="figurativi">Costi e proventi figurativi</Termine>}
        descrizione="Prospetto facoltativo. Questi valori non sono soldi veri e non entrano nel rendiconto per cassa."
      />
      <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
        {voci.map((v) => (
          <label key={v.voce} className="space-y-1.5">
            <span className="text-sm font-medium">{v.etichetta}</span>
            <ImportoInput
              valore={f[v.voce]}
              onValore={() => undefined}
              disabled={esercizio.stato === 'chiuso'}
              onBlur={(e) => {
                const testo = e.currentTarget.value;
                void esegui(() =>
                  salvaFigurativo(db, {
                    esercizioId: esercizio.id,
                    voce: v.voce,
                    importo: parseEuro(testo) ?? 0,
                  }).then(() => true),
                );
              }}
            />
            {v.aiuto && <span className="block text-xs text-muted-foreground">{v.aiuto}</span>}
          </label>
        ))}
      </div>
    </Card>
  );
}

function NoteInCalce({
  esercizio,
  testi,
  analisi,
}: {
  esercizio: Esercizio;
  testi: Record<string, string>;
  analisi: AnalisiRendiconto;
}) {
  const { db } = useApp();
  const test = verificaAttivitaDiverse(analisi.corrente.colonna);
  const [t13, setT13] = React.useState(testi[ETICHETTE_E.annotazione13Titolo] ?? '');
  const [t48, setT48] = React.useState(testi[ETICHETTE_E.rendiconto48Titolo] ?? '');
  const salva = (a: string, b: string) =>
    esegui(() =>
      scriviImpostazione(db, `testiRendiconto:${esercizio.id}`, {
        [ETICHETTE_E.annotazione13Titolo]: a,
        [ETICHETTE_E.rendiconto48Titolo]: b,
      }).then(() => true),
    );
  const proponi = async () => {
    const mov = await elencoMovimenti(db, { esercizioId: esercizio.id });
    const occ = mov.filter((m) => m.voceD === 'EC2' || m.voceD === 'UC2');
    if (!occ.length) {
      toast.info('Nessun movimento nelle voci «raccolte fondi occasionali».');
      return;
    }
    const gruppi = new Map<string, { entrate: number; uscite: number }>();
    for (const m of occ) {
      const chiave = m.descrizione.split(':')[0].trim();
      const g = gruppi.get(chiave) ?? { entrate: 0, uscite: 0 };
      if (latoMovimento(m) === 'entrata') g.entrate += effettoSullaVoce(m);
      else g.uscite += effettoSullaVoce(m);
      gruppi.set(chiave, g);
    }
    const righe = [...gruppi].map(
      ([k, g]) =>
        `• ${k}: entrate ${formatEuro(g.entrate)}, uscite ${formatEuro(g.uscite)}, risultato ${formatEuro(g.entrate - g.uscite)}`,
    );
    const testo = `Raccolte fondi occasionali dell'esercizio ${esercizio.nome}:\n${righe.join('\n')}\n\n[Descrivi brevemente ciascuna iniziativa: data, luogo, finalità.]`;
    setT48(testo);
    await salva(t13, testo);
  };
  return (
    <Card className="max-w-3xl">
      <CardHeader
        titolo="Sezioni in calce al rendiconto"
        descrizione="Il testo ufficiale viene stampato sempre; qui puoi aggiungere le informazioni del tuo ente."
      />
      <div className="space-y-5 px-5 pb-5">
        <div className="space-y-2">
          <div className="text-sm font-medium">{ETICHETTE_E.annotazione13Titolo}</div>
          <p className="text-sm text-muted-foreground">{ETICHETTE_E.annotazione13Testo}</p>
          {test && (
            <div className="flex items-start justify-between gap-3 rounded-lg border p-3 text-sm">
              <span>
                Test del DM 107/2021: ricavi delle attività diverse {formatEuro(test.ricavi)} ={' '}
                {formatQuota(test.quotaEntrate)} delle entrate (limite 30%) e {formatQuota(test.quotaCosti)}{' '}
                dei costi con i figurativi (limite 66%).{' '}
                <strong className={test.secondarie ? 'text-entrata' : 'text-uscita'}>
                  {test.secondarie ? 'Attività secondarie.' : 'Limiti superati.'}
                </strong>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={esercizio.stato === 'chiuso'}
                onClick={() => {
                  const testo = testoAnnotazioneAttivitaDiverse(test, formatEuro);
                  setT13(testo);
                  void salva(testo, t48);
                }}
              >
                <Sparkles /> Proponi
              </Button>
            </div>
          )}
          <Textarea
            value={t13}
            onChange={(e) => setT13(e.target.value)}
            onBlur={() => void salva(t13, t48)}
            placeholder="Es. L'ente non svolge attività diverse."
            disabled={esercizio.stato === 'chiuso'}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium">{ETICHETTE_E.rendiconto48Titolo}</div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void proponi()}
              disabled={esercizio.stato === 'chiuso'}
            >
              <Sparkles /> Proponi dai movimenti
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{ETICHETTE_E.rendiconto48Testo}</p>
          <Textarea
            value={t48}
            onChange={(e) => setT48(e.target.value)}
            onBlur={() => void salva(t13, t48)}
            className="min-h-40"
            disabled={esercizio.stato === 'chiuso'}
          />
        </div>
      </div>
    </Card>
  );
}

function DettaglioVoce({
  voce,
  esercizioId,
  onChiudi,
}: {
  voce: Riga | null;
  esercizioId: number;
  onChiudi: () => void;
}) {
  const azioni = useAzioni();
  const { dati } = useDati(
    async (db) =>
      voce?.voci
        ? (await elencoMovimenti(db, { esercizioId })).filter((m) => m.voceD && voce.voci!.includes(m.voceD))
        : [],
    [voce?.etichetta, esercizioId],
  );
  const totale = (dati ?? []).reduce((t, m: MovimentoEsteso) => t + effettoSullaVoce(m), 0);
  return (
    <Dialog open={!!voce} onOpenChange={(v) => !v && onChiudi()}>
      <DialogContent
        titolo={voce?.etichetta ?? ''}
        descrizione={`${dati?.length ?? 0} movimenti · totale ${formatEuro(totale)}`}
        larghezza="max-w-2xl"
      >
        {dati && dati.length === 0 && (
          <p className="py-6 text-center text-muted-foreground">Nessun movimento in questa voce.</p>
        )}
        <ul className="divide-y">
          {dati?.map((m) => (
            <li key={m.id}>
              <button
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-accent"
                onClick={() => {
                  onChiudi();
                  azioni.modificaMovimento(m.id);
                }}
              >
                <IconaCategoria nome={m.categoriaIcona} tipo={m.tipo} dimensione="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.descrizione}</span>
                  <span className="block text-sm text-muted-foreground">
                    {formatData(m.data)} · {m.categoriaNome}
                    {m.storno && ' · storno'}
                  </span>
                </span>
                <span className={cn('font-medium tabular', m.tipo === 'entrata' && 'text-entrata')}>
                  {formatEuro(effettoSullaVoce(m))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
