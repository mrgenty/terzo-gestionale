// SPDX-License-Identifier: EUPL-1.2
/** Import da Excel/CSV con anteprima, abbinamento guidato delle colonne e segnalazione degli errori. */
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  TriangleAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { abbinaColonne, campiPer, validaMovimenti, validaSoci, type TipoImport } from '@/domain/importazione';
import { formatData } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { elencoCategorie, elencoConti, elencoEsercizi } from '@/data/repo/ente';
import { elencoSoci } from '@/data/repo/soci';
import { elencoMovimenti } from '@/data/repo/movimenti';
import { importaMovimenti, importaSoci } from '@/data/repo/privacyImport';
import { leggiFoglio, esportaTabella } from '@/lib/excel';
import { salvaXlsx } from '@/lib/salva';
import { piattaforma } from '@/platform';
import { Button } from '@/ui/button';
import { Avviso, Badge, Card, CardHeader, PageHeader, Tabs, TabsList, TabsTrigger } from '@/ui/misc';
import { Checkbox, Select } from '@/ui/form';
import { cn } from '@/ui/cn';
import { esegui, messaggioErrore, useApp, useDati } from '@/app/stato';
import { DIMENSIONE_MASSIMA_FOGLIO } from '@/lib/limitiFile';

interface Foglio {
  nome: string;
  intestazioni: string[];
  righe: unknown[][];
}

const MODELLI: Record<TipoImport, { intestazioni: string[]; esempio: (string | number)[][] }> = {
  soci: {
    intestazioni: [
      'Tessera',
      'Cognome',
      'Nome',
      'Codice fiscale',
      'Data di nascita',
      'Luogo di nascita',
      'Indirizzo',
      'CAP',
      'Comune',
      'Provincia',
      'Email',
      'Telefono',
      'Data ammissione',
    ],
    esempio: [
      [
        1,
        'Rossi',
        'Mario',
        'RSSMRA80A01H501U',
        '01/01/1980',
        'Roma',
        'Via Roma 1',
        '00100',
        'Roma',
        'RM',
        'mario@esempio.it',
        '333 1234567',
        '15/03/2020',
      ],
    ],
  },
  movimenti: {
    intestazioni: ['Data', 'Descrizione', 'Entrate', 'Uscite', 'Categoria', 'Conto', 'Controparte'],
    esempio: [
      [
        '05/01/2026',
        'Affitto sede gennaio',
        '',
        '450,00',
        'Affitto sede',
        'Conto corrente',
        'Immobiliare Rossi',
      ],
      ['10/01/2026', 'Quota Mario Rossi', '30,00', '', 'Quote associative', 'Cassa contanti', 'Mario Rossi'],
    ],
  },
};

