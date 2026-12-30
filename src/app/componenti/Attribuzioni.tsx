// SPDX-License-Identifier: EUPL-1.2
/**
 * Attribuzione dei movimenti a eventi, raccolte fondi e 5 per mille: dal movimento (pannello)
 * oppure dalla scheda dell'evento/raccolta/annualità (scelta multipla di movimenti).
 */
import * as React from 'react';
import { toast } from 'sonner';
import { Check, Plus, Search, Trash2 } from 'lucide-react';
import { ETICHETTE_AMBITO, type Ambito } from '@/domain/attribuzioni';
import {
  VOCI_ONERI_RACCOLTA,
  VOCI_PROVENTI_RACCOLTA,
  voceRaccoltaPredefinita,
} from '@/domain/config/raccolteFondi';
import { VOCI_5X1000_SPESA } from '@/domain/config/cinquePerMille';
import { formatData } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { latoMovimento } from '@/domain/storni';
import { normalizza } from '@/domain/suggerimento';
import type { TipoMovimento } from '@/domain/types';
import { elencoMovimenti, type MovimentoEsteso } from '@/data/repo/movimenti';
import {
  elencoCinquePerMille,
  elencoEventi,
  elencoRaccolte,
  imputazioniMovimento,
  rimuoviImputazione,
  salvaImputazione,
  MODULI_PREDEFINITI,
  type ModuliEnte,
} from '@/data/repo/gestione';
import { leggiImpostazione } from '@/data/repo/ente';
import { Button } from '@/ui/button';
import { Checkbox, ImportoInput, Input, Select } from '@/ui/form';
import { Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Badge } from '@/ui/misc';
import { cn } from '@/ui/cn';
import { esegui, notificaConAnnulla, useApp, useDati } from '../stato';

export function useModuli(): ModuliEnte {
  const { dati } = useDati((d) => leggiImpostazione<ModuliEnte>(d, 'moduli', MODULI_PREDEFINITI));
  return dati ?? MODULI_PREDEFINITI;
}

export function vociPer(ambito: Ambito, tipo: TipoMovimento): { valore: string; etichetta: string }[] {
  if (ambito === 'raccolta') {
    return tipo === 'entrata'
      ? VOCI_PROVENTI_RACCOLTA.filter((v) => v.codice !== 'nonMonetarie').map((v) => ({
          valore: v.codice,
          etichetta: v.etichetta,
        }))
      : VOCI_ONERI_RACCOLTA.map((v) => ({ valore: v.codice, etichetta: v.etichetta }));
  }
  if (ambito === 'cinquepermille')
    return VOCI_5X1000_SPESA.map((v) => ({ valore: v.codice, etichetta: `${v.codice}. ${v.etichetta}` }));
  return [];
}

function vocePredefinita(ambito: Ambito, m: Pick<MovimentoEsteso, 'tipo' | 'storno' | 'categoriaNome'>) {
  if (ambito === 'raccolta')
    return voceRaccoltaPredefinita(latoMovimento(m) === 'entrata' ? 'entrata' : 'uscita', m.categoriaNome);
  if (ambito === 'cinquepermille') return '4.5';
  return null;
}

/** Nomi di eventi, raccolte e annualità per le scelte. */
export function useRiferimenti() {
  const moduli = useModuli();
  const { dati } = useDati(async (d) => ({
    eventi: await elencoEventi(d),
    raccolte: await elencoRaccolte(d),
    annualita: await elencoCinquePerMille(d),
  }));
  const opzioni = (ambito: Ambito) =>
    ambito === 'evento'
      ? (dati?.eventi ?? [])
          .filter((e) => e.stato !== 'annullato')
          .map((e) => ({ valore: String(e.id), etichetta: e.nome }))
      : ambito === 'raccolta'
        ? (dati?.raccolte ?? []).map((r) => ({ valore: String(r.id), etichetta: `${r.nome} (${r.tipo})` }))
        : (dati?.annualita ?? []).map((a) => ({
            valore: String(a.id),
            etichetta: `5 per mille – anno finanziario ${a.annoFinanziario}`,
          }));
  const nome = (ambito: Ambito, id: number) =>
    opzioni(ambito).find((o) => o.valore === String(id))?.etichetta ?? `#${id}`;
  const ambiti: Ambito[] = [
    'evento',
    'raccolta',
    ...(moduli.cinquePerMille ? (['cinquepermille'] as const) : []),
  ];
  return { opzioni, nome, ambiti };
}

