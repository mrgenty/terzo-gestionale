// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  ChevronRight,
  CircleAlert,
  FileChartColumn,
  ShieldAlert,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { analizzaRendiconto, andamentoMensile } from '@/data/repo/rendiconti';
import { elencoSoci, situazioneQuoteEsercizio } from '@/data/repo/soci';
import { elencoVolontari } from '@/data/repo/registri';
import { scadenzario } from '@/data/repo/scadenzario';
import { elencoMovimenti } from '@/data/repo/movimenti';
import { IconaCategoria } from '@/ui/icona';
import { verificaAssicurazioni } from '@/domain/volontari';
import { prossimeScadenze, urgenza } from '@/domain/scadenze';
import { morosi } from '@/domain/soci';
import {
  aggiungiGiorni,
  aggiungiMesi,
  formatData,
  MESI_BREVI,
  oggiISO,
  differenzaGiorni,
} from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { Button } from '@/ui/button';
import { Card, CardHeader, Badge, SkeletonPagina, Termine } from '@/ui/misc';
import { cn } from '@/ui/cn';
import { useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';

function CardLink({
  to,
  children,
  className,
  etichetta,
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
  etichetta: string;
}) {
  return (
    <Link
      to={to}
      aria-label={etichetta}
      className={cn(
        'group block rounded-xl border bg-card p-5 shadow-[0_1px_2px_rgba(60,40,20,0.04)] transition hover:border-primary/40 hover:shadow-md',
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Home() {
  const { esercizio, ente } = useApp();
  const azioni = useAzioni();
  const nav = useNavigate();
  const oggi = oggiISO();
  const { dati } = useDati(
    async (db) => {
      const [analisi, mesi, soci, quote, volontari, scad, ultimi] = await Promise.all([
        analizzaRendiconto(db, esercizio.id),
        andamentoMensile(db, esercizio.id),
        elencoSoci(db),
        situazioneQuoteEsercizio(db, esercizio.id, oggi),
        elencoVolontari(db),
        scadenzario(db),
        elencoMovimenti(db, { esercizioId: esercizio.id }).then((m) => m.slice(0, 4)),
      ]);
      return { analisi, mesi, soci, quote, volontari, scad, ultimi };
    },
    [esercizio.id],
  );
  if (!dati) return <SkeletonPagina />;
  const { analisi, mesi, soci, quote, volontari, scad, ultimi } = dati;
  const c = analisi.corrente.colonna;
  const q = analisi.corrente.quadratura;
  const entrate = c.totaleEntrateGestione + c.totaleDisinvestimenti;
  const uscite = c.totaleUsciteGestione + c.totaleInvestimenti + c.imposte + c.impostePatrimoniali;
  const sociAttivi = soci.filter((s) => s.stato === 'attivo').length;
  const inAttesa = soci.filter((s) => s.stato === 'in_attesa').length;
  const nMorosi = morosi(quote).length;
  const senzaAss = verificaAssicurazioni(volontari, oggi, aggiungiGiorni(oggi, 30));
  const nonCat = analisi.corrente.aggregazione.nonCategorizzati.length;
  const prossime = prossimeScadenze(scad, oggi, 3);
  const consigliato = analisi.ammissibilita.consigliato;
  const datoIncerto = !['certa', 'dichiarata'].includes(
    analisi.ammissibilita.entrate.affidabilita ?? 'mancante',
  );

  // mesi dell'esercizio, anche senza movimenti
  const serie: { mese: string; entrate: number; uscite: number }[] = [];
  let d = esercizio.dataInizio;
  for (let i = 0; i < 12; i++) {
    const k = d.slice(0, 7);
    const m = mesi.find((x) => x.mese === k);
    serie.push({
      mese: MESI_BREVI[Number(d.slice(5, 7)) - 1],
      entrate: (m?.entrate ?? 0) / 100,
      uscite: (m?.uscite ?? 0) / 100,
    });
    d = aggiungiMesi(d, 1);
  }

  const avvisi = [
    nonCat > 0 && {
      icona: CircleAlert,
      testo: `${nonCat} movimenti senza categoria`,
      dettaglio: 'Servono per il rendiconto',
      to: '/prima-nota?filtro=senza-categoria',
    },
    senzaAss.length > 0 && {
      icona: ShieldAlert,
      testo: `${senzaAss.length} volontari senza assicurazione valida`,
      dettaglio:
        senzaAss
          .slice(0, 2)
          .map((x) => x.volontario.nominativo)
          .join(', ') + (senzaAss.length > 2 ? '…' : ''),
      to: '/volontari?filtro=assicurazione',
    },
    inAttesa > 0 && {
      icona: Users,
      testo: `${inAttesa} domande di ammissione da deliberare`,
      dettaglio: 'Libro soci',
      to: '/soci?filtro=attesa',
    },
    q.cassaNegativa.length > 0 && {
      icona: AlertTriangle,
      testo: 'La cassa contanti risulta negativa',
      dettaglio: 'Controlla i movimenti in contanti',
      to: '/prima-nota',
    },
  ].filter(Boolean) as { icona: typeof CircleAlert; testo: string; dettaglio: string; to: string }[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-muted-foreground">
            {new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }).format(
              new Date(),
            )}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">{ente.denominazione}</h1>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => azioni.nuovoMovimento('entrata')}
            disabled={esercizio.stato === 'chiuso'}
          >
            <ArrowDownLeft className="text-entrata" /> Entrata
          </Button>
          <Button
            size="default"
            onClick={() => azioni.nuovoMovimento('uscita')}
            disabled={esercizio.stato === 'chiuso'}
            data-testid="home-uscita"
          >
            <ArrowUpRight /> Registra una spesa
          </Button>
        </div>
      </div>

      {/* indicatore del modello di rendiconto */}
      <Link
        to="/rendiconti"
        className="flex items-center gap-4 rounded-xl border border-primary/25 bg-primary-soft/60 px-5 py-4 transition hover:border-primary/50"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Sparkles className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {datoIncerto && <>Stima da confermare: </>}
            {consigliato === 'E' ? (
              <>
                Il tuo ente può usare il <Termine id="modelloE">Modello E</Termine>, il rendiconto più
                semplice
              </>
            ) : consigliato === 'D' ? (
              <>
                Il tuo ente può usare il <Termine id="modelloD">Modello D</Termine> (rendiconto per cassa)
              </>
            ) : (
              <>Il tuo ente deve redigere il bilancio ordinario (Modelli A, B, C)</>
            )}
          </span>
          <span className="block text-sm text-muted-foreground">
            Esercizio {esercizio.nome} · entrate di riferimento{' '}
            {formatEuro(analisi.ammissibilita.entrate.valore ?? 0)}
            {analisi.ammissibilita.entrate.esercizio ? ` (${analisi.ammissibilita.entrate.esercizio})` : ''}
          </span>
        </span>
        <ChevronRight className="size-5 text-primary" />
      </Link>

      <div className="grid gap-4 lg:grid-cols-3">
        <CardLink to="/prima-nota" etichetta="Saldo totale, vai alla prima nota" className="lg:row-span-2">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Wallet className="size-4" /> Saldo totale
          </div>
          <div className="mt-1 text-3xl font-semibold tracking-tight tabular">
            {formatEuro(q.totaleFinale)}
          </div>
          <ul className="mt-4 space-y-2.5">
            {q.saldi.map((s) => (
              <li key={s.contoId} className="flex items-center justify-between gap-3 text-[0.9375rem]">
                <span className="truncate text-muted-foreground">{s.nome}</span>
                <span className={cn('font-medium tabular', s.saldoFinale < 0 && 'text-uscita')}>
                  {formatEuro(s.saldoFinale)}
                </span>
              </li>
            ))}
          </ul>
          {ultimi.length > 0 && (
            <div className="mt-6 border-t pt-4">
              <div className="mb-2 text-sm text-muted-foreground">Ultimi movimenti</div>
              <ul className="space-y-2.5">
                {ultimi.map((m) => (
                  <li key={m.id} className="flex items-center gap-2.5 text-sm">
                    <IconaCategoria
                      nome={m.tipo === 'giroconto' ? null : m.categoriaIcona}
                      tipo={m.tipo}
                      dimensione="sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{m.descrizione}</span>
                      <span className="block text-xs text-muted-foreground">{formatData(m.data)}</span>
                    </span>
                    <span
                      className={cn(
                        'whitespace-nowrap font-medium tabular',
                        m.tipo === 'entrata' && 'text-entrata',
                        m.tipo === 'giroconto' && 'text-muted-foreground',
                      )}
                    >
                      {m.tipo === 'entrata' ? '+' : m.tipo === 'uscita' ? '−' : ''}
                      {formatEuro(m.importo)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardLink>

        <CardLink to="/prima-nota" etichetta="Entrate e uscite dell'anno" className="lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-sm text-muted-foreground">Entrate {esercizio.nome}</div>
              <div className="text-2xl font-semibold text-entrata tabular">{formatEuro(entrate)}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Uscite {esercizio.nome}</div>
              <div className="text-2xl font-semibold tabular">{formatEuro(uscite)}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">
                <Termine id="avanzo">Avanzo/disavanzo</Termine>
              </div>
              <div
                className={cn(
                  'text-2xl font-semibold tabular',
                  entrate - uscite < 0 ? 'text-uscita' : 'text-foreground',
                )}
              >
                {formatEuro(entrate - uscite)}
              </div>
            </div>
          </div>
          <div className="mt-4 h-36" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={serie} margin={{ top: 4, right: 4, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="gE" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--entrata)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--entrata)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gU" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="mese"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  stroke="var(--muted-foreground)"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
                />
                <RTooltip
                  contentStyle={{
                    background: 'var(--popover)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    color: 'var(--foreground)',
                  }}
                  formatter={(v: number, n: string) => [
                    formatEuro(Math.round(v * 100)),
                    n === 'entrate' ? 'Entrate' : 'Uscite',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="entrate"
                  stroke="var(--entrata)"
                  strokeWidth={2}
                  fill="url(#gE)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="uscite"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  fill="url(#gU)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-entrata" /> Entrate
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-primary" /> Uscite
            </span>
          </div>
        </CardLink>

        <CardLink to="/soci" etichetta="Soci attivi, vai al libro soci">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Users className="size-4" /> Soci attivi
          </div>
          <div className="mt-1 text-3xl font-semibold tabular">{sociAttivi}</div>
          <div className="mt-2 text-sm text-muted-foreground">
            {inAttesa ? `${inAttesa} in attesa di ammissione` : 'Nessuna domanda in attesa'}
          </div>
        </CardLink>
        <CardLink to="/quote?filtro=morosi" etichetta="Soci morosi, vai alle quote">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <BadgeCheck className="size-4" /> <Termine id="morosi">Morosi</Termine> {esercizio.nome}
          </div>
          <div className={cn('mt-1 text-3xl font-semibold tabular', nMorosi > 0 && 'text-uscita')}>
            {nMorosi}
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            {quote.filter((x) => x.stato === 'pagata').length} quote pagate su {quote.length}
          </div>
        </CardLink>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            titolo="Prossime scadenze"
            azioni={
              <Button variant="ghost" size="sm" onClick={() => nav('/scadenze')}>
                Tutte <ChevronRight />
              </Button>
            }
          />
          <ul className="divide-y px-2 pb-2">
            {prossime.length === 0 && (
              <li className="px-3 py-6 text-center text-muted-foreground">Nessuna scadenza in arrivo.</li>
            )}
            {prossime.map((s) => {
              const u = urgenza(s.data, oggi);
              const g = differenzaGiorni(oggi, s.data);
              return (
                <li key={s.chiave ?? s.id}>
                  <Link
                    to="/scadenze"
                    className="flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-accent/60"
                  >
                    <span
                      className={cn(
                        'flex size-10 shrink-0 flex-col items-center justify-center rounded-lg text-xs leading-tight',
                        u === 'scaduta'
                          ? 'bg-uscita-soft text-uscita'
                          : u === 'imminente'
                            ? 'bg-avviso-soft text-avviso'
                            : 'bg-muted text-muted-foreground',
                      )}
                    >
                      <span className="text-base font-semibold">{s.data.slice(8, 10)}</span>
                      {MESI_BREVI[Number(s.data.slice(5, 7)) - 1]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.titolo}</span>
                      <span className="block text-sm text-muted-foreground">{formatData(s.data)}</span>
                    </span>
                    <Badge tono={u === 'scaduta' ? 'uscita' : u === 'imminente' ? 'avviso' : 'neutro'}>
                      {g < 0 ? `scaduta da ${-g} gg` : g === 0 ? 'oggi' : `tra ${g} gg`}
                    </Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <CardHeader
            titolo="Da sistemare"
            descrizione={avvisi.length ? 'Fai clic per risolvere' : undefined}
          />
          <ul className="space-y-1 px-2 pb-2">
            {avvisi.length === 0 && (
              <li className="flex items-center gap-3 px-3 py-6 text-muted-foreground">
                <BadgeCheck className="size-5 text-entrata" /> Tutto in ordine!
              </li>
            )}
            {avvisi.map((a) => (
              <li key={a.testo}>
                <Link to={a.to} className="flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-accent/60">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-avviso-soft text-avviso">
                    <a.icona className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{a.testo}</span>
                    <span className="block truncate text-sm text-muted-foreground">{a.dettaglio}</span>
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/rendiconti"
                className="flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-accent/60"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <FileChartColumn className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">Pronto per l'approvazione?</span>
                  <span className="block text-sm text-muted-foreground">
                    {analisi.checklist.filter((x) => x.ok).length} controlli superati su{' '}
                    {analisi.checklist.length}
                  </span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
