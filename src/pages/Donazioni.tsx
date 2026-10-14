// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { toast } from 'sonner';
import {
  Download,
  FileText,
  HeartHandshake,
  MoreHorizontal,
  Plus,
  Printer,
  Receipt,
  Trash2,
} from 'lucide-react';
import type { Db } from '@/data/db';
import {
  elencoDonazioni,
  eliminaDonazione,
  emettiRicevuta,
  type DonazioneEstesa,
} from '@/data/repo/registri';
import { leggiPersona } from '@/data/repo/soci';
import { contenutoRicevuta } from '@/domain/ricevute';
import { formatData, oggiISO } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { METODI_PAGAMENTO, type Ente } from '@/domain/types';
import { Button } from '@/ui/button';
import { Badge, Card, PageHeader, StatoVuoto, Termine } from '@/ui/misc';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { Select } from '@/ui/form';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';
import { salvaPdf } from '@/lib/salva';
import { pdfRegistroRicevute, pdfRicevuta } from '@/lib/pdf/documenti';

export async function scaricaRicevuta(db: Db, ente: Ente, donazioneId: number) {
  const d = (await elencoDonazioni(db)).find((x) => x.id === donazioneId);
  if (!d) return;
  const p = await leggiPersona(db, d.personaId);
  if (!p) return;
  const r = contenutoRicevuta(ente, p, d);
  await salvaPdf(`Ricevuta ${r.numero.replace('/', '-')} - ${d.nominativo}`, pdfRicevuta(ente, r));
}

export function Donazioni() {
  const { db, ente } = useApp();
  const azioni = useAzioni();
  const { dati, caricamento } = useDati((d) => elencoDonazioni(d));
  const anni = [
    ...new Set((dati ?? []).map((d) => d.ricevutaAnno).filter((a): a is number => a != null)),
  ].sort((a, b) => b - a);
  const [anno, setAnno] = React.useState<number | null>(null);
  const annoReg = anno ?? anni[0] ?? Number(oggiISO().slice(0, 4));
  const annoCorrente = Number(oggiISO().slice(0, 4));
  const totaleAnno = (dati ?? [])
    .filter((d) => d.data.startsWith(String(annoCorrente)))
    .reduce((t, d) => t + d.importo, 0);

  const colonne: ColonnaTabella<DonazioneEstesa>[] = [
    {
      id: 'data',
      titolo: 'Data',
      valore: (d) => d.data,
      tipo: 'data',
      cella: (d) => <span className="tabular">{formatData(d.data)}</span>,
      larghezza: '7.5rem',
    },
    {
      id: 'donatore',
      titolo: 'Donatore',
      riempi: true,
      valore: (d) => d.nominativo,
      cella: (d) => (
        <div>
          <div className="font-medium">{d.nominativo}</div>
          {d.finalita && <div className="text-sm text-muted-foreground">{d.finalita}</div>}
        </div>
      ),
    },
    {
      id: 'tipo',
      titolo: 'Tipo',
      valore: (d) => (d.tipo === 'denaro' ? 'Denaro' : 'Beni'),
      cella: (d) =>
        d.tipo === 'denaro' ? (
          <span className="text-sm">
            {METODI_PAGAMENTO.find((m) => m.valore === d.metodo)?.etichetta.split(' ')[0] ?? 'Denaro'}
          </span>
        ) : (
          <Badge tono="info">Beni</Badge>
        ),
    },
    {
      id: 'importo',
      titolo: 'Importo',
      valore: (d) => d.importo,
      tipo: 'euro',
      allinea: 'destra',
      cella: (d) => <span className="font-medium">{formatEuro(d.importo)}</span>,
    },
    {
      id: 'ricevuta',
      titolo: 'Ricevuta',
      valore: (d) => (d.ricevutaNumero ? `${d.ricevutaNumero}/${d.ricevutaAnno}` : null),
      cella: (d) =>
        d.ricevutaNumero ? (
          <Badge tono="primario">
            n. {d.ricevutaNumero}/{d.ricevutaAnno}
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">non emessa</span>
        ),
    },
    {
      id: 'azioni',
      titolo: '',
      ordinabile: false,
      esporta: false,
      larghezza: '3rem',
      cella: (d) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Azioni" onClick={(e) => e.stopPropagation()}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {d.ricevutaNumero ? (
              <DropdownMenuItem onSelect={() => void scaricaRicevuta(db, ente, d.id)}>
                <Download /> Scarica ricevuta PDF
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onSelect={async () => {
                  const n = await esegui(() => emettiRicevuta(db, d.id, oggiISO()));
                  if (n) {
                    toast.success(`Ricevuta n. ${n} emessa`);
                    await scaricaRicevuta(db, ente, d.id);
                  }
                }}
              >
                <Receipt /> Emetti ricevuta
              </DropdownMenuItem>
            )}
            {!d.ricevutaNumero && (
              <DropdownMenuItem
                className="text-uscita"
                onSelect={async () => {
                  const ist = await esegui(() => eliminaDonazione(db, d.id));
                  if (ist) notificaConAnnulla(db, 'Donazione eliminata', ist);
                }}
              >
                <Trash2 /> Elimina
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        titolo={<Termine id="erogazioneLiberale">Donazioni e ricevute</Termine>}
        descrizione="Erogazioni liberali in denaro e in beni, con ricevuta numerata valida per detrazioni e deduzioni"
        azioni={
          <Button onClick={() => azioni.nuovaDonazione()}>
            <Plus /> Nuova donazione
          </Button>
        }
      />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Donazioni {annoCorrente}</div>
          <div className="text-2xl font-semibold tabular">{formatEuro(totaleAnno)}</div>
        </Card>
        <Card className="p-5 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 font-medium">
                <FileText className="size-4 text-primary" /> Registro delle ricevute emesse
              </div>
              <p className="text-sm text-muted-foreground">
                Elenco numerato delle ricevute di un anno, da conservare con la contabilità.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select
                className="w-28"
                aria-label="Anno del registro"
                valore={String(annoReg)}
                onValore={(v) => setAnno(Number(v))}
                opzioni={(anni.length ? anni : [annoReg]).map((a) => ({
                  valore: String(a),
                  etichetta: String(a),
                }))}
              />
              <Button
                variant="outline"
                disabled={!dati?.some((d) => d.ricevutaAnno === annoReg)}
                onClick={() =>
                  dati &&
                  void salvaPdf(`Registro ricevute ${annoReg}`, pdfRegistroRicevute(ente, dati, annoReg))
                }
              >
                <Printer /> Stampa
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <Tabella
        dati={dati}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport="Donazioni"
        segnapostoCerca="Cerca donatore, numero ricevuta…"
        filtri={[
          { id: 'denaro', etichetta: 'In denaro', test: (d) => d.tipo === 'denaro' },
          { id: 'beni', etichetta: 'In beni', test: (d) => d.tipo === 'beni' },
          { id: 'senza', etichetta: 'Senza ricevuta', test: (d) => !d.ricevutaNumero },
        ]}
        vuoto={
          <StatoVuoto
            icona={HeartHandshake}
            titolo="Nessuna donazione registrata"
            testo="Registra le donazioni ricevute: il programma prepara la ricevuta numerata per il donatore."
            azione={
              <Button onClick={() => azioni.nuovaDonazione()}>
                <Plus /> Registra la prima donazione
              </Button>
            }
          />
        }
      />
    </div>
  );
}
