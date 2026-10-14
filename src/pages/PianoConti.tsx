// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { toast } from 'sonner';
import { ArrowDownLeft, ArrowUpRight, Plus } from 'lucide-react';
import { aggiornaCategoria, creaCategoria, elencoCategorie, usoCategorie } from '@/data/repo/ente';
import { ICONE_CATEGORIE } from '@/domain/config/pianoDeiConti';
import { VOCI_D, descriviVoce, TITOLI_SEZIONE_BREVI } from '@/domain/config/modelloD';
import type { Categoria, TipoCategoria } from '@/domain/types';
import { Button } from '@/ui/button';
import { Badge, Card, PageHeader, Tabs, TabsList, TabsTrigger, Termine } from '@/ui/misc';
import { Campo, Input, Select, Switch } from '@/ui/form';
import { Dialog, DialogContent, DialogFooter, Popover, PopoverContent, PopoverTrigger } from '@/ui/overlay';
import { IconaCategoria, ICONE } from '@/ui/icona';
import { cn } from '@/ui/cn';
import { esegui, useApp, useDati } from '@/app/stato';

function opzioniVoci(tipo: TipoCategoria) {
  return VOCI_D.filter((v) => (tipo === 'entrata' ? v.lato === 'entrate' : v.lato === 'uscite')).map((v) => ({
    valore: v.codice,
    etichetta: descriviVoce(v.codice),
    descrizione: v.sezione === 'IMP' ? undefined : TITOLI_SEZIONE_BREVI[v.sezione],
  }));
}

