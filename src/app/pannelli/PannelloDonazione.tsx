// SPDX-License-Identifier: EUPL-1.2
/** Registrazione di un'erogazione liberale (denaro o beni) con ricevuta numerata. */
import * as React from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Info, UserPlus } from 'lucide-react';
import { oggiISO } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { METODI_PAGAMENTO, type MetodoPagamento, type TipoDonazione } from '@/domain/types';
import { elencoConti } from '@/data/repo/ente';
import { creaPersona, elencoPersone, PERSONA_VUOTA } from '@/data/repo/soci';
import { registraDonazione } from '@/data/repo/registri';
import { SheetContent } from '@/ui/overlay';
import { Button } from '@/ui/button';
import { Campo, DataInput, ImportoInput, Input, Interruttore, Select, Textarea } from '@/ui/form';
import { Avviso, Termine } from '@/ui/misc';
import { esegui, useApp, useDati } from '../stato';
import { SceltaPersona } from './SceltaPersona';
import { scaricaRicevuta } from '@/pages/Donazioni';

export function PannelloDonazione({ personaId, onChiudi }: { personaId?: number; onChiudi: () => void }) {
  const { db, ente } = useApp();
  const { dati } = useDati(async (d) => ({
    persone: await elencoPersone(d),
    conti: await elencoConti(d, true),
  }));
  const [persona, setPersona] = React.useState<number | null>(personaId ?? null);
  const [nuova, setNuova] = React.useState(false);
  const [nuovaP, setNuovaP] = React.useState({
    nome: '',
    cognome: '',
    codiceFiscale: '',
    indirizzo: '',
    comune: '',
  });
  const [tipo, setTipo] = React.useState<TipoDonazione>('denaro');
  const [importo, setImporto] = React.useState<number | null>(null);
  const [metodo, setMetodo] = React.useState<MetodoPagamento>('bonifico');
  const [contoId, setContoId] = React.useState<number | null>(null);
  const [data, setData] = React.useState(oggiISO());
  const [beni, setBeni] = React.useState('');
  const [finalita, setFinalita] = React.useState('');
  const [ricevuta, setRicevuta] = React.useState(true);
  const [salvataggio, setSalvataggio] = React.useState(false);
  React.useEffect(() => {
    if (!dati?.conti.length) return;
    const pref =
      metodo === 'contanti'
        ? dati.conti.find((c) => c.tipo === 'cassa')
        : dati.conti.find((c) => c.tipo !== 'cassa');
    setContoId((pref ?? dati.conti[0]).id);
  }, [dati?.conti, metodo]);
  const tracciabile = METODI_PAGAMENTO.find((m) => m.valore === metodo)?.tracciabile;

  const salva = async () => {
    if ((!persona && !nuova) || !importo) {
      toast.error('Indica il donatore e l’importo.');
      return;
    }
    setSalvataggio(true);
    const id = await esegui(async () => {
      let pid = persona;
      if (nuova)
        pid = await creaPersona(db, {
          ...PERSONA_VUOTA,
          nome: nuovaP.nome,
          cognome: nuovaP.cognome,
          codiceFiscale: nuovaP.codiceFiscale || null,
          indirizzo: nuovaP.indirizzo || null,
          comune: nuovaP.comune || null,
        });
      return registraDonazione(db, {
        personaId: pid!,
        data,
        tipo,
        importo,
        descrizioneBeni: tipo === 'beni' ? beni : null,
        metodo: tipo === 'denaro' ? metodo : null,
        contoId: tipo === 'denaro' ? contoId : null,
        finalita: finalita || null,
        emettiRicevuta: ricevuta,
      });
    });
    setSalvataggio(false);
    if (id === undefined) return;
    toast.success(`Donazione di ${formatEuro(importo)} registrata`, {
      description:
        tipo === 'denaro'
          ? 'Ho aggiunto anche l’entrata in prima nota.'
          : 'Le donazioni di beni non sono movimenti di cassa.',
      action: ricevuta
        ? { label: 'Scarica ricevuta', onClick: () => void scaricaRicevuta(db, ente, id) }
        : undefined,
      duration: 8000,
    });
    onChiudi();
  };

  return (
    <SheetContent
      titolo="Nuova donazione"
      descrizione={<Termine id="erogazioneLiberale">Erogazione liberale</Termine>}
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void salva();
        }}
      >
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <Campo etichetta="Donatore">
            {nuova ? (
              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                <Input
                  placeholder="Nome"
                  value={nuovaP.nome}
                  onChange={(e) => setNuovaP({ ...nuovaP, nome: e.target.value })}
                  aria-label="Nome"
                />
                <Input
                  placeholder="Cognome"
                  value={nuovaP.cognome}
                  onChange={(e) => setNuovaP({ ...nuovaP, cognome: e.target.value })}
                  aria-label="Cognome"
                />
                <Input
                  className="col-span-2 uppercase"
                  placeholder="Codice fiscale (serve per la detrazione)"
                  value={nuovaP.codiceFiscale}
                  onChange={(e) => setNuovaP({ ...nuovaP, codiceFiscale: e.target.value })}
                  aria-label="Codice fiscale"
                />
                <Input
                  placeholder="Indirizzo"
                  value={nuovaP.indirizzo}
                  onChange={(e) => setNuovaP({ ...nuovaP, indirizzo: e.target.value })}
                  aria-label="Indirizzo"
                />
                <Input
                  placeholder="Comune"
                  value={nuovaP.comune}
                  onChange={(e) => setNuovaP({ ...nuovaP, comune: e.target.value })}
                  aria-label="Comune"
                />
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="col-span-2 justify-start"
                  onClick={() => setNuova(false)}
                >
                  Scegli invece una persona già registrata
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <SceltaPersona persone={dati?.persone ?? []} valore={persona} onValore={setPersona} />
                <Button type="button" variant="link" size="sm" onClick={() => setNuova(true)}>
                  <UserPlus /> Nuovo donatore
                </Button>
              </div>
            )}
          </Campo>
          <Campo etichetta="Cosa è stato donato">
            <Select
              valore={tipo}
              onValore={(v) => setTipo(v as TipoDonazione)}
              opzioni={[
                { valore: 'denaro', etichetta: 'Denaro' },
                { valore: 'beni', etichetta: 'Beni (in natura)' },
              ]}
            />
          </Campo>
          <Campo etichetta={tipo === 'denaro' ? 'Importo' : 'Valore dei beni'}>
            <ImportoInput valore={importo} onValore={setImporto} grande />
          </Campo>
          {tipo === 'beni' && (
            <Campo etichetta="Descrizione dei beni">
              <Textarea
                value={beni}
                onChange={(e) => setBeni(e.target.value)}
                placeholder="Es. 20 risme di carta, un computer portatile…"
              />
            </Campo>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Campo etichetta="Data">
              <DataInput value={data} onChange={(e) => setData(e.target.value)} />
            </Campo>
            {tipo === 'denaro' && (
              <Campo etichetta="Come è stata pagata">
                <Select
                  valore={metodo}
                  onValore={(v) => setMetodo(v as MetodoPagamento)}
                  opzioni={METODI_PAGAMENTO.map((m) => ({ valore: m.valore, etichetta: m.etichetta }))}
                />
              </Campo>
            )}
          </div>
          {tipo === 'denaro' && (
            <Campo etichetta="Incassata su">
              <Select
                valore={contoId ? String(contoId) : undefined}
                onValore={(v) => setContoId(Number(v))}
                opzioni={(dati?.conti ?? []).map((c) => ({ valore: String(c.id), etichetta: c.nome }))}
              />
            </Campo>
          )}
          {tipo === 'denaro' && !tracciabile && (
            <Avviso tono="avviso" icona={AlertTriangle} titolo="Pagamento non tracciabile">
              Le donazioni in contanti non danno diritto a detrazioni o deduzioni fiscali: la ricevuta lo
              indicherà.
            </Avviso>
          )}
          <Campo etichetta="Finalità (facoltativa)">
            <Input
              value={finalita}
              onChange={(e) => setFinalita(e.target.value)}
              placeholder="Es. progetto doposcuola"
            />
          </Campo>
          <Interruttore
            etichetta="Emetti ricevuta numerata"
            descrizione="Il numero è progressivo per anno e non si può riutilizzare."
            checked={ricevuta}
            onChange={setRicevuta}
          />
          {tipo === 'beni' && (
            <Avviso tono="info" icona={Info}>
              Le donazioni di beni non sono movimenti di cassa: non compaiono nel rendiconto per cassa.
            </Avviso>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t bg-muted/40 px-6 py-4">
          <Button type="button" variant="outline" onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="submit" variant="entrata" caricamento={salvataggio}>
            Registra donazione
          </Button>
        </div>
      </form>
    </SheetContent>
  );
}
