// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Gauge, Plus, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  budgetDaConsuntivo,
  budgetEsercizio,
  consuntivoPerCategoria,
  salvaBudget,
} from '@/data/repo/gestione';
import { elencoCategorie } from '@/data/repo/ente';
import { calcolaEsercizio } from '@/data/repo/rendiconti';
import { confrontaBudget, indicatori, SOGLIA_SCOSTAMENTO, type Indicatori } from '@/domain/budget';
import { differenzaGiorni, oggiISO } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { Button } from '@/ui/button';
import { Avviso, Card, CardHeader, PageHeader, Progress, SkeletonPagina } from '@/ui/misc';
import { Select } from '@/ui/form';
import { Conferma } from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { esegui, useApp, useDati } from '@/app/stato';
import { TabellaConfronto } from './Eventi';

const INDICATORI: { chiave: keyof Indicatori; titolo: string; spiegazione: string }[] = [
  {
    chiave: 'quotaAttivitaIstituzionali',
    titolo: 'Uscite per attività di interesse generale',
    spiegazione: 'Sezione A sul totale delle uscite',
  },
  {
    chiave: 'incidenzaSupportoGenerale',
    titolo: 'Incidenza dei costi di supporto generale',
    spiegazione: 'Sezione E sul totale delle uscite',
  },
  {
    chiave: 'autofinanziamento',
    titolo: 'Autofinanziamento',
    spiegazione: 'Quote associative e raccolte fondi sul totale delle entrate',
  },
  {
    chiave: 'dipendenzaPubblica',
    titolo: 'Dipendenza da contributi pubblici',
    spiegazione: 'Voci A.8, A.9, B.4, B.5 sul totale delle entrate',
  },
  {
    chiave: 'costoRaccolta',
    titolo: 'Costo delle raccolte fondi',
    spiegazione: 'Oneri della sezione C sui proventi della sezione C',
  },
];

