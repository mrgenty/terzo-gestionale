// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  FileSpreadsheet,
  Lock,
  Paperclip,
  Plus,
  Wallet,
} from 'lucide-react';
import { elencoMovimenti, type MovimentoEsteso } from '@/data/repo/movimenti';
import { elencoCategorie, elencoConti } from '@/data/repo/ente';
import { calcolaEsercizio } from '@/data/repo/rendiconti';
import { formatData } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { Button } from '@/ui/button';
import { PageHeader, StatoVuoto, Badge, Termine, Avviso } from '@/ui/misc';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { IconaCategoria } from '@/ui/icona';
import { cn } from '@/ui/cn';
import { useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';
import { piattaforma } from '@/platform';
import { SceltaCategoriaInline } from './componenti/SceltaCategoriaInline';

export function PrimaNota() {
  const { esercizio } = useApp();
  const azioni = useAzioni();
  const [params, setParams] = useSearchParams();
  const contoFiltro = params.get('conto');
  const { dati, caricamento } = useDati(
    async (db) => ({
      movimenti: await elencoMovimenti(db, { esercizioId: esercizio.id }),
      conti: await elencoConti(db),
      categorie: await elencoCategorie(db),
      calcolo: await calcolaEsercizio(db, esercizio.id),
    }),
    [esercizio.id],
  );
  const chiuso = esercizio.stato === 'chiuso';
  const movimenti = React.useMemo(
    () =>
      (dati?.movimenti ?? []).filter(
        (m) =>
          !contoFiltro || m.contoId === Number(contoFiltro) || m.contoDestinazioneId === Number(contoFiltro),
      ),
    [dati, contoFiltro],
  );

  const segno = (m: MovimentoEsteso) => {
    if (m.tipo === 'giroconto') {
      if (contoFiltro) return m.contoId === Number(contoFiltro) ? -m.importo : m.importo;
      return 0;
    }
    return m.tipo === 'entrata' ? m.importo : -m.importo;
  };

  const colonne: ColonnaTabella<MovimentoEsteso>[] = [
    {
      id: 'data',
      titolo: 'Data',
      valore: (m) => m.data,
      cella: (m) => <span className="tabular whitespace-nowrap">{formatData(m.data)}</span>,
      tipo: 'data',
      larghezza: '7.5rem',
    },
    {
      id: 'descrizione',
      titolo: 'Descrizione',
      riempi: true,
      valore: (m) => m.descrizione,
      cella: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <IconaCategoria
            nome={m.tipo === 'giroconto' ? null : m.categoriaIcona}
            tipo={m.tipo}
            dimensione="sm"
          />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate">{m.descrizione}</span>
              {m.allegato && (
                <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-label="Con allegato" />
              )}
            </div>
            {m.controparte && <div className="truncate text-sm text-muted-foreground">{m.controparte}</div>}
          </div>
        </div>
      ),
    },
    {
      id: 'categoria',
      titolo: 'Categoria',
      avvolgi: true,
      larghezza: '13rem',
      valore: (m) =>
        m.tipo === 'giroconto' ? 'Giroconto' : `${m.categoriaNome ?? ''}${m.storno ? ' (storno)' : ''}`,
      cella: (m) =>
        m.tipo === 'giroconto' ? (
          <span className="text-sm text-muted-foreground">Giroconto → {m.contoDestinazioneNome}</span>
        ) : (
          <SceltaCategoriaInline movimento={m} categorie={dati?.categorie ?? []} disabilitata={chiuso} />
        ),
    },
    {
      id: 'conto',
      titolo: 'Conto',
      valore: (m) => m.contoNome,
      cella: (m) => <span className="text-sm">{m.contoNome}</span>,
      nascondiSotto: 'xl',
    },
    {
      id: 'importo',
      titolo: 'Importo',
      valore: (m) => segno(m),
      tipo: 'euro',
      allinea: 'destra',
      cella: (m) => {
        const s = segno(m);
        return (
          <span
            className={cn(
              'whitespace-nowrap font-medium',
              m.tipo === 'entrata' && 'text-entrata',
              m.tipo === 'uscita' && 'text-foreground',
              m.tipo === 'giroconto' && 'text-muted-foreground',
            )}
          >
            {m.tipo === 'giroconto' && !contoFiltro
              ? formatEuro(m.importo)
              : `${s > 0 ? '+' : s < 0 ? '−' : ''}${formatEuro(Math.abs(s))}`}
          </span>
        );
      },
    },
  ];

  const nonCat = dati?.calcolo.aggregazione.nonCategorizzati.length ?? 0;
  const vuoto = (
    <StatoVuoto
      icona={BookOpen}
      titolo="La prima nota è vuota"
      testo={`Non ci sono ancora movimenti nell'esercizio ${esercizio.nome}. Registra la prima spesa o importa da Excel.`}
      azione={
        <>
          <Button onClick={() => azioni.nuovoMovimento('uscita')} disabled={chiuso}>
            <ArrowUpRight /> Registra un'uscita
          </Button>
          <Button variant="outline" onClick={() => azioni.nuovoMovimento('entrata')} disabled={chiuso}>
            <ArrowDownLeft /> Registra un'entrata
          </Button>
          <Button variant="ghost" asChild>
            <a href="#/importa">
              <FileSpreadsheet /> Importa da Excel
            </a>
          </Button>
        </>
      }
    />
  );

  return (
    <div>
      <PageHeader
        titolo={<Termine id="primaNota">Prima nota</Termine>}
        descrizione={`Entrate e uscite dell'esercizio ${esercizio.nome}`}
        azioni={
          !chiuso && (
            <>
              <Button variant="outline" onClick={() => azioni.nuovoMovimento('giroconto')}>
                <ArrowLeftRight /> Giroconto
              </Button>
              <Button variant="outline" onClick={() => azioni.nuovoMovimento('entrata')}>
                <ArrowDownLeft className="text-entrata" /> Entrata
              </Button>
              <Button onClick={() => azioni.nuovoMovimento('uscita')} data-testid="nuova-uscita">
                <Plus /> Nuova uscita
              </Button>
            </>
          )
        }
      />
      {chiuso && (
        <Avviso tono="info" icona={Lock} className="mb-4" titolo={`L'esercizio ${esercizio.nome} è chiuso`}>
          I movimenti sono in sola lettura. Per correggere un errore riapri l'esercizio dalle Impostazioni.
        </Avviso>
      )}
      {/* saldi per conto in tempo reale */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          onClick={() => setParams({})}
          className={cn(
            'rounded-xl border bg-card p-4 text-left transition hover:border-primary/50',
            !contoFiltro && 'ring-2 ring-primary/40',
          )}
        >
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Wallet className="size-4" /> Tutti i conti
          </div>
          <div className="mt-1 text-xl font-semibold tabular">
            {formatEuro(dati?.calcolo.quadratura.totaleFinale ?? 0)}
          </div>
        </button>
        {dati?.calcolo.quadratura.saldi.map((s) => (
          <button
            key={s.contoId}
            onClick={() => setParams({ conto: String(s.contoId) })}
            className={cn(
              'rounded-xl border bg-card p-4 text-left transition hover:border-primary/50',
              contoFiltro === String(s.contoId) && 'ring-2 ring-primary/40',
            )}
          >
            <div className="truncate text-sm text-muted-foreground">{s.nome}</div>
            <div className={cn('mt-1 text-xl font-semibold tabular', s.saldoFinale < 0 && 'text-uscita')}>
              {formatEuro(s.saldoFinale)}
            </div>
          </button>
        ))}
      </div>
      {nonCat > 0 && (
        <Avviso tono="avviso" className="mb-4" titolo={`${nonCat} movimenti senza categoria`}>
          Assegna una categoria a tutti i movimenti: serve per il rendiconto. Usa il filtro «Senza categoria»
          qui sotto.
        </Avviso>
      )}
      <Tabella
        testId="tabella-movimenti"
        dati={dati ? movimenti : undefined}
        caricamento={caricamento}
        colonne={colonne}
        segnapostoCerca="Cerca descrizione, controparte, importo…"
        nomeExport={`Prima nota ${esercizio.nome}`}
        onRiga={(m) => azioni.modificaMovimento(m.id)}
        filtroIniziale={params.get('filtro')}
        filtri={[
          { id: 'entrate', etichetta: 'Entrate', test: (m) => m.tipo === 'entrata' },
          { id: 'uscite', etichetta: 'Uscite', test: (m) => m.tipo === 'uscita' },
          { id: 'giroconti', etichetta: 'Giroconti', test: (m) => m.tipo === 'giroconto' },
          {
            id: 'senza-categoria',
            etichetta: 'Senza categoria',
            test: (m) => m.tipo !== 'giroconto' && m.categoriaId == null,
          },
          { id: 'storni', etichetta: 'Storni', test: (m) => m.storno },
          { id: 'allegati', etichetta: 'Con allegato', test: (m) => !!m.allegato },
        ]}
        vuoto={vuoto}
        azioni={
          contoFiltro && (
            <Badge tono="primario">
              Conto: {dati?.conti.find((c) => c.id === Number(contoFiltro))?.nome}
            </Badge>
          )
        }
      />
      <p className="mt-3 text-sm text-muted-foreground">
        Fai clic su una riga per modificarla, sulla categoria per cambiarla al volo.{' '}
        {piattaforma.tipo === 'desktop' && 'Gli allegati sono salvati nella cartella dell’ente.'}
      </p>
    </div>
  );
}
