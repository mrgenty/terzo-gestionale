// SPDX-License-Identifier: EUPL-1.2
/** Registrazione del pagamento di una quota: genera automaticamente l'entrata in prima nota. */
import * as React from 'react';
import { toast } from 'sonner';
import { Info } from 'lucide-react';
import { oggiISO, compresaTra } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { elencoConti } from '@/data/repo/ente';
import {
  eliminaPagamentoQuota,
  registraPagamentoQuota,
  situazioneQuoteEsercizio,
  leggiQuota,
} from '@/data/repo/soci';
import { SheetContent } from '@/ui/overlay';
import { Button } from '@/ui/button';
import { Campo, DataInput, ImportoInput, Select } from '@/ui/form';
import { Avviso } from '@/ui/misc';
import { esegui, notificaConAnnulla, useApp, useDati } from '../stato';
import { SceltaPersona } from './SceltaPersona';

export function PannelloQuota({ socioId, onChiudi }: { socioId?: number; onChiudi: () => void }) {
  const { db, esercizi, esercizio: esercizioCorrente } = useApp();
  const aperti = esercizi.filter((e) => e.stato === 'aperto');
  const [esercizioId, setEsercizioId] = React.useState(
    (aperti.find((e) => e.id === esercizioCorrente.id) ?? aperti[aperti.length - 1] ?? esercizioCorrente).id,
  );
  const { dati } = useDati(
    async (d) => ({
      situazione: await situazioneQuoteEsercizio(d, esercizioId),
      quota: await leggiQuota(d, esercizioId),
      conti: await elencoConti(d, true),
    }),
    [esercizioId],
  );
  const [socio, setSocio] = React.useState<number | null>(socioId ?? null);
  const [importo, setImporto] = React.useState<number | null>(null);
  const es = esercizi.find((e) => e.id === esercizioId)!;
  const [data, setData] = React.useState(
    compresaTra(oggiISO(), es.dataInizio, es.dataFine) ? oggiISO() : es.dataInizio,
  );
  const [contoId, setContoId] = React.useState<number | null>(null);
  const [salvataggio, setSalvataggio] = React.useState(false);

  const sit = dati?.situazione.find((s) => s.socioId === socio);
  React.useEffect(() => {
    if (sit) setImporto(sit.residuo || dati?.quota?.importo || null);
    else if (dati?.quota) setImporto(dati.quota.importo);
  }, [sit, dati?.quota]);
  React.useEffect(() => {
    if (!contoId && dati?.conti.length)
      setContoId((dati.conti.find((c) => c.tipo === 'cassa') ?? dati.conti[0]).id);
  }, [dati?.conti, contoId]);

  const persone = (dati?.situazione ?? []).map((s) => ({
    ...s.socio.persona,
    id: s.socioId,
    extra: `${s.socio.numeroTessera ?? ''}`,
  }));

  const salva = async () => {
    if (!socio || !importo || !contoId) {
      toast.error('Scegli il socio, l’importo e il conto.');
      return;
    }
    setSalvataggio(true);
    const r = await esegui(() =>
      registraPagamentoQuota(db, { socioId: socio, esercizioId, importo, data, contoId }),
    );
    setSalvataggio(false);
    if (!r) return;
    toast.success(`Quota di ${formatEuro(importo)} registrata`, {
      description: 'Ho aggiunto anche l’entrata in prima nota.',
      action: {
        label: 'Annulla',
        onClick: async () => {
          const ist = await esegui(() => eliminaPagamentoQuota(db, r.pagamentoId));
          if (ist) notificaConAnnulla(db, 'Pagamento annullato', ist);
        },
      },
    });
    onChiudi();
  };

  return (
    <SheetContent
      titolo="Registra pagamento quota"
      descrizione="L'entrata viene registrata automaticamente in prima nota"
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void salva();
        }}
      >
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {!aperti.length && <Avviso tono="avviso" titolo="Nessun esercizio aperto" />}
          <Campo etichetta="Esercizio">
            <Select
              valore={String(esercizioId)}
              onValore={(v) => setEsercizioId(Number(v))}
              opzioni={aperti.map((e) => ({ valore: String(e.id), etichetta: e.nome }))}
            />
          </Campo>
          <Campo etichetta="Socio">
            <SceltaPersona
              persone={persone}
              valore={socio}
              onValore={setSocio}
              dettaglio={(p) => {
                const s = dati?.situazione.find((x) => x.socioId === p.id);
                if (!s) return null;
                return `${s.socio.numeroTessera ? `Tessera ${s.socio.numeroTessera} · ` : ''}${s.stato === 'pagata' ? 'già pagata' : `da versare ${formatEuro(s.residuo)}`}`;
              }}
            />
          </Campo>
          {sit && sit.stato === 'pagata' && (
            <Avviso tono="info" icona={Info}>
              Questo socio ha già pagato la quota {es.nome}. Puoi comunque registrare un versamento
              aggiuntivo.
            </Avviso>
          )}
          {!dati?.quota && (
            <Avviso tono="avviso" icona={Info}>
              Non hai impostato la quota per l'esercizio {es.nome}: puoi farlo nella pagina Quote.
            </Avviso>
          )}
          <Campo etichetta="Importo">
            <ImportoInput valore={importo} onValore={setImporto} grande />
          </Campo>
          <div className="grid grid-cols-2 gap-4">
            <Campo etichetta="Data del pagamento">
              <DataInput value={data} onChange={(e) => setData(e.target.value)} />
            </Campo>
            <Campo etichetta="Incassata su">
              <Select
                valore={contoId ? String(contoId) : undefined}
                onValore={(v) => setContoId(Number(v))}
                opzioni={(dati?.conti ?? []).map((c) => ({ valore: String(c.id), etichetta: c.nome }))}
              />
            </Campo>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t bg-muted/40 px-6 py-4">
          <Button type="button" variant="outline" onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="submit" variant="entrata" caricamento={salvataggio}>
            Registra quota
          </Button>
        </div>
      </form>
    </SheetContent>
  );
}
