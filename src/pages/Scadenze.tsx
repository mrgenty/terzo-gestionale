// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { CalendarClock, CalendarPlus, Repeat, Sparkles, Trash2 } from 'lucide-react';
import { scadenzario, type VoceScadenzario } from '@/data/repo/scadenzario';
import { completaScadenza, eliminaScadenza, salvaScadenza } from '@/data/repo/registri';
import { leggiImpostazione, scriviImpostazione } from '@/data/repo/ente';
import { urgenza } from '@/domain/scadenze';
import { differenzaGiorni, formatData, MESI_BREVI, oggiISO } from '@/domain/date';
import type { Scadenza } from '@/domain/types';
import { Button } from '@/ui/button';
import { Badge, Card, CardHeader, PageHeader, StatoVuoto } from '@/ui/misc';
import { Campo, Checkbox, DataInput, Input, Select, Textarea } from '@/ui/form';
import { Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { esegui, notificaConAnnulla, useApp, useDati } from '@/app/stato';

const CATEGORIE: { valore: Scadenza['categoria']; etichetta: string }[] = [
  { valore: 'bilancio', etichetta: 'Bilancio' },
  { valore: 'runts', etichetta: 'RUNTS' },
  { valore: 'fiscale', etichetta: 'Fiscale' },
  { valore: 'assicurazione', etichetta: 'Assicurazione' },
  { valore: 'cariche', etichetta: 'Cariche sociali' },
  { valore: 'altro', etichetta: 'Altro' },
];

export function Scadenze() {
  const { db } = useApp();
  const oggi = oggiISO();
  const { dati } = useDati(async (d) => ({
    voci: await scadenzario(d),
    cariche: await leggiImpostazione<string | null>(d, 'scadenzaCariche', null),
  }));
  const [mostraCompletate, setMostraCompletate] = React.useState(false);
  const [nuova, setNuova] = React.useState(false);
  const [f, setF] = React.useState({
    titolo: '',
    descrizione: '',
    data: oggi,
    ricorrenza: 'nessuna' as 'nessuna' | 'annuale',
    categoria: 'altro' as Scadenza['categoria'],
  });
  // le scadenze automatiche passate da più di 60 giorni non servono più: si vedono solo con «Mostra tutte»
  const voci = (dati?.voci ?? []).filter(
    (v) => mostraCompletate || (!v.completata && !(v.automatica && differenzaGiorni(v.data, oggi) > 60)),
  );
  const future = voci.filter((v) => v.data >= oggi || !v.completata);
  const gruppi = new Map<string, VoceScadenzario[]>();
  for (const v of future) {
    const k = v.data.slice(0, 7);
    gruppi.set(k, [...(gruppi.get(k) ?? []), v]);
  }
  const toggle = (v: VoceScadenzario) =>
    esegui(() =>
      completaScadenza(db, v.automatica ? { chiave: v.chiave } : { id: v.id }, !v.completata).then(
        () => true,
      ),
    );

  return (
    <div>
      <PageHeader
        titolo="Scadenze"
        descrizione="Le scadenze principali sono calcolate dai tuoi dati; puoi aggiungerne altre"
        azioni={
          <>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={mostraCompletate} onCheckedChange={(v) => setMostraCompletate(!!v)} /> Mostra
              anche completate e passate
            </label>
            <Button onClick={() => setNuova(true)}>
              <CalendarPlus /> Nuova scadenza
            </Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          {gruppi.size === 0 && (
            <Card>
              <StatoVuoto
                icona={CalendarClock}
                titolo="Nessuna scadenza"
                testo="Non ci sono scadenze da mostrare."
              />
            </Card>
          )}
          {[...gruppi].map(([mese, elenco]) => (
            <section key={mese}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' }).format(
                  new Date(`${mese}-15`),
                )}
              </h2>
              <Card className="divide-y">
                {elenco.map((v) => {
                  const u = urgenza(v.data, oggi);
                  const g = differenzaGiorni(oggi, v.data);
                  return (
                    <div
                      key={v.automatica ? v.chiave : `u${v.id}`}
                      className={cn('flex items-start gap-4 px-5 py-4', v.completata && 'opacity-60')}
                    >
                      <Checkbox
                        className="mt-2.5"
                        checked={v.completata}
                        onCheckedChange={() => void toggle(v)}
                        aria-label={`Segna come fatta: ${v.titolo}`}
                      />
                      <span
                        className={cn(
                          'flex size-11 shrink-0 flex-col items-center justify-center rounded-lg text-xs leading-tight',
                          v.completata
                            ? 'bg-muted text-muted-foreground'
                            : u === 'scaduta'
                              ? 'bg-uscita-soft text-uscita'
                              : u === 'imminente'
                                ? 'bg-avviso-soft text-avviso'
                                : 'bg-muted text-muted-foreground',
                        )}
                      >
                        <span className="text-base font-semibold">{v.data.slice(8, 10)}</span>
                        {MESI_BREVI[Number(v.data.slice(5, 7)) - 1]}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={cn('font-medium', v.completata && 'line-through')}>{v.titolo}</div>
                        <div className="text-sm text-muted-foreground">{v.descrizione}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <Badge>{CATEGORIE.find((c) => c.valore === v.categoria)?.etichetta}</Badge>
                          {v.automatica && (
                            <Badge tono="info">
                              <Sparkles /> automatica
                            </Badge>
                          )}
                          {!v.automatica && v.ricorrenza === 'annuale' && (
                            <Badge>
                              <Repeat /> ogni anno
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {!v.completata && (
                          <Badge tono={u === 'scaduta' ? 'uscita' : u === 'imminente' ? 'avviso' : 'neutro'}>
                            {g < 0 ? `scaduta da ${-g} gg` : g === 0 ? 'oggi' : `tra ${g} gg`}
                          </Badge>
                        )}
                        <span className="text-sm text-muted-foreground tabular">{formatData(v.data)}</span>
                        {!v.automatica && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Elimina scadenza"
                            onClick={async () => {
                              const ist = await esegui(() => eliminaScadenza(db, v.id));
                              if (ist) notificaConAnnulla(db, 'Scadenza eliminata', ist);
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </Card>
            </section>
          ))}
        </div>
        <Card className="h-fit">
          <CardHeader
            titolo="Cariche sociali"
            descrizione="Indica quando scade il mandato del consiglio direttivo: comparirà tra le scadenze."
          />
          <div className="px-5 pb-5">
            <DataInput
              aria-label="Scadenza delle cariche sociali"
              value={dati?.cariche ?? ''}
              onChange={(e) =>
                void esegui(() =>
                  scriviImpostazione(db, 'scadenzaCariche', e.target.value || null).then(() => true),
                )
              }
            />
            <MesiApprovazione />
          </div>
        </Card>
      </div>
      <Dialog open={nuova} onOpenChange={setNuova}>
        <DialogContent titolo="Nuova scadenza">
          <div className="grid gap-4">
            <Campo etichetta="Titolo">
              <Input
                autoFocus
                value={f.titolo}
                onChange={(e) => setF({ ...f, titolo: e.target.value })}
                placeholder="Es. Rinnovo affiliazione"
              />
            </Campo>
            <Campo etichetta="Descrizione">
              <Textarea
                className="min-h-16"
                value={f.descrizione}
                onChange={(e) => setF({ ...f, descrizione: e.target.value })}
              />
            </Campo>
            <div className="grid grid-cols-3 gap-3">
              <Campo etichetta="Data">
                <DataInput value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} />
              </Campo>
              <Campo etichetta="Si ripete">
                <Select
                  valore={f.ricorrenza}
                  onValore={(v) => setF({ ...f, ricorrenza: v as 'nessuna' | 'annuale' })}
                  opzioni={[
                    { valore: 'nessuna', etichetta: 'No' },
                    { valore: 'annuale', etichetta: 'Ogni anno' },
                  ]}
                />
              </Campo>
              <Campo etichetta="Tipo">
                <Select
                  valore={f.categoria}
                  onValore={(v) => setF({ ...f, categoria: v as Scadenza['categoria'] })}
                  opzioni={CATEGORIE}
                />
              </Campo>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNuova(false)}>
              Annulla
            </Button>
            <Button
              disabled={!f.titolo.trim()}
              onClick={async () => {
                const ok = await esegui(() => salvaScadenza(db, f).then(() => true), 'Scadenza aggiunta');
                if (ok) {
                  setNuova(false);
                  setF({ ...f, titolo: '', descrizione: '' });
                }
              }}
            >
              Aggiungi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MesiApprovazione() {
  const { db } = useApp();
  const { dati } = useDati((d) => leggiImpostazione<number>(d, 'mesiApprovazione', 4));
  return (
    <div className="mt-5 space-y-1.5">
      <div className="text-sm font-medium">Approvazione del bilancio entro</div>
      <Select
        aria-label="Mesi per l'approvazione del bilancio"
        valore={String(dati ?? 4)}
        onValore={(v) =>
          void esegui(() => scriviImpostazione(db, 'mesiApprovazione', Number(v)).then(() => true))
        }
        opzioni={[4, 6].map((n) => ({ valore: String(n), etichetta: `${n} mesi dalla chiusura` }))}
      />
      <p className="text-xs text-muted-foreground">Controlla il tuo statuto: di solito 4 mesi, a volte 6.</p>
    </div>
  );
}
