// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { toast } from 'sonner';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Building2,
  CalendarRange,
  Cloud,
  Download,
  ImagePlus,
  Info,
  Landmark,
  LayoutGrid,
  Lock,
  LockOpen,
  Palette,
  Plus,
  Scale,
  Wallet,
  X,
} from 'lucide-react';
import {
  aggiornaConto,
  aggiornaEsercizio,
  creaConto,
  creaEsercizio,
  elencoConti,
  impostaSaldoIniziale,
  leggiImpostazione,
  parametriNormativi,
  riapriEsercizio,
  saldiEsercizio,
  salvaEnte,
  scriviImpostazione,
} from '@/data/repo/ente';
import { FORME_GIURIDICHE, SEZIONI_RUNTS, type Ente, type TipoConto } from '@/domain/types';
import { NORMATIVA_PREDEFINITA, FONTI, type ParametriNormativi } from '@/domain/config/normativa';
import {
  codiceFiscaleValido,
  partitaIvaValida,
  capValido,
  emailValida,
  ibanValido,
} from '@/domain/validazione';
import { formatData } from '@/domain/date';
import { formatEuro, formatImporto, parseEuro } from '@/domain/money';
import { piattaforma } from '@/platform';
import { useSearchParams } from 'react-router-dom';
import { aggiornamentiDisponibili, versioneInstallata } from '@/app/aggiornamenti';
import { SchedaAggiornamenti } from './componenti/SchedaAggiornamenti';
import { SchedaCloud } from './componenti/SchedaCloud';
import { cloudDisponibile } from '@/app/cloud';
import { apriInformativaPrivacy } from '@/app/informativa';
import { Button } from '@/ui/button';
import {
  Avviso,
  Badge,
  Card,
  CardHeader,
  PageHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Termine,
} from '@/ui/misc';
import { Campo, ImportoInput, Input, Interruttore, Select, Switch } from '@/ui/form';
import { Conferma } from '@/ui/overlay';
import { cn } from '@/ui/cn';
import { esegui, useApp, useDati } from '@/app/stato';
import { MODULI_PREDEFINITI, type ModuliEnte } from '@/data/repo/gestione';
import { useTema, useZoom, ZOOM_MAX, ZOOM_MIN } from '@/app/preferenze';

