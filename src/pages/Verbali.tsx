// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, FilePlus2, Printer, ScrollText, Trash2 } from 'lucide-react';
import { elencoVerbali, eliminaVerbale, prossimoNumeroVerbale, salvaVerbale } from '@/data/repo/registri';
import { ETICHETTE_ORGANO, MODELLI_VERBALI, compilaModello } from '@/domain/config/modelliVerbali';
import { formatData, oggiISO } from '@/domain/date';
import type { Organo, TipoVerbale, Verbale } from '@/domain/types';
import { Button } from '@/ui/button';
import { Badge, Card, PageHeader, StatoVuoto, Tabs, TabsList, TabsTrigger } from '@/ui/misc';
import { Campo, DataInput, Input, Select, Textarea } from '@/ui/form';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';
import { salvaPdf } from '@/lib/salva';
import { pdfVerbale } from '@/lib/pdf/documenti';

export function Verbali() {
  const nav = useNavigate();
  const [organo, setOrgano] = React.useState<Organo>('assemblea');
  const { dati, caricamento } = useDati((d) => elencoVerbali(d));
  const elenco = (dati ?? []).filter((v) => v.organo === organo);
  const colonne: ColonnaTabella<Verbale>[] = [
    {
      id: 'numero',
      titolo: 'N.',
      valore: (v) => v.numero,
      tipo: 'numero',
      larghezza: '4rem',
      cella: (v) =>
        v.numero ? (
          <span className="tabular font-medium">{v.numero}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      id: 'data',
      titolo: 'Data',
      valore: (v) => v.data,
      tipo: 'data',
      larghezza: '8rem',
      cella: (v) => <span className="tabular">{formatData(v.data)}</span>,
    },
    {
      id: 'tipo',
      titolo: 'Tipo',
      valore: (v) => v.tipo,
      cella: (v) => (
        <Badge tono={v.tipo === 'verbale' ? 'primario' : 'info'}>
          {v.tipo === 'verbale' ? 'Verbale' : 'Convocazione'}
        </Badge>
      ),
      larghezza: '9rem',
    },
    {
      id: 'titolo',
      titolo: 'Oggetto',
      riempi: true,
      valore: (v) => v.titolo,
      cella: (v) => <span className="font-medium">{v.titolo}</span>,
    },
  ];
  return (
    <div>
      <PageHeader
        titolo="Libri dei verbali"
        descrizione="Verbali e convocazioni dell'assemblea e del consiglio direttivo, con numerazione progressiva"
        azioni={
          <Button onClick={() => nav(`/verbali/nuovo?organo=${organo}`)}>
            <FilePlus2 /> Nuovo verbale
          </Button>
        }
      />
      <Tabs value={organo} onValueChange={(v) => setOrgano(v as Organo)} className="mb-4">
        <TabsList>
          <TabsTrigger value="assemblea">Assemblea dei soci</TabsTrigger>
          <TabsTrigger value="consiglio">Consiglio direttivo</TabsTrigger>
        </TabsList>
      </Tabs>
      <Tabella
        dati={dati ? elenco : undefined}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport={`Verbali ${ETICHETTE_ORGANO[organo]}`}
        segnapostoCerca="Cerca nei verbali…"
        onRiga={(v) => nav(`/verbali/${v.id}`)}
        ordinamentoIniziale={[{ id: 'data', desc: true }]}
        filtri={[
          { id: 'verbali', etichetta: 'Verbali', test: (v) => v.tipo === 'verbale' },
          { id: 'convocazioni', etichetta: 'Convocazioni', test: (v) => v.tipo === 'convocazione' },
        ]}
        vuoto={
          <StatoVuoto
            icona={ScrollText}
            titolo={`Nessun verbale ${organo === 'assemblea' ? "dell'assemblea" : 'del consiglio'}`}
            testo="Parti da un modello già pronto: approvazione bilancio, ammissione soci, rinnovo cariche."
            azione={
              <Button onClick={() => nav(`/verbali/nuovo?organo=${organo}`)}>
                <FilePlus2 /> Scrivi il primo verbale
              </Button>
            }
          />
        }
      />
    </div>
  );
}

export function EditorVerbale() {
  const { id } = useParams();
  const nav = useNavigate();
  const { db, ente, esercizi } = useApp();
  const nuovo = id === 'nuovo';
  const [params] = useSearchParams();
  const organoIniziale = (params.get('organo') as Organo) || 'assemblea';
  const { dati } = useDati(
    async (d) => ({
      verbale: nuovo ? null : ((await elencoVerbali(d)).find((v) => v.id === Number(id)) ?? null),
    }),
    [id],
  );
  const [f, setF] = React.useState<{
    organo: Organo;
    tipo: TipoVerbale;
    data: string;
    luogo: string;
    titolo: string;
    testo: string;
  }>({
    organo: organoIniziale,
    tipo: 'verbale',
    data: oggiISO(),
    luogo: `${ente.indirizzo}, ${ente.comune}`,
    titolo: '',
    testo: '',
  });
  const [numero, setNumero] = React.useState<number | null>(null);
  const [modello, setModello] = React.useState('');
  React.useEffect(() => {
    if (dati?.verbale) {
      const v = dati.verbale;
      setF({
        organo: v.organo,
        tipo: v.tipo,
        data: v.data,
        luogo: v.luogo,
        titolo: v.titolo,
        testo: v.testo,
      });
      setNumero(v.numero);
    }
  }, [dati?.verbale]);
  React.useEffect(() => {
    if (nuovo && f.tipo === 'verbale') void prossimoNumeroVerbale(db, f.organo).then(setNumero);
    if (nuovo && f.tipo === 'convocazione') setNumero(null);
  }, [db, nuovo, f.organo, f.tipo]);

  const applicaModello = (idModello: string) => {
    const m = MODELLI_VERBALI.find((x) => x.id === idModello);
    if (!m) return;
    const ultimoChiuso =
      [...esercizi].reverse().find((e) => e.stato === 'chiuso') ?? esercizi[esercizi.length - 1];
    const valori = {
      ente: ente.denominazione,
      sede: `${ente.indirizzo}, ${ente.cap} ${ente.comune}`,
      luogo: ente.comune,
      data: formatData(f.data),
      esercizio: ultimoChiuso?.nome ?? '',
    };
    setModello(idModello);
    setF({
      ...f,
      organo: m.organo,
      tipo: m.tipo,
      titolo: compilaModello(m.titolo, valori),
      testo: compilaModello(m.testo, valori),
    });
  };

  const salva = async () => {
    const r = await esegui(() => salvaVerbale(db, { id: dati?.verbale?.id, ...f }));
    if (r) {
      toast.success(
        nuovo
          ? f.tipo === 'verbale'
            ? `Verbale n. ${numero} salvato`
            : 'Convocazione salvata'
          : 'Modifiche salvate',
      );
      nav('/verbali');
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Button variant="ghost" className="mb-3 -ml-3" onClick={() => nav('/verbali')}>
        <ArrowLeft /> Tutti i verbali
      </Button>
      <PageHeader
        titolo={
          nuovo ? 'Nuovo verbale' : f.tipo === 'verbale' ? `Verbale n. ${numero ?? ''}` : 'Convocazione'
        }
        descrizione={ETICHETTE_ORGANO[f.organo]}
        azioni={
          <>
            {!nuovo && dati?.verbale && (
              <>
                <Button
                  variant="ghost"
                  className="text-uscita"
                  onClick={async () => {
                    const ist = await esegui(() => eliminaVerbale(db, dati.verbale!.id));
                    if (ist) {
                      notificaConAnnulla(db, 'Verbale eliminato', ist);
                      nav('/verbali');
                    }
                  }}
                >
                  <Trash2 /> Elimina
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void salvaPdf(
                      `${f.tipo === 'verbale' ? `Verbale ${numero}` : 'Convocazione'} ${f.organo} ${f.data}`,
                      pdfVerbale(ente, { ...dati.verbale!, ...f }),
                    )
                  }
                >
                  <Printer /> Stampa PDF
                </Button>
              </>
            )}
            <Button onClick={() => void salva()} disabled={!f.titolo.trim()}>
              Salva
            </Button>
          </>
        }
      />
      {nuovo && (
        <Card className="mb-5 p-4">
          <Campo
            etichetta="Parti da un modello"
            aiuto="Il testo viene precompilato con i dati dell'ente: completa le parti tra [parentesi quadre]."
          >
            <Select
              valore={modello || undefined}
              onValore={applicaModello}
              segnaposto="Scegli un modello (facoltativo)…"
              opzioni={MODELLI_VERBALI.map((m) => ({ valore: m.id, etichetta: m.nome }))}
            />
          </Campo>
        </Card>
      )}
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo etichetta="Organo">
            <Select
              valore={f.organo}
              onValore={(v) => setF({ ...f, organo: v as Organo })}
              opzioni={[
                { valore: 'assemblea', etichetta: 'Assemblea dei soci' },
                { valore: 'consiglio', etichetta: 'Consiglio direttivo' },
              ]}
              disabled={!nuovo}
            />
          </Campo>
          <Campo
            etichetta="Tipo"
            aiuto={f.tipo === 'verbale' && nuovo ? `Riceverà il numero ${numero ?? '…'}` : undefined}
          >
            <Select
              valore={f.tipo}
              onValore={(v) => setF({ ...f, tipo: v as TipoVerbale })}
              opzioni={[
                { valore: 'verbale', etichetta: 'Verbale' },
                { valore: 'convocazione', etichetta: 'Convocazione' },
              ]}
              disabled={!nuovo}
            />
          </Campo>
          <Campo etichetta="Data">
            <DataInput value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
          </Campo>
        </div>
        <Campo etichetta="Luogo">
          <Input value={f.luogo} onChange={(e) => setF({ ...f, luogo: e.target.value })} />
        </Campo>
        <Campo etichetta="Oggetto">
          <Input
            value={f.titolo}
            onChange={(e) => setF({ ...f, titolo: e.target.value })}
            placeholder="Es. Approvazione del rendiconto 2025"
          />
        </Campo>
        <Campo etichetta="Testo">
          <Textarea
            value={f.testo}
            onChange={(e) => setF({ ...f, testo: e.target.value })}
            className="min-h-[24rem] font-[inherit] leading-relaxed"
          />
        </Campo>
      </Card>
    </div>
  );
}