/** Sezione del pannello movimento: a cosa è attribuito questo movimento. */
export function AttribuzioniMovimento({
  movimento,
  disabilitato,
}: {
  movimento: MovimentoEsteso;
  disabilitato?: boolean;
}) {
  const { db } = useApp();
  const rif = useRiferimenti();
  const { dati } = useDati((d) => imputazioniMovimento(d, movimento.id), [movimento.id]);
  const [nuova, setNuova] = React.useState<{
    ambito: Ambito;
    riferimentoId: string;
    importo: number | null;
    voce: string | null;
    daAccantonamento: boolean;
  } | null>(null);
  if (movimento.tipo === 'giroconto') return null;
  const salva = async () => {
    if (!nuova || !nuova.riferimentoId || !nuova.importo) return;
    const avvisi = await esegui(() =>
      salvaImputazione(db, {
        movimentoId: movimento.id,
        ambito: nuova.ambito,
        riferimentoId: Number(nuova.riferimentoId),
        importo: nuova.importo!,
        voce: nuova.voce,
        daAccantonamento: nuova.daAccantonamento,
      }),
    );
    if (avvisi) {
      setNuova(null);
      toast.success('Attribuzione salvata', { description: avvisi.join(' ') || undefined });
    }
  };
  return (
    <div className="space-y-2">
      {dati && dati.length > 0 && (
        <ul className="divide-y rounded-lg border text-sm">
          {dati.map((i) => (
            <li key={`${i.ambito}-${i.riferimentoId}`} className="flex items-center gap-2 px-3 py-2">
              <Badge>{ETICHETTE_AMBITO[i.ambito]}</Badge>
              <span className="min-w-0 flex-1 truncate">{rif.nome(i.ambito, i.riferimentoId)}</span>
              {i.voce && <span className="text-xs text-muted-foreground">voce {i.voce}</span>}
              <span className="font-medium tabular">{formatEuro(i.importo)}</span>
              {!disabilitato && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Rimuovi attribuzione"
                  onClick={async () => {
                    const ist = await esegui(() =>
                      rimuoviImputazione(db, i.movimentoId, i.ambito, i.riferimentoId),
                    );
                    if (ist) notificaConAnnulla(db, 'Attribuzione rimossa', ist);
                  }}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabilitato &&
        (nuova ? (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <div className="grid grid-cols-2 gap-2">
              <Select
                aria-label="Ambito"
                valore={nuova.ambito}
                onValore={(v) =>
                  setNuova({
                    ...nuova,
                    ambito: v as Ambito,
                    riferimentoId: '',
                    voce: vocePredefinita(v as Ambito, movimento),
                  })
                }
                opzioni={rif.ambiti.map((a) => ({ valore: a, etichetta: ETICHETTE_AMBITO[a] }))}
              />
              <Select
                aria-label="Elemento"
                valore={nuova.riferimentoId || undefined}
                onValore={(v) => setNuova({ ...nuova, riferimentoId: v })}
                opzioni={rif.opzioni(nuova.ambito)}
                segnaposto="Scegli…"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <ImportoInput
                aria-label="Importo attribuito"
                valore={nuova.importo}
                onValore={(v) => setNuova({ ...nuova, importo: v })}
              />
              {vociPer(nuova.ambito, latoMovimento(movimento)).length > 0 && (
                <Select
                  aria-label="Voce del prospetto"
                  valore={nuova.voce ?? undefined}
                  onValore={(v) => setNuova({ ...nuova, voce: v })}
                  opzioni={vociPer(nuova.ambito, latoMovimento(movimento))}
                  segnaposto="Voce…"
                />
              )}
            </div>
            {nuova.ambito === 'cinquepermille' && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={nuova.daAccantonamento}
                  onCheckedChange={(v) => setNuova({ ...nuova, daAccantonamento: !!v })}
                />
                Pagata con le somme accantonate (Mod. B)
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setNuova(null)}>
                Annulla
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void salva()}
                disabled={!nuova.riferimentoId || !nuova.importo}
              >
                <Check /> Attribuisci
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              const residuo =
                movimento.importo -
                (dati ?? []).filter((x) => x.ambito === 'evento').reduce((t, x) => t + x.importo, 0);
              setNuova({
                ambito: 'evento',
                riferimentoId: '',
                importo: residuo > 0 ? residuo : movimento.importo,
                voce: null,
                daAccantonamento: false,
              });
            }}
          >
            <Plus /> Attribuisci a evento, raccolta
            {rif.ambiti.includes('cinquepermille') ? ' o 5 per mille' : ''}
          </Button>
        ))}
    </div>
  );
}

/**
 * Dialogo per attribuire movimenti a un evento / raccolta / annualità. Mostra solo i movimenti
 * ammissibili (filtro) e propone importo intero e voce; il salvaggio applica le stesse regole.
 */
export function CollegaMovimenti({
  aperto,
  onAperto,
  ambito,
  riferimentoId,
  titolo,
  filtro,
}: {
  aperto: boolean;
  onAperto: (v: boolean) => void;
  ambito: Ambito;
  riferimentoId: number;
  titolo: string;
  filtro: (m: MovimentoEsteso) => boolean;
}) {
  const { db } = useApp();
  const { dati } = useDati(async (d) => (aperto ? elencoMovimenti(d) : []), [aperto]);
  const [testo, setTesto] = React.useState('');
  const [scelti, setScelti] = React.useState<
    Map<number, { importo: number; voce: string | null; daAccantonamento: boolean }>
  >(new Map());
  const [salvataggio, setSalvataggio] = React.useState(false);
  React.useEffect(() => {
    if (aperto) {
      setScelti(new Map());
      setTesto('');
    }
  }, [aperto]);
  const elenco = (dati ?? [])
    .filter((m) => m.tipo !== 'giroconto' && filtro(m))
    .filter((m) => {
      const n = normalizza(testo);
      return (
        !n ||
        normalizza(
          `${m.descrizione} ${m.controparte ?? ''} ${m.categoriaNome ?? ''} ${formatData(m.data)}`,
        ).includes(n)
      );
    })
    .slice(0, 300);
  const salva = async () => {
    setSalvataggio(true);
    let ok = 0;
    const avvisi: string[] = [];
    for (const [movimentoId, v] of scelti) {
      const r = await esegui(() =>
        salvaImputazione(db, {
          movimentoId,
          ambito,
          riferimentoId,
          importo: v.importo,
          voce: v.voce,
          daAccantonamento: v.daAccantonamento,
        }),
      );
      if (r) {
        ok++;
        avvisi.push(...r);
      }
    }
    setSalvataggio(false);
    if (ok)
      toast.success(`${ok} movimenti attribuiti`, {
        description: [...new Set(avvisi)].join(' ') || undefined,
      });
    if (ok === scelti.size) onAperto(false);
  };
  return (
    <Dialog open={aperto} onOpenChange={onAperto}>
      <DialogContent
        titolo={titolo}
        descrizione="Seleziona i movimenti già registrati in prima nota: non vengono duplicati, solo attribuiti."
        larghezza="max-w-3xl"
      >
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={testo}
            onChange={(e) => setTesto(e.target.value)}
            placeholder="Cerca per descrizione, data, categoria…"
            className="pl-9"
            aria-label="Cerca movimenti"
          />
        </div>
        <ul className="max-h-[50vh] divide-y overflow-y-auto rounded-lg border">
          {elenco.length === 0 && (
            <li className="px-4 py-8 text-center text-muted-foreground">Nessun movimento adatto.</li>
          )}
          {elenco.map((m) => {
            const s = scelti.get(m.id);
            const voci = vociPer(ambito, latoMovimento(m));
            return (
              <li
                key={m.id}
                className={cn('flex flex-wrap items-center gap-3 px-3 py-2', s && 'bg-primary-soft/40')}
              >
                <Checkbox
                  checked={!!s}
                  aria-label={`Seleziona ${m.descrizione}`}
                  onCheckedChange={(v) => {
                    const n = new Map(scelti);
                    if (v)
                      n.set(m.id, {
                        importo: m.importo,
                        voce: vocePredefinita(ambito, m),
                        daAccantonamento: false,
                      });
                    else n.delete(m.id);
                    setScelti(n);
                  }}
                />
                <span className="w-20 text-sm tabular text-muted-foreground">{formatData(m.data)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{m.descrizione}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {m.categoriaNome ?? 'Senza categoria'}
                  </span>
                </span>
                <span className={cn('text-sm font-medium tabular', m.tipo === 'entrata' && 'text-entrata')}>
                  {m.tipo === 'entrata' ? '+' : '−'}
                  {formatEuro(m.importo)}
                </span>
                {s && (
                  <div className="flex w-full items-center gap-2 pl-8">
                    <div className="w-32">
                      <ImportoInput
                        aria-label="Importo attribuito"
                        valore={s.importo}
                        onValore={(v) => setScelti(new Map(scelti).set(m.id, { ...s, importo: v ?? 0 }))}
                        className="h-8"
                      />
                    </div>
                    {voci.length > 0 && (
                      <Select
                        className="h-8 flex-1 text-sm"
                        aria-label="Voce"
                        valore={s.voce ?? undefined}
                        onValore={(v) => setScelti(new Map(scelti).set(m.id, { ...s, voce: v }))}
                        opzioni={voci}
                      />
                    )}
                    {ambito === 'cinquepermille' && (
                      <label className="flex items-center gap-1.5 text-xs">
                        <Checkbox
                          checked={s.daAccantonamento}
                          onCheckedChange={(v) =>
                            setScelti(new Map(scelti).set(m.id, { ...s, daAccantonamento: !!v }))
                          }
                        />
                        da accantonamento
                      </label>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={() => onAperto(false)}>
            Annulla
          </Button>
          <Button onClick={() => void salva()} disabled={!scelti.size} caricamento={salvataggio}>
            Attribuisci {scelti.size || ''} movimenti
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
