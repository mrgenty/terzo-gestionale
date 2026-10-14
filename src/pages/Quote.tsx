// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import { IdCard, Mail, Pencil, Plus, Printer } from 'lucide-react';
import { impostaQuota, leggiQuota, situazioneQuoteEsercizio } from '@/data/repo/soci';
import { elencoConti } from '@/data/repo/ente';
import type { SituazioneQuota } from '@/domain/soci';
import type { SocioEsteso } from '@/data/repo/soci';
import { formatData, oggiISO, aggiungiGiorni, aggiungiMesi } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { Button } from '@/ui/button';
import { Badge, Card, PageHeader, StatoVuoto, Termine } from '@/ui/misc';
import { Campo, DataInput, ImportoInput } from '@/ui/form';
import { Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { esegui, useApp, useDati } from '@/app/stato';
import { useAzioni } from '@/app/Azioni';
import { salvaPdf } from '@/lib/salva';
import { pdfElencoMorosi, pdfSolleciti } from '@/lib/pdf/documenti';

type Riga = SituazioneQuota & { socio: SocioEsteso };

export function Quote() {
  const { db, esercizio, ente } = useApp();
  const azioni = useAzioni();
  const [params] = useSearchParams();
  const oggi = oggiISO();
  const { dati, caricamento } = useDati(
    async (d) => ({
      righe: await situazioneQuoteEsercizio(d, esercizio.id, oggi),
      quota: await leggiQuota(d, esercizio.id),
      conti: await elencoConti(d),
    }),
    [esercizio.id],
  );
  const [modifica, setModifica] = React.useState(false);
  const [importo, setImporto] = React.useState<number | null>(null);
  const [scadenza, setScadenza] = React.useState('');
  React.useEffect(() => {
    if (dati?.quota) {
      setImporto(dati.quota.importo);
      setScadenza(dati.quota.scadenza);
    } else setScadenza(aggiungiGiorni(aggiungiMesi(esercizio.dataInizio, 3), -1));
  }, [dati?.quota, esercizio.dataInizio]);

  const righe = dati?.righe ?? [];
  const morosi = righe.filter((r) => r.residuo > 0 && r.scaduta);
  const incassato = righe.reduce((t, r) => t + r.pagato, 0);
  const atteso = righe.reduce((t, r) => t + r.dovuto, 0);
  const iban = dati?.conti.find((c) => c.iban)?.iban ?? null;

  const colonne: ColonnaTabella<Riga>[] = [
    {
      id: 'tessera',
      titolo: 'Tessera',
      valore: (r) => r.socio.numeroTessera,
      tipo: 'numero',
      larghezza: '6rem',
      cella: (r) => <span className="tabular">{r.socio.numeroTessera ?? '—'}</span>,
    },
    {
      id: 'nome',
      titolo: 'Socio',
      valore: (r) => r.socio.nominativo,
      cella: (r) => <span className="font-medium">{r.socio.nominativo}</span>,
    },
    {
      id: 'pagato',
      titolo: 'Versato',
      valore: (r) => r.pagato,
      tipo: 'euro',
      allinea: 'destra',
      cella: (r) => formatEuro(r.pagato),
    },
    {
      id: 'residuo',
      titolo: 'Da versare',
      valore: (r) => r.residuo,
      tipo: 'euro',
      allinea: 'destra',
      cella: (r) =>
        r.residuo ? <span className="font-medium text-uscita">{formatEuro(r.residuo)}</span> : '—',
    },
    {
      id: 'stato',
      titolo: 'Stato',
      valore: (r) => r.stato,
      cella: (r) =>
        r.stato === 'pagata' ? (
          <Badge tono="entrata">Pagata</Badge>
        ) : r.scaduta ? (
          <Badge tono="uscita">Morosa</Badge>
        ) : (
          <Badge tono="avviso">{r.stato === 'parziale' ? 'Parziale' : 'Da pagare'}</Badge>
        ),
    },
    {
      id: 'azione',
      titolo: '',
      ordinabile: false,
      esporta: false,
      cella: (r) =>
        r.residuo > 0 && esercizio.stato === 'aperto' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              azioni.nuovoPagamentoQuota(r.socioId);
            }}
          >
            Registra
          </Button>
        ) : null,
    },
  ];

  const stampaSolleciti = (lista: Riga[]) =>
    salvaPdf(
      `Solleciti quote ${esercizio.nome}`,
      pdfSolleciti(
        ente,
        lista.map((r) => ({ socio: r.socio, residuo: r.residuo })),
        { esercizio: esercizio.nome, scadenza: dati?.quota?.scadenza ?? esercizio.dataFine, iban },
      ),
    );

  return (
    <div>
      <PageHeader
        titolo="Quote associative"
        descrizione={`Esercizio ${esercizio.nome}`}
        azioni={
          esercizio.stato === 'aperto' && (
            <Button onClick={() => azioni.nuovoPagamentoQuota()}>
              <Plus /> Registra pagamento
            </Button>
          )
        }
      />
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Quota annuale</span>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setModifica(true)}
              aria-label="Modifica quota"
              disabled={esercizio.stato === 'chiuso'}
            >
              <Pencil />
            </Button>
          </div>
          {dati?.quota ? (
            <>
              <div className="text-2xl font-semibold tabular">{formatEuro(dati.quota.importo)}</div>
              <div className="text-sm text-muted-foreground">
                da versare entro il {formatData(dati.quota.scadenza)}
              </div>
            </>
          ) : (
            <Button variant="link" onClick={() => setModifica(true)}>
              Imposta la quota
            </Button>
          )}
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">Incassato</div>
          <div className="text-2xl font-semibold text-entrata tabular">{formatEuro(incassato)}</div>
          <div className="text-sm text-muted-foreground">su {formatEuro(atteso)} attesi</div>
        </Card>
        <Card className="p-5">
          <div className="text-sm text-muted-foreground">
            <Termine id="morosi">Soci morosi</Termine>
          </div>
          <div className="text-2xl font-semibold tabular">{morosi.length}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!morosi.length}
              onClick={() => void stampaSolleciti(morosi)}
            >
              <Mail /> Lettere di sollecito
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!morosi.length}
              onClick={() =>
                void salvaPdf(
                  `Morosi ${esercizio.nome}`,
                  pdfElencoMorosi(
                    ente,
                    morosi.map((r) => ({
                      nominativo: r.socio.nominativo,
                      tessera: r.socio.numeroTessera,
                      residuo: r.residuo,
                      email: r.socio.persona.email,
                      telefono: r.socio.persona.telefono,
                    })),
                    esercizio.nome,
                  ),
                )
              }
            >
              <Printer /> Elenco
            </Button>
          </div>
        </Card>
      </div>
      <Tabella
        dati={dati?.righe}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport={`Quote ${esercizio.nome}`}
        segnapostoCerca="Cerca socio…"
        onRiga={(r) => azioni.modificaSocio(r.socioId)}
        filtroIniziale={params.get('filtro')}
        filtri={[
          { id: 'pagate', etichetta: 'Pagate', test: (r) => r.stato === 'pagata' },
          { id: 'dapagare', etichetta: 'Da pagare', test: (r) => r.residuo > 0 && !r.scaduta },
          { id: 'morosi', etichetta: 'Morosi', test: (r) => r.residuo > 0 && r.scaduta },
        ]}
        vuoto={
          <StatoVuoto
            icona={IdCard}
            titolo="Nessun socio tenuto alla quota"
            testo="Qui compariranno i soci ammessi entro la fine dell'esercizio."
          />
        }
      />
      <Dialog open={modifica} onOpenChange={setModifica}>
        <DialogContent
          titolo={`Quota associativa ${esercizio.nome}`}
          descrizione="Importo che ogni socio deve versare per l'esercizio."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etichetta="Importo">
              <ImportoInput valore={importo} onValore={setImporto} />
            </Campo>
            <Campo etichetta="Scadenza">
              <DataInput value={scadenza} onChange={(e) => setScadenza(e.target.value)} />
            </Campo>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModifica(false)}>
              Annulla
            </Button>
            <Button
              disabled={!importo || !scadenza}
              onClick={async () => {
                await esegui(
                  () => impostaQuota(db, { esercizioId: esercizio.id, importo: importo!, scadenza }),
                  'Quota salvata',
                );
                setModifica(false);
              }}
            >
              Salva
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