export function Impostazioni() {
  // scheda nell'indirizzo: i link (per esempio dalle notifiche di aggiornamento) la cambiano anche
  // con la pagina già aperta, e il cambio a mano aggiorna l'indirizzo
  const [parametri, setParametri] = useSearchParams();
  const scheda = parametri.get('scheda') ?? 'ente';
  return (
    <div className="max-w-5xl">
      <PageHeader titolo="Impostazioni" descrizione="Dati dell'ente, conti, esercizi e preferenze" />
      <Tabs value={scheda} onValueChange={(v) => setParametri({ scheda: v }, { replace: true })}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="ente">
            <Building2 /> Ente
          </TabsTrigger>
          <TabsTrigger value="conti">
            <Wallet /> Conti
          </TabsTrigger>
          <TabsTrigger value="esercizi">
            <CalendarRange /> Esercizi
          </TabsTrigger>
          <TabsTrigger value="moduli">
            <LayoutGrid /> Moduli
          </TabsTrigger>
          <TabsTrigger value="aspetto">
            <Palette /> Aspetto
          </TabsTrigger>
          <TabsTrigger value="normativa">
            <Scale /> Regole normative
          </TabsTrigger>
          {cloudDisponibile() && (
            <TabsTrigger value="cloud">
              <Cloud /> Cloud
            </TabsTrigger>
          )}
          {aggiornamentiDisponibili() && (
            <TabsTrigger value="aggiornamenti">
              <Download /> Aggiornamenti
            </TabsTrigger>
          )}
          <TabsTrigger value="info">
            <Info /> Informazioni
          </TabsTrigger>
        </TabsList>
        <TabsContent value="ente">
          <SchedaEnte />
        </TabsContent>
        <TabsContent value="conti">
          <SchedaConti />
        </TabsContent>
        <TabsContent value="esercizi">
          <SchedaEsercizi />
        </TabsContent>
        <TabsContent value="moduli">
          <SchedaModuli />
        </TabsContent>
        <TabsContent value="aspetto">
          <SchedaAspetto />
        </TabsContent>
        <TabsContent value="normativa">
          <SchedaNormativa />
        </TabsContent>
        {cloudDisponibile() && (
          <TabsContent value="cloud">
            <SchedaCloud />
          </TabsContent>
        )}
        {aggiornamentiDisponibili() && (
          <TabsContent value="aggiornamenti">
            <SchedaAggiornamenti />
          </TabsContent>
        )}
        <TabsContent value="info">
          <SchedaInfo />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const schemaEnte = z.object({
  denominazione: z.string().trim().min(3, 'Obbligatoria'),
  codiceFiscale: z.string().trim().toUpperCase().refine(codiceFiscaleValido, 'Codice fiscale non valido'),
  partitaIva: z
    .string()
    .trim()
    .refine((v) => !v || partitaIvaValida(v), 'Partita IVA non valida'),
  indirizzo: z.string().trim().min(3, 'Obbligatorio'),
  cap: z.string().trim().refine(capValido, 'CAP di 5 cifre'),
  comune: z.string().trim().min(2, 'Obbligatorio'),
  provincia: z.string().trim().length(2, 'Sigla di 2 lettere').toUpperCase(),
  email: z
    .string()
    .trim()
    .refine((v) => !v || emailValida(v), 'Email non valida'),
  telefono: z.string().trim(),
  formaGiuridica: z.enum([
    'APS',
    'ODV',
    'ETS',
    'ENTE_FILANTROPICO',
    'RETE_ASSOCIATIVA',
    'SOMS',
    'FONDAZIONE',
    'ALTRO',
  ]),
  sezioneRunts: z.string(),
  numeroRepertorio: z.string().trim(),
  personalitaGiuridica: z.boolean(),
  impresaSociale: z.boolean(),
  attivitaCommercialePrevalente: z.boolean(),
  inizioEsercizio: z.string(),
  logo: z.string().nullable(),
});
type FormEnte = z.infer<typeof schemaEnte>;

function SchedaEnte() {
  const { db, ente, esercizi } = useApp();
  const form = useForm<FormEnte>({
    resolver: zodResolver(schemaEnte),
    values: {
      ...ente,
      partitaIva: ente.partitaIva ?? '',
      email: ente.email ?? '',
      telefono: ente.telefono ?? '',
      sezioneRunts: ente.sezioneRunts ?? '',
      numeroRepertorio: ente.numeroRepertorio ?? '',
    },
  });
  const err = form.formState.errors;
  const logo = form.watch('logo');
  const salva = form.handleSubmit(async (v) => {
    const nuovo: Ente = {
      ...v,
      partitaIva: v.partitaIva || null,
      email: v.email || null,
      telefono: v.telefono || null,
      sezioneRunts: v.sezioneRunts || null,
      numeroRepertorio: v.numeroRepertorio || null,
    };
    await esegui(() => salvaEnte(db, nuovo).then(() => true), 'Dati dell’ente salvati');
  });
  return (
    <form onSubmit={salva}>
      <Card>
        <CardHeader
          titolo="Anagrafica dell'ente"
          descrizione="Compaiono su rendiconti, ricevute, libri e lettere."
          azioni={
            <Button type="submit" caricamento={form.formState.isSubmitting}>
              Salva
            </Button>
          }
        />
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-6">
          <div className="flex items-center gap-4 sm:col-span-6">
            <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl border bg-muted">
              {logo ? (
                <img src={logo} alt="Logo dell'ente" className="size-full object-contain" />
              ) : (
                <ImagePlus className="size-6 text-muted-foreground" />
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const f = await esegui(() =>
                    piattaforma.apriFile({
                      nome: 'Immagini',
                      estensioni: ['png', 'jpg', 'jpeg'],
                      maxByte: 600_000,
                    }),
                  );
                  if (!f) return;
                  if (f.bytes.length > 600_000) return toast.error('Immagine troppo grande (max 600 KB).');
                  const tipo = f.nome.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
                  let bin = '';
                  f.bytes.forEach((b) => (bin += String.fromCharCode(b)));
                  form.setValue('logo', `data:image/${tipo};base64,${btoa(bin)}`, { shouldDirty: true });
                }}
              >
                Carica logo
              </Button>
              {logo && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => form.setValue('logo', null, { shouldDirty: true })}
                >
                  <X /> Rimuovi
                </Button>
              )}
            </div>
          </div>
          <Campo
            etichetta="Denominazione"
            errore={err.denominazione?.message}
            className="sm:col-span-6"
            obbligatorio
          >
            <Input {...form.register('denominazione')} />
          </Campo>
          <Campo
            etichetta="Codice fiscale"
            errore={err.codiceFiscale?.message}
            className="sm:col-span-3"
            obbligatorio
          >
            <Input {...form.register('codiceFiscale')} />
          </Campo>
          <Campo
            etichetta="Partita IVA (se presente)"
            errore={err.partitaIva?.message}
            className="sm:col-span-3"
          >
            <Input {...form.register('partitaIva')} />
          </Campo>
          <Campo
            etichetta="Indirizzo della sede"
            errore={err.indirizzo?.message}
            className="sm:col-span-6"
            obbligatorio
          >
            <Input {...form.register('indirizzo')} />
          </Campo>
          <Campo etichetta="CAP" errore={err.cap?.message} className="sm:col-span-1" obbligatorio>
            <Input {...form.register('cap')} />
          </Campo>
          <Campo etichetta="Comune" errore={err.comune?.message} className="sm:col-span-4" obbligatorio>
            <Input {...form.register('comune')} />
          </Campo>
          <Campo etichetta="Prov." errore={err.provincia?.message} className="sm:col-span-1" obbligatorio>
            <Input className="uppercase" maxLength={2} {...form.register('provincia')} />
          </Campo>
          <Campo etichetta="Email" errore={err.email?.message} className="sm:col-span-3">
            <Input {...form.register('email')} />
          </Campo>
          <Campo etichetta="Telefono" className="sm:col-span-3">
            <Input {...form.register('telefono')} />
          </Campo>
          <Campo etichetta="Forma giuridica" className="sm:col-span-3">
            <Controller
              control={form.control}
              name="formaGiuridica"
              render={({ field }) => (
                <Select
                  valore={field.value}
                  onValore={field.onChange}
                  opzioni={FORME_GIURIDICHE.map((f) => ({ valore: f.valore, etichetta: f.etichetta }))}
                />
              )}
            />
          </Campo>
          <Campo etichetta={<Termine id="runts">Sezione RUNTS</Termine>} className="sm:col-span-3">
            <Controller
              control={form.control}
              name="sezioneRunts"
              render={({ field }) => (
                <Select
                  valore={field.value || undefined}
                  onValore={field.onChange}
                  segnaposto="Non ancora iscritto"
                  opzioni={SEZIONI_RUNTS.map((s) => ({ valore: s, etichetta: s }))}
                />
              )}
            />
          </Campo>
          <Campo etichetta="Numero di repertorio RUNTS" className="sm:col-span-3">
            <Input {...form.register('numeroRepertorio')} />
          </Campo>
          <Campo
            etichetta="Inizio dell'esercizio"
            className="sm:col-span-3"
            aiuto={
              esercizi.length > 0
                ? 'Cambiarlo vale solo per gli esercizi che verranno creati in futuro.'
                : undefined
            }
          >
            <Controller
              control={form.control}
              name="inizioEsercizio"
              render={({ field }) => (
                <Select
                  valore={field.value}
                  onValore={field.onChange}
                  opzioni={['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(
                    (m) => ({
                      valore: `${m}-01`,
                      etichetta: `1° ${new Intl.DateTimeFormat('it-IT', { month: 'long' }).format(new Date(`2026-${m}-15`))}${m === '01' ? ' (anno solare)' : ''}`,
                    }),
                  )}
                />
              )}
            />
          </Campo>
          <div className="grid gap-3 sm:col-span-6">
            <Controller
              control={form.control}
              name="personalitaGiuridica"
              render={({ field }) => (
                <Interruttore
                  etichetta={<Termine id="personalitaGiuridica">Personalità giuridica</Termine>}
                  descrizione="Incide su quale modello di rendiconto puoi usare."
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={form.control}
              name="impresaSociale"
              render={({ field }) => (
                <Interruttore
                  etichetta="Impresa sociale"
                  descrizione="Le imprese sociali non usano il rendiconto per cassa."
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={form.control}
              name="attivitaCommercialePrevalente"
              render={({ field }) => (
                <Interruttore
                  etichetta="Attività esclusivamente o principalmente commerciale"
                  descrizione="Art. 13 c. 5 CTS: l'ente tiene le scritture contabili d'impresa."
                  checked={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          </div>
        </div>
      </Card>
    </form>
  );
}

function SchedaConti() {
  const { db, esercizio } = useApp();
  const { dati } = useDati(
    async (d) => ({ conti: await elencoConti(d), saldi: await saldiEsercizio(d, esercizio.id) }),
    [esercizio.id],
  );
  const [nuovo, setNuovo] = React.useState({ nome: '', tipo: 'banca' as TipoConto, iban: '' });
  const chiuso = esercizio.stato === 'chiuso';
  return (
    <Card>
      <CardHeader
        titolo="Conti finanziari"
        descrizione={`Cassa, conti bancari e postali, con il saldo iniziale dell'esercizio ${esercizio.nome}.`}
      />
      {chiuso && (
        <Avviso tono="info" icona={Lock} className="mx-5 mb-4">
          L'esercizio {esercizio.nome} è chiuso: i saldi iniziali non si possono modificare.
        </Avviso>
      )}
      <div className="overflow-x-auto px-5 pb-2">
        <table className="w-full text-[0.9375rem]">
          <thead className="border-b text-sm text-muted-foreground">
            <tr>
              <th className="py-2 text-left font-medium">Nome</th>
              <th className="py-2 text-left font-medium">Tipo</th>
              <th className="py-2 text-left font-medium">IBAN</th>
              <th className="w-44 py-2 text-right font-medium">
                <Termine id="saldoIniziale">Saldo iniziale</Termine>
              </th>
              <th className="py-2 text-center font-medium">Attivo</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {dati?.conti.map((c) => (
              <tr key={c.id}>
                <td className="py-2 pr-2">
                  <Input
                    defaultValue={c.nome}
                    aria-label="Nome del conto"
                    onBlur={(e) =>
                      e.target.value.trim() &&
                      e.target.value !== c.nome &&
                      void esegui(() =>
                        aggiornaConto(db, c.id, { nome: e.target.value.trim() }).then(() => true),
                      )
                    }
                  />
                </td>
                <td className="py-2 pr-2 text-sm">
                  {{ cassa: 'Cassa', banca: 'Banca', posta: 'Posta', altro: 'Altro' }[c.tipo]}
                </td>
                <td className="py-2 pr-2">
                  <Input
                    defaultValue={c.iban ?? ''}
                    className="font-mono text-sm"
                    aria-label="IBAN"
                    placeholder={c.tipo === 'cassa' ? '—' : 'IT…'}
                    disabled={c.tipo === 'cassa'}
                    onBlur={(e) => {
                      const v = e.target.value.replace(/\s/g, '').toUpperCase();
                      if (v && !ibanValido(v)) return void toast.error('IBAN non valido');
                      if (v !== (c.iban ?? ''))
                        void esegui(() => aggiornaConto(db, c.id, { iban: v || null }).then(() => true));
                    }}
                  />
                </td>
                <td className="py-2">
                  <ImportoInput
                    aria-label={`Saldo iniziale ${c.nome}`}
                    valore={dati.saldi.find((s) => s.contoId === c.id)?.iniziale ?? 0}
                    onValore={() => undefined}
                    disabled={chiuso}
                    onBlur={(e) => {
                      const v = parseEuro(e.currentTarget.value) ?? 0;
                      if (v !== (dati.saldi.find((s) => s.contoId === c.id)?.iniziale ?? 0))
                        void esegui(
                          () => impostaSaldoIniziale(db, c.id, esercizio.id, v).then(() => true),
                          'Saldo aggiornato',
                        );
                    }}
                  />
                </td>
                <td className="py-2 text-center">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={c.attivo}
                    aria-label={`Conto ${c.nome} attivo`}
                    onChange={(e) =>
                      void esegui(() =>
                        aggiornaConto(db, c.id, { attivo: e.target.checked }).then(() => true),
                      )
                    }
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-2 border-t px-5 py-4">
        <Campo etichetta="Nuovo conto" className="min-w-56 flex-1">
          <Input
            value={nuovo.nome}
            onChange={(e) => setNuovo({ ...nuovo, nome: e.target.value })}
            placeholder="Es. Conto PayPal"
          />
        </Campo>
        <div className="w-40">
          <Select
            aria-label="Tipo di conto"
            valore={nuovo.tipo}
            onValore={(v) => setNuovo({ ...nuovo, tipo: v as TipoConto })}
            opzioni={[
              { valore: 'cassa', etichetta: 'Cassa' },
              { valore: 'banca', etichetta: 'Banca' },
              { valore: 'posta', etichetta: 'Posta' },
              { valore: 'altro', etichetta: 'Altro' },
            ]}
          />
        </div>
        <Button
          disabled={!nuovo.nome.trim()}
          onClick={async () => {
            const ok = await esegui(
              () => creaConto(db, { nome: nuovo.nome.trim(), tipo: nuovo.tipo, iban: null }),
              'Conto aggiunto',
            );
            if (ok) setNuovo({ ...nuovo, nome: '' });
          }}
        >
          <Plus /> Aggiungi
        </Button>
      </div>
    </Card>
  );
}

function SchedaEsercizi() {
  const { db, esercizi, setEsercizioId } = useApp();
  const [riapri, setRiapri] = React.useState<number | null>(null);
  const ultimo = esercizi[esercizi.length - 1];
  return (
    <Card>
      <CardHeader
        titolo={<Termine id="esercizio">Esercizi</Termine>}
        descrizione="Un esercizio chiuso è in sola lettura. La chiusura si fa dalla pagina Rendiconti, dopo la checklist."
      />
      <ul className="divide-y px-5">
        {[...esercizi].reverse().map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-4 py-3">
            <div className="min-w-40">
              <div className="font-semibold">{e.nome}</div>
              <div className="text-sm text-muted-foreground">
                {formatData(e.dataInizio)} – {formatData(e.dataFine)}
              </div>
            </div>
            {e.stato === 'chiuso' ? (
              <Badge>
                <Lock /> Chiuso
              </Badge>
            ) : (
              <Badge tono="entrata">Aperto</Badge>
            )}
            {e.modello && <Badge tono="primario">Modello {e.modello}</Badge>}
            <label className="ml-auto flex items-center gap-2 text-sm">
              <Switch
                checked={e.primoEsercizio}
                onCheckedChange={(v) =>
                  void esegui(() => aggiornaEsercizio(db, e.id, { primoEsercizio: v }).then(() => true))
                }
                aria-label={`${e.nome}: primo esercizio dell'ente`}
              />
              <span className="text-muted-foreground">Primo esercizio dell'ente</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Entrate esercizio precedente (se non in archivio)</span>
              <Input
                className="h-9 w-32 text-right tabular"
                aria-label={`Entrate esercizio precedente per ${e.nome}`}
                defaultValue={
                  e.entratePrecedentiDichiarate != null ? formatImporto(e.entratePrecedentiDichiarate) : ''
                }
                placeholder="—"
                onBlur={(ev) =>
                  void esegui(() =>
                    aggiornaEsercizio(db, e.id, {
                      entratePrecedentiDichiarate: ev.target.value.trim() ? parseEuro(ev.target.value) : null,
                    }).then(() => true),
                  )
                }
              />
            </label>
            <Button variant="ghost" size="sm" onClick={() => setEsercizioId(e.id)}>
              Apri
            </Button>
            {e.stato === 'chiuso' && (
              <Button variant="outline" size="sm" onClick={() => setRiapri(e.id)}>
                <LockOpen /> Riapri
              </Button>
            )}
          </li>
        ))}
      </ul>
      <div className="border-t px-5 py-4">
        <Button
          variant="outline"
          onClick={() =>
            void esegui(
              () => creaEsercizio(db, Number(ultimo.dataInizio.slice(0, 4)) + 1),
              'Esercizio creato',
            )
          }
        >
          <Plus /> Crea l'esercizio successivo
        </Button>
      </div>
      <Conferma
        aperto={riapri !== null}
        onAperto={(v) => !v && setRiapri(null)}
        titolo="Riaprire l'esercizio?"
        descrizione="I movimenti torneranno modificabili. Se il rendiconto è già stato approvato, qualsiasi modifica lo renderebbe diverso. Ricordati di richiuderlo per aggiornare i saldi riportati."
        testoConferma="Sì, riapri"
        pericolosa
        onConferma={async () => {
          await esegui(() => riapriEsercizio(db, riapri!).then(() => true), 'Esercizio riaperto');
        }}
      />
    </Card>
  );
}

function SchedaAspetto() {
  const [tema, setTema] = useTema();
  const [zoom, setZoom] = useZoom();
  return (
    <Card>
      <CardHeader titolo="Aspetto" descrizione="Preferenze salvate su questo computer." />
      <div className="space-y-6 px-5 pb-5">
        <div>
          <div className="mb-2 text-sm font-medium">Tema</div>
          <div className="grid max-w-md grid-cols-3 gap-2">
            {(['chiaro', 'scuro', 'auto'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTema(t)}
                aria-pressed={tema === t}
                className={cn(
                  'rounded-lg border px-3 py-2.5 text-sm capitalize',
                  tema === t
                    ? 'border-primary bg-primary-soft font-medium text-primary'
                    : 'bg-card hover:bg-accent',
                )}
              >
                {t === 'auto' ? 'Automatico' : t}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-2 text-sm font-medium">Dimensione del testo: {Math.round(zoom * 100)}%</div>
          <div className="flex max-w-md items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              aria-label="Riduci"
              onClick={() => setZoom(Math.round((zoom - 0.1) * 10) / 10)}
              disabled={zoom <= ZOOM_MIN}
            >
              A−
            </Button>
            <input
              type="range"
              min={ZOOM_MIN}
              max={ZOOM_MAX}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-[var(--primary)]"
              aria-label="Zoom dell'interfaccia"
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Ingrandisci"
              onClick={() => setZoom(Math.round((zoom + 0.1) * 10) / 10)}
              disabled={zoom >= ZOOM_MAX}
            >
              A+
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Scorciatoie: Ctrl + e Ctrl − per ingrandire e ridurre, Ctrl 0 per tornare al 100%.
          </p>
        </div>
      </div>
    </Card>
  );
}

function SchedaNormativa() {
  const { db } = useApp();
  const { dati } = useDati(async (d) => ({
    p: await parametriNormativi(d),
    override: await leggiImpostazione<Partial<ParametriNormativi>>(d, 'normativa', {}),
  }));
  if (!dati) return null;
  const imposta = (patch: Partial<ParametriNormativi>) =>
    esegui(
      () => scriviImpostazione(db, 'normativa', { ...dati.override, ...patch }).then(() => true),
      'Regola aggiornata',
    );
  return (
    <Card>
      <CardHeader
        titolo="Regole normative"
        descrizione="Scelte interpretative dove la normativa è ambigua. Le impostazioni predefinite sono le più prudenti: cambiale solo su indicazione di un professionista."
      />
      <div className="space-y-4 px-5 pb-5">
        <div className="grid gap-3 rounded-lg bg-muted/50 p-4 text-sm sm:grid-cols-3">
          <div>
            Soglia Modello D: <strong>{formatEuro(dati.p.sogliaModelloD)}</strong>
          </div>
          <div>
            Soglia Modello E: <strong>{formatEuro(dati.p.sogliaModelloE)}</strong>
          </div>
          <div>
            Decorrenza Modello E: <strong>{formatData(dati.p.decorrenzaModelloE)}</strong>
          </div>
        </div>
        <Campo
          etichetta="Entrate usate per verificare le soglie"
          aiuto="Il DM 5/3/2020 e la Circ. 6/2024 indicano l'esercizio precedente."
        >
          <Select
            valore={dati.p.esercizioRiferimentoSoglia}
            onValore={(v) => void imposta({ esercizioRiferimentoSoglia: v as 'precedente' | 'corrente' })}
            opzioni={[
              { valore: 'precedente', etichetta: 'Esercizio precedente (predefinito)' },
              { valore: 'corrente', etichetta: 'Esercizio corrente' },
            ]}
          />
        </Campo>
        <Interruttore
          etichetta="Escludi disinvestimenti e finanziamenti dalle entrate"
          descrizione="DM 5/3/2020: per i bilanci di cassa non contano le vendite di beni durevoli e i prestiti ricevuti (predefinito: sì)."
          checked={dati.p.escludiDisinvestimentiDaSoglia}
          onChange={(v) => void imposta({ escludiDisinvestimentiDaSoglia: v })}
        />
        <Interruttore
          etichetta="Consenti il Modello D agli enti con personalità giuridica sotto 60.000 €"
          descrizione="Interpretazione non confermata dalle fonti per gli esercizi dopo il 21/03/2026 (predefinito: no)."
          checked={dati.p.consentiModelloDPerPersonalitaGiuridicaSottoSogliaE}
          onChange={(v) => void imposta({ consentiModelloDPerPersonalitaGiuridicaSottoSogliaE: v })}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void esegui(
              () => scriviImpostazione(db, 'normativa', {}).then(() => true),
              'Regole predefinite ripristinate',
            )
          }
        >
          Ripristina predefinite
        </Button>
        <p className="text-xs text-muted-foreground">
          Predefinite: {JSON.stringify(NORMATIVA_PREDEFINITA.esercizioRiferimentoSoglia)} · fonti consultate
          il {formatData(FONTI.dataConsultazione)}.
        </p>
      </div>
    </Card>
  );
}

function SchedaModuli() {
  const { db } = useApp();
  const { dati } = useDati(async (d) => ({
    moduli: await leggiImpostazione<ModuliEnte>(d, 'moduli', MODULI_PREDEFINITI),
    rappresentante: await leggiImpostazione(d, 'rappresentanteLegale', { nome: '', cf: '' }),
  }));
  const [r, setR] = React.useState({ nome: '', cf: '' });
  React.useEffect(() => {
    if (dati) setR(dati.rappresentante);
  }, [dati]);
  if (!dati) return null;
  const salvaR = () => {
    const v = { nome: r.nome.trim(), cf: r.cf.trim().toUpperCase() };
    if (v.nome !== dati.rappresentante.nome || v.cf !== dati.rappresentante.cf)
      void esegui(
        () => scriviImpostazione(db, 'rappresentanteLegale', v).then(() => true),
        'Rappresentante legale salvato',
      );
  };
  return (
    <div className="space-y-6">
      <Card className="p-5">
        <h2 className="mb-1 font-semibold">Sezioni facoltative</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Eventi, raccolte fondi, turni, budget e archivio documenti sono sempre disponibili. Le sezioni qui
          sotto servono solo ad alcuni enti: attivale se ti riguardano. Disattivarle non cancella alcun dato.
        </p>
        <Interruttore
          etichetta="5 per mille"
          descrizione="Per gli enti iscritti al RUNTS e accreditati al riparto del contributo: annualità percepite, spese finanziate, accantonamenti, Mod. A e B, relazione e scadenze."
          checked={dati.moduli.cinquePerMille}
          onChange={(v) =>
            void esegui(
              () => scriviImpostazione(db, 'moduli', { ...dati.moduli, cinquePerMille: v }).then(() => true),
              v ? 'Sezione 5 per mille attivata' : 'Sezione 5 per mille nascosta',
            )
          }
        />
      </Card>
      <Card className="p-5">
        <h2 className="mb-1 font-semibold">Rappresentante legale</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Compare nei rendiconti del 5 per mille (Mod. A e B), che vanno firmati dal rappresentante legale.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo etichetta="Nome e cognome">
            <Input value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} onBlur={salvaR} />
          </Campo>
          <Campo etichetta="Codice fiscale">
            <Input
              value={r.cf}
              maxLength={16}
              className="uppercase"
              onChange={(e) => setR({ ...r, cf: e.target.value })}
              onBlur={salvaR}
            />
          </Campo>
        </div>
      </Card>
    </div>
  );
}

function SchedaInfo() {
  const [archivio, setArchivio] = React.useState('');
  const [versione, setVersione] = React.useState<string | null>(null);
  React.useEffect(() => {
    void piattaforma.descrizioneArchivio().then(setArchivio);
    if (aggiornamentiDisponibili()) void versioneInstallata().then(setVersione);
  }, []);
  return (
    <Card>
      <CardHeader
        titolo="Terzo Gestionale"
        descrizione={`${versione ? `Versione ${versione} · ` : ''}Licenza EUPL-1.2 · Software libero e gratuito`}
      />
      <div className="space-y-4 px-5 pb-5 text-[0.9375rem]">
        <Avviso tono="avviso" icona={Info} titolo="Avvertenza">
          Il software non sostituisce la consulenza di un professionista. Verifica sempre i documenti prima di
          approvarli e depositarli.
        </Avviso>
        <div>
          <div className="font-medium">Fonti normative</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
            <li>{FONTI.cts13}</li>
            <li>{FONTI.dm2020}</li>
            <li>{FONTI.dm2026}</li>
            <li>{FONTI.circ6_2026}</li>
            <li>{FONTI.circ6_2024}</li>
          </ul>
          <p className="mt-1 text-sm text-muted-foreground">
            Consultate il {formatData(FONTI.dataConsultazione)}.
          </p>
        </div>
        <div>
          <div className="font-medium">Dove sono i dati</div>
          <p className="break-all text-sm text-muted-foreground">{archivio}</p>
          <p className="text-sm text-muted-foreground">
            Senza il cloud nessun dato dell&apos;ente viene inviato in rete: niente account, niente
            telemetria. L&apos;unico collegamento è il controllo degli aggiornamenti su GitHub, che puoi
            disattivare. Il cloud è facoltativo: se lo attivi, i dati partono cifrati da questo PC.
          </p>
          <Button variant="link" className="text-sm" onClick={() => void apriInformativaPrivacy()}>
            Informativa privacy
          </Button>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Landmark className="size-4" /> Pensato per APS, ODV ed enti del Terzo settore italiani.
        </div>
      </div>
    </Card>
  );
}
