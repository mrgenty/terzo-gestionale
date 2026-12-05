// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { useSearchParams } from 'react-router-dom';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { toast } from 'sonner';
import { HandHeart, History, Printer, ShieldAlert, ShieldCheck, UserPlus } from 'lucide-react';
import {
  elencoVolontari,
  salvaVolontario,
  storicoVolontario,
  verificaRegistroVolontari,
  type VolontarioEsteso,
  type VoceStoricoVolontari,
} from '@/data/repo/registri';
import { creaPersona, elencoPersone, elencoSoci, PERSONA_VUOTA } from '@/data/repo/soci';
import { verificaAssicurazioni, volontarioAttivo, ETICHETTE_PROBLEMA } from '@/domain/volontari';
import { aggiungiGiorni, formatData, oggiISO } from '@/domain/date';
import { Button } from '@/ui/button';
import { Avviso, Badge, PageHeader, StatoVuoto } from '@/ui/misc';
import { Campo, DataInput, Input, Textarea } from '@/ui/form';
import { SheetContent } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { esegui, useApp, useDati } from '@/app/stato';
import { SceltaPersona } from '@/app/pannelli/SceltaPersona';
import { salvaPdf } from '@/lib/salva';
import { pdfRegistroVolontari } from '@/lib/pdf/documenti';

const ETICHETTE_OPERAZIONE: Record<VoceStoricoVolontari['operazione'], string> = {
  iscrizione: 'Iscrizione',
  modifica: 'Modifica',
  cancellazione: 'Cancellazione (fine attività)',
  riattivazione: 'Riattivazione',
};

