// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { chiudiEsercizioVerificato, controlliChiusura, type Controllo } from '@/data/repo/controlli';
import { formatData, oggiISO } from '@/domain/date';
import { Button } from '@/ui/button';
import { Avviso, Badge, Card, CardHeader, PageHeader, SkeletonPagina } from '@/ui/misc';
import { Checkbox } from '@/ui/form';
import { Conferma } from '@/ui/overlay';
import { esegui, useApp, useDati } from '@/app/stato';

function Icona({ g }: { g: Controllo['gravita'] }) {
  if (g === 'ok')
    return <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-entrata" aria-label="Superato" />;
  if (g === 'bloccante')
    return <XCircle className="mt-0.5 size-5 shrink-0 text-uscita" aria-label="Bloccante" />;
  return <AlertTriangle className="mt-0.5 size-5 shrink-0 text-avviso" aria-label="Avviso" />;
}

export function Chiusura() {
  const { db, esercizio } = useApp();
  const oggi = oggiISO();
  const { dati, ricarica } = useDati((d) => controlliChiusura(d, esercizio.id, oggi), [esercizio.id]);
  const [conferma, setConferma] = React.useState(false);
  const [presaVisione, setPresaVisione] = React.useState(false);
  React.useEffect(() => setPresaVisione(false), [esercizio.id]);
  if (!dati) return <SkeletonPagina />;
  const anticipata = oggi <= esercizio.dataFine;
  const puoChiudere = !dati.esercizioChiuso && dati.bloccanti === 0 && (dati.avvisi === 0 || presaVisione);

  return (
    <div>
      <PageHeader
        titolo={`Chiusura dell'esercizio ${esercizio.nome}`}
        descrizione="Verifica guidata di registrazioni, quadrature, quote, documenti, raccolte fondi e 5 per mille prima di chiudere"
        icona={ClipboardCheck}
        azioni={
          <Button variant="outline" onClick={ricarica}>
            <RefreshCw /> Ricontrolla
          </Button>
        }
      />
      {dati.esercizioChiuso ? (
        <Avviso tono="info" icona={Lock} className="mb-4" titolo="Esercizio già chiuso">
          I controlli restano consultabili. Per correggere qualcosa riapri l'esercizio dalla pagina
          Rendiconti.
        </Avviso>
      ) : (
        <div className="mb-6 grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <div className="text-sm text-muted-foreground">Anomalie bloccanti</div>
            <div
              className={
                dati.bloccanti ? 'text-2xl font-semibold text-uscita' : 'text-2xl font-semibold text-entrata'
              }
            >
              {dati.bloccanti}
            </div>
            <div className="text-sm text-muted-foreground">
              {dati.bloccanti ? 'Vanno risolte prima di chiudere' : 'Nessuna'}
            </div>
          </Card>
          <Card className="p-5">
            <div className="text-sm text-muted-foreground">Avvisi</div>
            <div className="text-2xl font-semibold text-avviso">{dati.avvisi}</div>
            <div className="text-sm text-muted-foreground">Da valutare, non impediscono la chiusura</div>
          </Card>
          <Card className="p-5">
            <div className="text-sm text-muted-foreground">Periodo</div>
            <div className="text-lg font-semibold">
              {formatData(esercizio.dataInizio)} – {formatData(esercizio.dataFine)}
            </div>
            {anticipata && <div className="text-sm text-avviso">L'esercizio non è ancora terminato</div>}
          </Card>
        </div>
      )}
      <div className="space-y-4" data-testid="controlli-chiusura">
        {dati.sezioni.map((s) => {
          const b = s.controlli.filter((c) => c.gravita === 'bloccante').length;
          const a = s.controlli.filter((c) => c.gravita === 'avviso').length;
          return (
            <Card key={s.chiave}>
              <CardHeader
                titolo={s.titolo}
                descrizione={s.descrizione}
                azioni={
                  b ? (
                    <Badge tono="uscita">
                      {b} {b === 1 ? 'bloccante' : 'bloccanti'}
                    </Badge>
                  ) : a ? (
                    <Badge tono="avviso">
                      {a} {a === 1 ? 'avviso' : 'avvisi'}
                    </Badge>
                  ) : (
                    <Badge tono="entrata">Tutto a posto</Badge>
                  )
                }
              />
              <ul className="divide-y px-5 pb-2">
                {s.controlli.map((c, i) => (
                  <li key={`${c.chiave}-${i}`} className="flex items-start gap-3 py-3">
                    <Icona g={c.gravita} />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{c.messaggio}</div>
                      {c.dettaglio && <div className="text-sm text-muted-foreground">{c.dettaglio}</div>}
                    </div>
                    {c.link && c.gravita !== 'ok' && (
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={c.link}>
                          Sistema <ArrowRight />
                        </Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      {!dati.esercizioChiuso && (
        <Card className="mt-6 p-5">
          {dati.avvisi > 0 && dati.bloccanti === 0 && (
            <label className="mb-4 flex items-start gap-2">
              <Checkbox
                checked={presaVisione}
                onCheckedChange={(v) => setPresaVisione(v === true)}
                className="mt-0.5"
              />
              <span>Ho letto gli avvisi e voglio chiudere comunque l'esercizio.</span>
            </label>
          )}
          <Button disabled={!puoChiudere} onClick={() => setConferma(true)}>
            <Lock /> Chiudi l'esercizio {esercizio.nome}
          </Button>
          {dati.bloccanti > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">Risolvi prima le anomalie bloccanti.</p>
          )}
        </Card>
      )}
      <Conferma
        aperto={conferma}
        onAperto={setConferma}
        titolo={`Chiudere l'esercizio ${esercizio.nome}?`}
        descrizione="I movimenti diventeranno in sola lettura e i saldi finali verranno riportati come saldi iniziali dell'esercizio successivo. Il rendiconto diventerà definitivo. Potrai riaprirlo in caso di errori."
        testoConferma="Chiudi esercizio"
        onConferma={async () => {
          const r = await esegui(() => chiudiEsercizioVerificato(db, esercizio.id, { oggi, anticipata }));
          if (r)
            toast.success(`Esercizio ${esercizio.nome} chiuso`, {
              description: `Saldi riportati sull'esercizio ${r.piano.nuovoEsercizio.nome}`,
            });
        }}
      >
        {anticipata && (
          <Avviso tono="avviso" icona={AlertTriangle}>
            L'esercizio non è ancora terminato (finisce il {formatData(esercizio.dataFine)}). Chiudilo solo se
            sei sicuro che non ci saranno altri movimenti.
          </Avviso>
        )}
      </Conferma>
    </div>
  );
}