export function Importa() {
  const { db } = useApp();
  const [params] = useSearchParams();
  const [tipo, setTipo] = React.useState<TipoImport>((params.get('tipo') as TipoImport) || 'movimenti');
  const [foglio, setFoglio] = React.useState<Foglio | null>(null);
  const [mappa, setMappa] = React.useState<Record<string, number>>({});
  const [contoPred, setContoPred] = React.useState<number | null>(null);
  const [importando, setImportando] = React.useState(false);
  const { dati: ctx } = useDati(async (d) => ({
    categorie: await elencoCategorie(d),
    conti: await elencoConti(d),
    esercizi: await elencoEsercizi(d),
    soci: await elencoSoci(d),
    movimenti: await elencoMovimenti(d),
  }));
  React.useEffect(() => {
    if (!contoPred && ctx?.conti.length)
      setContoPred((ctx.conti.find((c) => c.tipo !== 'cassa') ?? ctx.conti[0]).id);
  }, [ctx, contoPred]);

  const campi = campiPer(tipo);
  const carica = async () => {
    const f = await esegui(() =>
      piattaforma.apriFile({
        nome: 'Fogli di calcolo',
        estensioni: ['xlsx', 'csv', 'txt'],
        maxByte: DIMENSIONE_MASSIMA_FOGLIO,
      }),
    );
    if (!f) return;
    try {
      const l = await leggiFoglio(f.nome, f.bytes);
      setFoglio({ nome: f.nome, ...l });
      setMappa(abbinaColonne(l.intestazioni, campi));
    } catch (e) {
      toast.error(messaggioErrore(e));
    }
  };

  const esito = React.useMemo(() => {
    if (!foglio || !ctx) return null;
    if (tipo === 'soci') {
      return validaSoci(foglio.righe, mappa, {
        tessereEsistenti: new Set(ctx.soci.map((s) => s.numeroTessera).filter((n): n is number => n != null)),
        cfEsistenti: new Set(ctx.soci.map((s) => s.persona.codiceFiscale).filter((c): c is string => !!c)),
      });
    }
    return validaMovimenti(foglio.righe, mappa, {
      categorie: ctx.categorie,
      conti: ctx.conti,
      contoPredefinitoId: contoPred ?? 0,
      esercizi: ctx.esercizi,
      esistenti: ctx.movimenti.filter((m) => m.tipo !== 'giroconto'),
    });
  }, [foglio, ctx, mappa, tipo, contoPred]);
  const [saltaDuplicati, setSaltaDuplicati] = React.useState(true);
  const daImportare = (esito?.valide ?? []).filter(
    (v) => !(saltaDuplicati && 'duplicato' in v && v.duplicato),
  );
  const nDuplicati = (esito?.valide ?? []).filter((v) => 'duplicato' in v && v.duplicato).length;

  const mancanti = campi.filter((c) => c.obbligatorio && !(mappa[c.chiave] >= 0));
  const importoMancante =
    tipo === 'movimenti' && !(mappa.importo >= 0) && !(mappa.entrata >= 0) && !(mappa.uscita >= 0);
  const pronto = esito && daImportare.length > 0 && !mancanti.length && !importoMancante;

  const importa = async () => {
    if (!esito) return;
    setImportando(true);
    const n = await esegui(() =>
      tipo === 'soci'
        ? importaSoci(db, esito.valide as Parameters<typeof importaSoci>[1])
        : importaMovimenti(db, daImportare as Parameters<typeof importaMovimenti>[1]),
    );
    setImportando(false);
    if (n) {
      toast.success(`${n} ${tipo === 'soci' ? 'soci importati' : 'movimenti importati'}`, {
        description: esito.errori.length
          ? `${esito.errori.length} righe con errori non sono state importate.`
          : undefined,
      });
      setFoglio(null);
    }
  };

  const scaricaModello = async () => {
    const m = MODELLI[tipo];
    const bytes = await esportaTabella(
      tipo === 'soci' ? 'Soci' : 'Movimenti',
      m.intestazioni.map((t, i) => ({ titolo: t, valore: (r: (string | number)[]) => r[i] })),
      m.esempio,
    );
    await salvaXlsx(`Modello import ${tipo}`, bytes);
  };

  return (
    <div className="max-w-6xl">
      <PageHeader
        titolo="Importa da Excel o CSV"
        descrizione="Porta in Terzo Gestionale i soci e i movimenti che tenevi in un foglio di calcolo"
      />
      <Tabs
        value={tipo}
        onValueChange={(v) => {
          setTipo(v as TipoImport);
          setFoglio(null);
        }}
        className="mb-5"
      >
        <TabsList>
          <TabsTrigger value="movimenti">Movimenti di prima nota</TabsTrigger>
          <TabsTrigger value="soci">Soci</TabsTrigger>
        </TabsList>
      </Tabs>

      {!foglio ? (
        <Card className="p-8">
          <div className="mx-auto flex max-w-xl flex-col items-center text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <FileSpreadsheet className="size-6" />
            </div>
            <h2 className="mt-4 text-lg font-semibold">Scegli il file da importare</h2>
            <p className="mt-1 text-muted-foreground">
              Va bene un file Excel (.xlsx) o CSV. La prima riga deve contenere i titoli delle colonne: ti
              aiuterò ad abbinarle. Nulla viene salvato finché non confermi.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button onClick={() => void carica()} size="lg">
                <Upload /> Scegli file…
              </Button>
              <Button variant="outline" size="lg" onClick={() => void scaricaModello()}>
                <Download /> Scarica un modello
              </Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">
              Colonne riconosciute: {campi.map((c) => c.etichetta).join(', ')}.
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-5">
          <Card>
            <CardHeader
              titolo={`1. Abbina le colonne di «${foglio.nome}»`}
              descrizione={`${foglio.righe.length} righe trovate. Ho già abbinato quelle che ho riconosciuto: controlla e correggi se serve.`}
              azioni={
                <Button variant="ghost" size="sm" onClick={() => setFoglio(null)}>
                  <ArrowLeft /> Cambia file
                </Button>
              }
            />
            <div className="grid gap-3 px-5 pb-5 sm:grid-cols-2 lg:grid-cols-3">
              {campi.map((c) => (
                <div key={c.chiave} className="space-y-1">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    {c.etichetta} {c.obbligatorio && <span className="text-uscita">*</span>}
                  </div>
                  <Select
                    aria-label={c.etichetta}
                    valore={String(mappa[c.chiave] ?? -1)}
                    onValore={(v) => setMappa({ ...mappa, [c.chiave]: Number(v) })}
                    opzioni={[
                      { valore: '-1', etichetta: '— non importare —' },
                      ...foglio.intestazioni.map((h, i) => ({
                        valore: String(i),
                        etichetta: h || `Colonna ${i + 1}`,
                      })),
                    ]}
                  />
                  {c.aiuto && <p className="text-xs text-muted-foreground">{c.aiuto}</p>}
                </div>
              ))}
              {tipo === 'movimenti' && (
                <div className="space-y-1">
                  <div className="text-sm font-medium">Conto se non indicato</div>
                  <Select
                    aria-label="Conto predefinito"
                    valore={contoPred ? String(contoPred) : undefined}
                    onValore={(v) => setContoPred(Number(v))}
                    opzioni={(ctx?.conti ?? []).map((c) => ({ valore: String(c.id), etichetta: c.nome }))}
                  />
                </div>
              )}
            </div>
            {(mancanti.length > 0 || importoMancante) && (
              <Avviso tono="uscita" className="mx-5 mb-5" icona={XCircle}>
                Abbina le colonne obbligatorie:{' '}
                {[
                  ...mancanti.map((c) => c.etichetta),
                  ...(importoMancante ? ['Importo (oppure Entrate/Uscite)'] : []),
                ].join(', ')}
                .
              </Avviso>
            )}
          </Card>

          {esito && (
            <Card>
              <CardHeader
                titolo="2. Controlla l'anteprima"
                descrizione={
                  <span className="flex flex-wrap gap-2">
                    <Badge tono="entrata">
                      <CheckCircle2 /> {esito.valide.length} righe pronte
                    </Badge>
                    {nDuplicati > 0 && (
                      <label className="flex items-center gap-1.5 text-sm">
                        <Checkbox checked={saltaDuplicati} onCheckedChange={(v) => setSaltaDuplicati(!!v)} />
                        Salta {nDuplicati} righe già registrate
                      </label>
                    )}
                    {esito.errori.length > 0 && (
                      <Badge tono="uscita">
                        <XCircle /> {esito.errori.length} righe con errori (non verranno importate)
                      </Badge>
                    )}
                  </span>
                }
                azioni={
                  <Button onClick={() => void importa()} disabled={!pronto} caricamento={importando}>
                    Importa {daImportare.length} {tipo === 'soci' ? 'soci' : 'movimenti'}
                  </Button>
                }
              />
              <div className="max-h-[28rem] overflow-auto border-t">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Riga</th>
                      {tipo === 'soci' ? (
                        <>
                          <th className="px-3 py-2 text-left font-medium">Tessera</th>
                          <th className="px-3 py-2 text-left font-medium">Cognome e nome</th>
                          <th className="px-3 py-2 text-left font-medium">Codice fiscale</th>
                          <th className="px-3 py-2 text-left font-medium">Ammissione</th>
                        </>
                      ) : (
                        <>
                          <th className="px-3 py-2 text-left font-medium">Data</th>
                          <th className="px-3 py-2 text-left font-medium">Descrizione</th>
                          <th className="px-3 py-2 text-right font-medium">Importo</th>
                          <th className="px-3 py-2 text-left font-medium">Categoria</th>
                        </>
                      )}
                      <th className="px-3 py-2 text-left font-medium">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {[
                      ...esito.errori.map((e) => ({ riga: e.riga, errore: e.messaggi.join('; '), v: null })),
                      ...esito.valide.map((v) => ({ riga: v.riga, errore: null, v })),
                    ]
                      .sort((a, b) => a.riga - b.riga)
                      .slice(0, 500)
                      .map((r) => (
                        <tr key={r.riga} className={cn(r.errore && 'bg-uscita-soft/60')}>
                          <td className="px-3 py-1.5 tabular text-muted-foreground">{r.riga}</td>
                          {r.v && 'cognome' in r.v ? (
                            <>
                              <td className="px-3 py-1.5 tabular">
                                {r.v.numeroTessera ?? (r.v.dataAmmissione ? 'auto' : '—')}
                              </td>
                              <td className="px-3 py-1.5">
                                {r.v.cognome} {r.v.nome}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-xs">{r.v.codiceFiscale}</td>
                              <td className="px-3 py-1.5 tabular">
                                {formatData(r.v.dataAmmissione) || 'in attesa'}
                              </td>
                            </>
                          ) : r.v && 'importo' in r.v ? (
                            <>
                              <td className="px-3 py-1.5 tabular">{formatData(r.v.data)}</td>
                              <td className="px-3 py-1.5">{r.v.descrizione}</td>
                              <td
                                className={cn(
                                  'px-3 py-1.5 text-right tabular',
                                  r.v.tipo === 'entrata' && 'text-entrata',
                                )}
                              >
                                {r.v.tipo === 'entrata' ? '+' : '−'}
                                {formatEuro(r.v.importo)}
                              </td>
                              <td className="px-3 py-1.5">
                                {ctx?.categorie.find(
                                  (c) => c.id === (r.v as { categoriaId: number | null }).categoriaId,
                                )?.nome ?? <span className="text-avviso">da assegnare</span>}
                              </td>
                            </>
                          ) : (
                            <td colSpan={4} className="px-3 py-1.5 font-medium text-uscita">
                              <XCircle className="mr-1 inline size-4" /> {r.errore}
                            </td>
                          )}
                          <td className="px-3 py-1.5 text-xs text-avviso">
                            {r.v?.avvisi.length ? (
                              <>
                                <TriangleAlert className="mr-1 inline size-3.5" />
                                {r.v.avvisi.join('; ')}
                              </>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