export function Volontari() {
  const { ente } = useApp();
  const [params] = useSearchParams();
  const oggi = oggiISO();
  const { dati, caricamento } = useDati(async (d) => ({
    volontari: await elencoVolontari(d),
    persone: await elencoPersone(d),
    soci: await elencoSoci(d),
    verifica: await verificaRegistroVolontari(d),
  }));
  const [aperto, setAperto] = React.useState<VolontarioEsteso | 'nuovo' | null>(null);
  const problemi = new Map(
    verificaAssicurazioni(dati?.volontari ?? [], oggi, aggiungiGiorni(oggi, 30)).map((p) => [
      p.volontario.id,
      p.problema,
    ]),
  );
  const attivi = (dati?.volontari ?? []).filter((v) => volontarioAttivo(v, oggi));
  const senza = attivi.filter((v) => problemi.get(v.id) === 'mancante' || problemi.get(v.id) === 'scaduta');

  const colonne: ColonnaTabella<VolontarioEsteso>[] = [
    {
      id: 'numero',
      titolo: 'N.',
      valore: (v) => v.numero,
      cella: (v) => <span className="tabular text-muted-foreground">{v.numero}</span>,
    },
    {
      id: 'nome',
      titolo: 'Volontario',
      valore: (v) => v.nominativo,
      cella: (v) => <span className="font-medium">{v.nominativo}</span>,
    },
    {
      id: 'attivita',
      titolo: 'Attività svolte',
      avvolgi: true,
      valore: (v) => v.attivita,
      cella: (v) => <span className="line-clamp-2 text-sm">{v.attivita}</span>,
    },
    {
      id: 'inizio',
      titolo: 'Dal',
      valore: (v) => v.dataInizio,
      tipo: 'data',
      cella: (v) => <span className="tabular">{formatData(v.dataInizio)}</span>,
    },
    {
      id: 'fine',
      titolo: 'Al',
      valore: (v) => v.dataFine,
      tipo: 'data',
      cella: (v) => <span className="tabular">{formatData(v.dataFine) || '—'}</span>,
      nascondiSotto: 'lg',
    },
    {
      id: 'ass',
      titolo: 'Assicurazione',
      valore: (v) => v.assicurazioneCompagnia,
      cella: (v) => {
        const p = problemi.get(v.id);
        if (!volontarioAttivo(v, oggi)) return <Badge>Non attivo</Badge>;
        if (p) return <Badge tono={p === 'in_scadenza' ? 'avviso' : 'uscita'}>{ETICHETTE_PROBLEMA[p]}</Badge>;
        return (
          <span className="text-sm">
            {v.assicurazioneCompagnia}
            {v.assicurazioneScadenza && (
              <span className="text-muted-foreground"> · fino al {formatData(v.assicurazioneScadenza)}</span>
            )}
          </span>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        titolo="Registro dei volontari"
        descrizione="Volontari non occasionali (art. 17 CTS), con la copertura assicurativa obbligatoria (art. 18)"
        azioni={
          <>
            <Button
              variant="outline"
              disabled={!dati?.volontari.length}
              onClick={() =>
                dati &&
                void salvaPdf(
                  `Registro volontari - ${ente.denominazione}`,
                  pdfRegistroVolontari(ente, dati.volontari, dati.verifica),
                )
              }
            >
              <Printer /> Stampa registro
            </Button>
            <Button onClick={() => setAperto('nuovo')}>
              <UserPlus /> Nuovo volontario
            </Button>
          </>
        }
      />
      {dati && !dati.verifica.integro && (
        <Avviso tono="uscita" icona={ShieldAlert} className="mb-4" titolo="Il registro risulta alterato">
          Lo storico delle iscrizioni non corrisponde ai dati attuali: il file dell'ente è stato modificato
          fuori dal programma. Ripristina un backup precedente o conserva questa situazione come prova.{' '}
          {dati.verifica.problemi.slice(0, 3).join(' ')}
        </Avviso>
      )}
      <Avviso tono="info" icona={ShieldCheck} className="mb-4" titolo="Registro inalterabile">
        Le iscrizioni hanno un numero progressivo fisso e non si eliminano: per cancellare un volontario
        indica la data di fine attività. Ogni modifica resta nello storico. Per la data certa (DM 6/10/2021)
        firma digitalmente con marca temporale il registro stampato, oppure trascrivilo su un registro
        vidimato.
      </Avviso>
      {senza.length > 0 && (
        <Avviso
          tono="uscita"
          icona={ShieldAlert}
          className="mb-4"
          titolo={`${senza.length} volontari attivi senza copertura assicurativa valida`}
        >
          La legge richiede che tutti i volontari siano assicurati contro infortuni, malattie e responsabilità
          civile. Registra la polizza nella scheda di ciascuno: {senza.map((v) => v.nominativo).join(', ')}.
        </Avviso>
      )}
      <Tabella
        dati={dati?.volontari}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport="Volontari"
        segnapostoCerca="Cerca volontario o attività…"
        onRiga={(v) => setAperto(v)}
        filtroIniziale={params.get('filtro')}
        filtri={[
          { id: 'attivi', etichetta: 'Attivi', test: (v) => volontarioAttivo(v, oggi) },
          { id: 'assicurazione', etichetta: 'Problemi assicurazione', test: (v) => problemi.has(v.id) },
          { id: 'cessati', etichetta: 'Non più attivi', test: (v) => !volontarioAttivo(v, oggi) },
        ]}
        vuoto={
          <StatoVuoto
            icona={HandHeart}
            titolo="Nessun volontario registrato"
            testo="Registra chi presta attività di volontariato in modo non occasionale, anche se non è socio."
            azione={
              <Button onClick={() => setAperto('nuovo')}>
                <UserPlus /> Aggiungi il primo volontario
              </Button>
            }
          />
        }
      />
      <DialogPrimitive.Root open={aperto !== null} onOpenChange={(v) => !v && setAperto(null)}>
        {aperto !== null && dati && (
          <SchedaVolontario
            key={aperto === 'nuovo' ? 'nuovo' : aperto.id}
            volontario={aperto === 'nuovo' ? null : aperto}
            persone={dati.persone}
            sociPerPersona={new Map(dati.soci.map((s) => [s.personaId, s.id]))}
            onChiudi={() => setAperto(null)}
          />
        )}
      </DialogPrimitive.Root>
    </div>
  );
}

function SchedaVolontario({
  volontario: v,
  persone,
  sociPerPersona,
  onChiudi,
}: {
  volontario: VolontarioEsteso | null;
  persone: Awaited<ReturnType<typeof elencoPersone>>;
  sociPerPersona: Map<number, number>;
  onChiudi: () => void;
}) {
  const { db } = useApp();
  const [storico, setStorico] = React.useState<VoceStoricoVolontari[]>([]);
  React.useEffect(() => {
    if (v) void storicoVolontario(db, v.id).then(setStorico);
  }, [db, v]);
  const [personaId, setPersonaId] = React.useState<number | null>(v?.personaId ?? null);
  const [nuova, setNuova] = React.useState({ nome: '', cognome: '', codiceFiscale: '' });
  const [modo, setModo] = React.useState<'esistente' | 'nuova'>('esistente');
  const [f, setF] = React.useState({
    dataInizio: v?.dataInizio ?? oggiISO(),
    dataFine: v?.dataFine ?? '',
    attivita: v?.attivita ?? '',
    assicurazioneCompagnia: v?.assicurazioneCompagnia ?? '',
    assicurazionePolizza: v?.assicurazionePolizza ?? '',
    assicurazioneScadenza: v?.assicurazioneScadenza ?? '',
    note: v?.note ?? '',
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });
  const salva = async () => {
    const ok = await esegui(async () => {
      let pid = personaId;
      if (!v && modo === 'nuova')
        pid = await creaPersona(db, {
          ...PERSONA_VUOTA,
          ...nuova,
          codiceFiscale: nuova.codiceFiscale || null,
        });
      if (!pid) throw new Error('Scegli la persona');
      await salvaVolontario(db, {
        id: v?.id,
        personaId: pid,
        socioId: sociPerPersona.get(pid) ?? null,
        dataInizio: f.dataInizio,
        dataFine: f.dataFine || null,
        attivita: f.attivita,
        assicurazioneCompagnia: f.assicurazioneCompagnia || null,
        assicurazionePolizza: f.assicurazionePolizza || null,
        assicurazioneScadenza: f.assicurazioneScadenza || null,
        note: f.note || null,
      });
      return true;
    });
    if (ok) {
      toast.success(v ? 'Scheda aggiornata' : 'Volontario iscritto nel registro');
      onChiudi();
    }
  };
  return (
    <SheetContent
      titolo={v ? `${v.nominativo} · n. ${v.numero}` : 'Nuovo volontario'}
      descrizione="Registro dei volontari non occasionali"
    >
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => (e.preventDefault(), void salva())}>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {!v && (
            <Campo etichetta="Persona">
              {modo === 'esistente' ? (
                <div className="space-y-1">
                  <SceltaPersona
                    persone={persone.filter((p) => p.tipo === 'fisica')}
                    valore={personaId}
                    onValore={setPersonaId}
                  />
                  <Button type="button" variant="link" size="sm" onClick={() => setModo('nuova')}>
                    <UserPlus /> Non è in elenco: aggiungi persona
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                  <Input
                    placeholder="Nome"
                    aria-label="Nome"
                    value={nuova.nome}
                    onChange={(e) => setNuova({ ...nuova, nome: e.target.value })}
                  />
                  <Input
                    placeholder="Cognome"
                    aria-label="Cognome"
                    value={nuova.cognome}
                    onChange={(e) => setNuova({ ...nuova, cognome: e.target.value })}
                  />
                  <Input
                    className="col-span-2 uppercase"
                    placeholder="Codice fiscale"
                    aria-label="Codice fiscale"
                    value={nuova.codiceFiscale}
                    onChange={(e) => setNuova({ ...nuova, codiceFiscale: e.target.value })}
                  />
                </div>
              )}
            </Campo>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Campo etichetta="Inizio attività">
              <DataInput value={f.dataInizio} onChange={set('dataInizio')} required />
            </Campo>
            <Campo etichetta="Fine attività" aiuto="Lascia vuoto se è ancora attivo">
              <DataInput value={f.dataFine} onChange={set('dataFine')} />
            </Campo>
          </div>
          <Campo etichetta="Attività svolte">
            <Textarea
              value={f.attivita}
              onChange={set('attivita')}
              placeholder="Es. doposcuola, accompagnamento anziani…"
              className="min-h-16"
            />
          </Campo>
          <fieldset className="space-y-4 rounded-xl border p-4">
            <legend className="px-1 text-sm font-medium">Posizione assicurativa</legend>
            <Campo etichetta="Compagnia">
              <Input value={f.assicurazioneCompagnia} onChange={set('assicurazioneCompagnia')} />
            </Campo>
            <div className="grid grid-cols-2 gap-4">
              <Campo etichetta="Numero polizza">
                <Input value={f.assicurazionePolizza} onChange={set('assicurazionePolizza')} />
              </Campo>
              <Campo etichetta="Valida fino al">
                <DataInput value={f.assicurazioneScadenza} onChange={set('assicurazioneScadenza')} />
              </Campo>
            </div>
          </fieldset>
          <Campo etichetta="Note">
            <Textarea value={f.note} onChange={set('note')} className="min-h-16" />
          </Campo>
          {storico.length > 0 && (
            <section className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-medium">
                <History className="size-4" /> Storico del registro
              </h3>
              <ol className="space-y-1 text-sm text-muted-foreground">
                {storico.map((s) => (
                  <li key={s.id} className="flex justify-between gap-3">
                    <span>{ETICHETTE_OPERAZIONE[s.operazione]}</span>
                    <span className="tabular">{new Date(s.quando).toLocaleString('it-IT')}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <div className="flex items-center gap-2 border-t bg-muted/40 px-6 py-4">
          <Button type="button" variant="outline" className="ml-auto" onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="submit">Salva</Button>
        </div>
      </form>
    </SheetContent>
  );
}