function SceltaIcona({
  valore,
  tipo,
  onValore,
}: {
  valore: string;
  tipo: TipoCategoria;
  onValore: (v: string) => void;
}) {
  const [aperta, setAperta] = React.useState(false);
  return (
    <Popover open={aperta} onOpenChange={setAperta}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Cambia icona"
          className="rounded-lg hover:ring-2 hover:ring-primary/30"
        >
          <IconaCategoria nome={valore} tipo={tipo} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="grid w-72 grid-cols-8 gap-1 p-2">
        {ICONE_CATEGORIE.filter((n) => ICONE[n]).map((n) => {
          const I = ICONE[n];
          return (
            <button
              key={n}
              type="button"
              aria-label={n}
              onClick={() => {
                onValore(n);
                setAperta(false);
              }}
              className={cn(
                'flex size-8 items-center justify-center rounded-md hover:bg-accent',
                n === valore && 'bg-primary-soft text-primary',
              )}
            >
              <I className="size-4" />
            </button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

export function PianoConti() {
  const { db } = useApp();
  const [tipo, setTipo] = React.useState<TipoCategoria>('uscita');
  const { dati } = useDati(async (d) => ({
    categorie: await elencoCategorie(d),
    uso: await usoCategorie(d),
  }));
  const [nuova, setNuova] = React.useState(false);
  const [f, setF] = React.useState({ nome: '', voceD: '', icona: 'circle-dot', paroleChiave: '' });
  const elenco = (dati?.categorie ?? []).filter((c) => c.tipo === tipo);
  const aggiorna = (c: Categoria, v: Partial<Categoria>) =>
    esegui(() => aggiornaCategoria(db, c.id, v).then(() => true));

  return (
    <div className="max-w-5xl">
      <PageHeader
        titolo="Piano dei conti"
        descrizione="Le categorie che usi per registrare i movimenti. Ognuna finisce in una voce del rendiconto ministeriale."
        azioni={
          <Button
            onClick={() => {
              setF({ nome: '', voceD: '', icona: 'circle-dot', paroleChiave: '' });
              setNuova(true);
            }}
          >
            <Plus /> Nuova categoria
          </Button>
        }
      />
      <Tabs value={tipo} onValueChange={(v) => setTipo(v as TipoCategoria)} className="mb-4">
        <TabsList>
          <TabsTrigger value="uscita">
            <ArrowUpRight /> Uscite
          </TabsTrigger>
          <TabsTrigger value="entrata">
            <ArrowDownLeft /> Entrate
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <Card className="divide-y">
        <div className="grid grid-cols-[auto_1fr_minmax(16rem,22rem)_5rem_4rem] items-center gap-4 bg-muted/50 px-5 py-2 text-sm font-medium text-muted-foreground">
          <span className="w-9" />
          <span>Categoria</span>
          <span>
            <Termine id="voceMinisteriale">Voce del rendiconto</Termine>
          </span>
          <span className="text-right">Movimenti</span>
          <span className="text-center">Attiva</span>
        </div>
        {elenco.map((c) => (
          <div
            key={c.id}
            className={cn(
              'grid grid-cols-[auto_1fr_minmax(16rem,22rem)_5rem_4rem] items-center gap-4 px-5 py-2.5',
              !c.attiva && 'opacity-55',
            )}
          >
            <SceltaIcona valore={c.icona} tipo={c.tipo} onValore={(v) => void aggiorna(c, { icona: v })} />
            <div className="min-w-0">
              <Input
                defaultValue={c.nome}
                aria-label="Nome della categoria"
                className="h-9 border-transparent bg-transparent px-2 font-medium hover:border-input focus:bg-card"
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== c.nome &&
                  void aggiorna(c, { nome: e.target.value.trim() })
                }
              />
              {c.ruolo && (
                <Badge tono="info" className="ml-2">
                  collegata a {c.ruolo === 'quote' ? 'Quote' : 'Donazioni'}
                </Badge>
              )}
            </div>
            <Select
              aria-label={`Voce del rendiconto per ${c.nome}`}
              valore={c.voceD}
              onValore={(v) => void aggiorna(c, { voceD: v })}
              opzioni={opzioniVoci(c.tipo)}
              className="h-9 text-sm"
            />
            <span className="text-right text-sm text-muted-foreground tabular">
              {dati?.uso.get(c.id) ?? 0}
            </span>
            <div className="flex justify-center">
              <Switch
                checked={c.attiva}
                onCheckedChange={(v) => void aggiorna(c, { attiva: v })}
                aria-label={`Categoria ${c.nome} attiva`}
              />
            </div>
          </div>
        ))}
      </Card>
      <p className="mt-3 text-sm text-muted-foreground">
        Le categorie non usate si possono disattivare: spariranno dagli elenchi ma i movimenti già registrati
        restano. Il Modello E si ottiene raggruppando automaticamente le voci del Modello D.
      </p>
      <Dialog open={nuova} onOpenChange={setNuova}>
        <DialogContent titolo={`Nuova categoria di ${tipo === 'entrata' ? 'entrata' : 'uscita'}`}>
          <div className="grid gap-4">
            <div className="flex items-end gap-3">
              <SceltaIcona valore={f.icona} tipo={tipo} onValore={(v) => setF({ ...f, icona: v })} />
              <Campo etichetta="Nome" className="flex-1">
                <Input
                  autoFocus
                  value={f.nome}
                  onChange={(e) => setF({ ...f, nome: e.target.value })}
                  placeholder="Es. Spese per la sagra"
                />
              </Campo>
            </div>
            <Campo etichetta="Voce del rendiconto" aiuto="Dove finiscono questi movimenti nel Modello D.">
              <Select
                valore={f.voceD || undefined}
                onValore={(v) => setF({ ...f, voceD: v })}
                opzioni={opzioniVoci(tipo)}
              />
            </Campo>
            <Campo
              etichetta="Parole chiave (facoltative)"
              aiuto="Separate da virgola: servono a suggerire la categoria mentre scrivi la descrizione."
            >
              <Input
                value={f.paroleChiave}
                onChange={(e) => setF({ ...f, paroleChiave: e.target.value })}
                placeholder="sagra, stand, griglia"
              />
            </Campo>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNuova(false)}>
              Annulla
            </Button>
            <Button
              disabled={!f.nome.trim() || !f.voceD}
              onClick={async () => {
                const id = await esegui(() =>
                  creaCategoria(db, {
                    nome: f.nome.trim(),
                    tipo,
                    voceD: f.voceD,
                    icona: f.icona,
                    paroleChiave: f.paroleChiave,
                  }),
                );
                if (id) {
                  toast.success('Categoria creata');
                  setNuova(false);
                }
              }}
            >
              Crea categoria
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