const perc = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('it-IT')}%`);

export function Budget() {
  const { db, esercizio, esercizi } = useApp();
  const oggi = oggiISO();
  const precedente = esercizi.find(
    (e) =>
      e.dataFine < esercizio.dataInizio &&
      esercizi.every((x) => !(x.dataFine < esercizio.dataInizio && x.dataFine > e.dataFine)),
  );
  const [aggiungi, setAggiungi] = React.useState('');
  const [aggiunte, setAggiunte] = React.useState<number[]>([]);
  React.useEffect(() => setAggiunte([]), [esercizio.id]);
  const [copia, setCopia] = React.useState(false);
  const { dati } = useDati(
    async (d) => {
      const [categorie, preventivo, consuntivo, colonna, colonnaPrec] = await Promise.all([
        elencoCategorie(d),
        budgetEsercizio(d, esercizio.id),
        consuntivoPerCategoria(d, esercizio.id),
        calcolaEsercizio(d, esercizio.id),
        precedente ? calcolaEsercizio(d, precedente.id) : Promise.resolve(null),
      ]);
      return {
        categorie,
        preventivo,
        consuntivo,
        perVoce: colonna.aggregazione.perVoce,
        perVocePrec: colonnaPrec?.aggregazione.perVoce ?? null,
      };
    },
    [esercizio.id, precedente?.id],
  );
  if (!dati) return <SkeletonPagina />;
  const { categorie, preventivo, consuntivo, perVoce, perVocePrec } = dati;
  const confrontoGrezzo = confrontaBudget(categorie, preventivo, consuntivo, aggiunte);
  const presenti = new Set(confrontoGrezzo.righe.map((r) => r.categoriaId));
  const aggiungibili = categorie.filter(
    (c) => c.attiva && (c.tipo === 'entrata' || c.tipo === 'uscita') && !presenti.has(c.id),
  );
  const chiuso = esercizio.stato === 'chiuso';
  const durata = differenzaGiorni(esercizio.dataInizio, esercizio.dataFine) + 1;
  const trascorso =
    oggi < esercizio.dataInizio
      ? 0
      : oggi > esercizio.dataFine
        ? 100
        : Math.round(((differenzaGiorni(esercizio.dataInizio, oggi) + 1) / durata) * 100);
  // A esercizio in corso le entrate sono per forza sotto il preventivo annuale: si segnalano
  // solo le uscite oltre il previsto; il confronto completo vale a fine esercizio.
  const confronto =
    trascorso < 100
      ? {
          ...confrontoGrezzo,
          righe: confrontoGrezzo.righe.map((r) => (r.tipo === 'entrata' ? { ...r, critica: false } : r)),
        }
      : confrontoGrezzo;
  const critiche = confronto.righe.filter((r) => r.critica);
  const ind = indicatori(perVoce);
  const indPrec = perVocePrec ? indicatori(perVocePrec) : null;
  const imposta = (categoriaId: number, importo: number) =>
    salvaBudget(db, { esercizioId: esercizio.id, eventoId: null, categoriaId, importo });

  return (
    <div>
      <PageHeader
        titolo="Budget e controllo di gestione"
        descrizione={`Preventivo ${esercizio.nome} a confronto con il consuntivo, calcolato dalla prima nota`}
        icona={Gauge}
        azioni={
          precedente &&
          !chiuso && (
            <Button
              variant="outline"
              onClick={() =>
                preventivo.length
                  ? setCopia(true)
                  : void esegui(
                      () => budgetDaConsuntivo(db, esercizio.id, precedente.id).then(() => true),
                      'Preventivo impostato dal consuntivo',
                    )
              }
            >
              <RotateCcw /> Parti dal consuntivo {precedente.nome}
            </Button>
          )
        }
      />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Entrate: consuntivo / preventivo</div>
          <div className="text-2xl font-semibold tabular">{formatEuro(confronto.entrate.consuntivo)}</div>
          <div className="text-sm text-muted-foreground tabular">
            su {formatEuro(confronto.entrate.preventivo)} previsti
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Uscite: consuntivo / preventivo</div>
          <div className="text-2xl font-semibold tabular">{formatEuro(confronto.uscite.consuntivo)}</div>
          <div className="text-sm text-muted-foreground tabular">
            su {formatEuro(confronto.uscite.preventivo)} previste
          </div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Periodo trascorso</div>
          <div className="text-2xl font-semibold tabular">{trascorso}%</div>
          <Progress valore={trascorso} className="mt-2" />
        </Card>
      </div>
      {critiche.length > 0 && (
        <Avviso
          tono="avviso"
          icona={TriangleAlert}
          className="mb-4"
          titolo={`${critiche.length} ${critiche.length === 1 ? 'voce' : 'voci'} fuori preventivo di oltre il ${SOGLIA_SCOSTAMENTO * 100}%`}
        >
          {critiche.map((r) => r.nome).join(', ')}.{' '}
          {trascorso < 100 && 'Le entrate si confrontano con il preventivo a fine esercizio.'}
        </Avviso>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <Card>
          <CardHeader
            titolo="Preventivo e consuntivo per categoria"
            descrizione={
              chiuso
                ? 'Esercizio chiuso: il preventivo è in sola lettura.'
                : 'Scrivi gli importi previsti; il consuntivo si aggiorna da solo con i movimenti.'
            }
          />
          <TabellaConfronto confronto={confronto} onImporto={chiuso ? undefined : imposta} />
          {!chiuso && (
            <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
              <Select
                aria-label="Categoria da aggiungere"
                className="min-w-64 flex-1"
                valore={aggiungi || undefined}
                segnaposto="Aggiungi una categoria al preventivo…"
                onValore={setAggiungi}
                opzioni={aggiungibili.map((c) => ({
                  valore: String(c.id),
                  etichetta: `${c.tipo === 'entrata' ? 'Entrata' : 'Uscita'} · ${c.nome}`,
                }))}
              />
              <Button
                variant="outline"
                disabled={!aggiungi}
                onClick={() => {
                  setAggiunte([...aggiunte, Number(aggiungi)]);
                  setAggiungi('');
                }}
              >
                <Plus /> Aggiungi
              </Button>
            </div>
          )}
        </Card>
        <Card className="h-fit">
          <CardHeader
            titolo="Indicatori"
            descrizione={`Dal rendiconto ${esercizio.nome}${indPrec && precedente ? `, tra parentesi ${precedente.nome}` : ''}. Non sono soglie di legge: servono a leggere l'andamento.`}
          />
          <ul className="divide-y px-5 pb-3" data-testid="indicatori">
            {INDICATORI.map((i) => (
              <li key={i.chiave} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{i.titolo}</span>
                  <span className="text-lg font-semibold tabular">{perc(ind[i.chiave])}</span>
                </div>
                <div className={cn('flex justify-between gap-3 text-sm text-muted-foreground')}>
                  <span>{i.spiegazione}</span>
                  {indPrec && <span className="tabular">({perc(indPrec[i.chiave])})</span>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {precedente && (
        <Conferma
          aperto={copia}
          onAperto={setCopia}
          titolo="Sostituire il preventivo?"
          descrizione={`Il preventivo annuale attuale viene sostituito con gli importi del consuntivo ${precedente.nome}. I preventivi degli eventi non cambiano.`}
          testoConferma="Sostituisci"
          onConferma={async () => {
            await esegui(
              () => budgetDaConsuntivo(db, esercizio.id, precedente.id).then(() => true),
              'Preventivo impostato dal consuntivo',
            );
          }}
        />
      )}
    </div>
  );
}
