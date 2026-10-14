// SPDX-License-Identifier: EUPL-1.2
/** Primo avvio in 4 passi: dati ente → conti e saldi → quota annuale → dati di esempio. */
import * as React from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  FlaskConical,
  Landmark,
  Plus,
  Rocket,
  Trash2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import type { Db } from '@/data/db';
import { creaEnte } from '@/data/repo/setup';
import { esercizioPerData } from '@/domain/esercizi';
import { aggiungiGiorni, aggiungiMesi, formatData, oggiISO } from '@/domain/date';
import { FORME_GIURIDICHE, SEZIONI_RUNTS, type Ente, type TipoConto } from '@/domain/types';
import { codiceFiscaleValido, capValido, provinciaValida } from '@/domain/validazione';
import { Button } from '@/ui/button';
import { Campo, ImportoInput, Input, Interruttore, Select, DataInput } from '@/ui/form';
import { Card, Progress, Termine } from '@/ui/misc';
import { cn } from '@/ui/cn';
import { messaggioErrore } from './stato';
import { Logo } from './Logo';

const MESI = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

const schemaEnte = z.object({
  denominazione: z.string().trim().min(3, 'Scrivi il nome completo dell’ente'),
  codiceFiscale: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => codiceFiscaleValido(v), 'Codice fiscale non valido (11 cifre per gli enti)'),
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
  indirizzo: z.string().trim().min(3, 'Indica l’indirizzo della sede'),
  cap: z.string().trim().refine(capValido, 'CAP di 5 cifre'),
  comune: z.string().trim().min(2, 'Indica il comune'),
  provincia: z.string().trim().toUpperCase().refine(provinciaValida, 'Sigla di 2 lettere, es. BO'),
  personalitaGiuridica: z.boolean(),
  meseInizio: z.string(),
});
type FormEnte = z.infer<typeof schemaEnte>;

interface ContoBozza {
  nome: string;
  tipo: TipoConto;
  saldo: number | null;
  iban: string;
}

const PASSI = ['La tua associazione', 'Conti e saldi', 'Quota annuale', 'Pronti!'];

export function PrimoAvvio({
  db,
  onCompletato,
  onAnnulla,
}: {
  db: Db;
  onCompletato: (demo: boolean) => Promise<void>;
  onAnnulla: () => void;
}) {
  const [passo, setPasso] = React.useState(0);
  const [conti, setConti] = React.useState<ContoBozza[]>([
    { nome: 'Cassa contanti', tipo: 'cassa', saldo: null, iban: '' },
    { nome: 'Conto corrente', tipo: 'banca', saldo: null, iban: '' },
  ]);
  const [quota, setQuota] = React.useState<number | null>(null);
  const [scadenzaQuota, setScadenzaQuota] = React.useState('');
  const [salvataggio, setSalvataggio] = React.useState(false);
  const form = useForm<FormEnte>({
    resolver: zodResolver(schemaEnte),
    defaultValues: {
      denominazione: '',
      codiceFiscale: '',
      formaGiuridica: 'APS',
      indirizzo: '',
      cap: '',
      comune: '',
      provincia: '',
      personalitaGiuridica: false,
      meseInizio: '01',
    },
  });
  const valori = form.watch();
  const esercizio = esercizioPerData(`${valori.meseInizio}-01`, oggiISO());

  React.useEffect(() => {
    // scadenza proposta: fine del terzo mese dell'esercizio
    if (!scadenzaQuota) setScadenzaQuota(aggiungiGiorni(aggiungiMesi(esercizio.dataInizio, 3), -1));
  }, [esercizio.dataInizio, scadenzaQuota]);

  const avanti = async () => {
    if (passo === 0 && !(await form.trigger())) return;
    if (passo === 1 && conti.some((c) => !c.nome.trim())) {
      toast.error('Dai un nome a ogni conto.');
      return;
    }
    setPasso((p) => p + 1);
  };

  const fine = async (demo: boolean) => {
    setSalvataggio(true);
    try {
      const v = form.getValues();
      const ente: Ente = {
        denominazione: v.denominazione.trim(),
        codiceFiscale: v.codiceFiscale.trim().toUpperCase(),
        partitaIva: null,
        indirizzo: v.indirizzo.trim(),
        cap: v.cap.trim(),
        comune: v.comune.trim(),
        provincia: v.provincia.trim().toUpperCase(),
        email: null,
        telefono: null,
        formaGiuridica: v.formaGiuridica,
        sezioneRunts:
          v.formaGiuridica === 'APS'
            ? SEZIONI_RUNTS[1]
            : v.formaGiuridica === 'ODV'
              ? SEZIONI_RUNTS[0]
              : null,
        numeroRepertorio: null,
        personalitaGiuridica: v.formaGiuridica === 'FONDAZIONE' ? true : v.personalitaGiuridica,
        impresaSociale: false,
        attivitaCommercialePrevalente: false,
        inizioEsercizio: `${v.meseInizio}-01`,
        logo: null,
      };
      await creaEnte(db, {
        ente,
        dataRiferimento: oggiISO(),
        conti: conti.map((c) => ({
          nome: c.nome.trim(),
          tipo: c.tipo,
          iban: c.iban.trim() || null,
          saldoIniziale: c.saldo ?? 0,
        })),
        quota: quota ? { importo: quota, scadenza: scadenzaQuota || esercizio.dataFine } : null,
      });
      await onCompletato(demo);
    } catch (e) {
      toast.error(messaggioErrore(e));
      setSalvataggio(false);
    }
  };

  const err = form.formState.errors;
  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,var(--primary-soft),transparent_55%)] px-6 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Logo className="size-9" />
            <span className="font-semibold">Configurazione</span>
          </div>
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="size-4" /> Meno di 3 minuti
          </span>
        </div>
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-medium">
            Passo {passo + 1} di {PASSI.length}: {PASSI[passo]}
          </span>
          <span className="text-muted-foreground">{Math.round(((passo + 1) / PASSI.length) * 100)}%</span>
        </div>
        <Progress valore={((passo + 1) / PASSI.length) * 100} />
        <ol className="mt-3 flex gap-2" aria-hidden>
          {PASSI.map((p, i) => (
            <li
              key={p}
              className={cn(
                'flex items-center gap-1.5 text-sm',
                i <= passo ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'flex size-5 items-center justify-center rounded-full text-xs',
                  i < passo
                    ? 'bg-primary text-primary-foreground'
                    : i === passo
                      ? 'border-2 border-primary'
                      : 'border',
                )}
              >
                {i < passo ? <Check className="size-3" /> : i + 1}
              </span>
              <span className="hidden sm:inline">{p}</span>
            </li>
          ))}
        </ol>

        <Card className="mt-6 p-6">
          {passo === 0 && (
            <form className="grid gap-4 sm:grid-cols-6" onSubmit={(e) => (e.preventDefault(), void avanti())}>
              <div className="sm:col-span-6">
                <h2 className="text-xl font-semibold">Come si chiama la tua associazione?</h2>
                <p className="text-muted-foreground">
                  Questi dati compariranno su rendiconti, ricevute e lettere.
                </p>
              </div>
              <Campo
                etichetta="Denominazione completa"
                errore={err.denominazione?.message}
                className="sm:col-span-6"
                obbligatorio
              >
                <Input
                  autoFocus
                  placeholder="Es. Associazione Amici del Quartiere APS"
                  {...form.register('denominazione')}
                />
              </Campo>
              <Campo
                etichetta="Codice fiscale dell'ente"
                errore={err.codiceFiscale?.message}
                className="sm:col-span-3"
                obbligatorio
              >
                <Input placeholder="11 cifre" {...form.register('codiceFiscale')} />
              </Campo>
              <Campo etichetta="Tipo di ente" className="sm:col-span-3">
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
              <Campo
                etichetta="Indirizzo della sede"
                errore={err.indirizzo?.message}
                className="sm:col-span-6"
                obbligatorio
              >
                <Input placeholder="Via, numero civico" {...form.register('indirizzo')} />
              </Campo>
              <Campo etichetta="CAP" errore={err.cap?.message} className="sm:col-span-1" obbligatorio>
                <Input inputMode="numeric" maxLength={5} {...form.register('cap')} />
              </Campo>
              <Campo etichetta="Comune" errore={err.comune?.message} className="sm:col-span-4" obbligatorio>
                <Input {...form.register('comune')} />
              </Campo>
              <Campo etichetta="Prov." errore={err.provincia?.message} className="sm:col-span-1" obbligatorio>
                <Input maxLength={2} className="uppercase" {...form.register('provincia')} />
              </Campo>
              <div className="sm:col-span-6">
                <Controller
                  control={form.control}
                  name="personalitaGiuridica"
                  render={({ field }) => (
                    <Interruttore
                      etichetta={
                        <Termine id="personalitaGiuridica">L'ente ha la personalità giuridica</Termine>
                      }
                      descrizione="Se non sei sicuro lascia spento: la maggior parte delle piccole associazioni non ce l'ha."
                      checked={valori.formaGiuridica === 'FONDAZIONE' || field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
              </div>
              <Campo
                etichetta={<Termine id="esercizio">Quando inizia l'esercizio?</Termine>}
                aiuto={`Esercizio attuale: dal ${formatData(esercizio.dataInizio)} al ${formatData(esercizio.dataFine)}`}
                className="sm:col-span-6"
              >
                <Controller
                  control={form.control}
                  name="meseInizio"
                  render={({ field }) => (
                    <Select
                      valore={field.value}
                      onValore={field.onChange}
                      opzioni={MESI.map((m, i) => ({
                        valore: String(i + 1).padStart(2, '0'),
                        etichetta: i === 0 ? '1° gennaio (anno solare, il caso più comune)' : `1° ${m}`,
                      }))}
                    />
                  )}
                />
              </Campo>
            </form>
          )}

          {passo === 1 && (
            <div>
              <h2 className="text-xl font-semibold">Dove tenete i soldi?</h2>
              <p className="text-muted-foreground">
                Indica la cassa e i conti, con il <Termine id="saldoIniziale">saldo</Termine> al{' '}
                {formatData(esercizio.dataInizio)}. Puoi cambiarli anche dopo.
              </p>
              <div className="mt-5 space-y-3">
                {conti.map((c, i) => (
                  <div
                    key={i}
                    className="grid items-end gap-3 rounded-xl border p-3 sm:grid-cols-[auto_1fr_10rem_auto]"
                  >
                    <span className="hidden size-10 items-center justify-center rounded-lg bg-primary-soft text-primary sm:flex">
                      {c.tipo === 'cassa' ? <Wallet className="size-5" /> : <Landmark className="size-5" />}
                    </span>
                    <Campo etichetta="Nome">
                      <Input
                        value={c.nome}
                        onChange={(e) =>
                          setConti(conti.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))
                        }
                      />
                    </Campo>
                    <Campo etichetta={`Saldo al ${formatData(esercizio.dataInizio)}`}>
                      <ImportoInput
                        valore={c.saldo}
                        onValore={(v) => setConti(conti.map((x, j) => (j === i ? { ...x, saldo: v } : x)))}
                      />
                    </Campo>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Rimuovi ${c.nome}`}
                      disabled={conti.length === 1}
                      onClick={() => setConti(conti.filter((_x, j) => j !== i))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setConti([...conti, { nome: 'Conto BancoPosta', tipo: 'posta', saldo: null, iban: '' }])
                  }
                >
                  <Plus /> Conto postale
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setConti([
                      ...conti,
                      { nome: 'Altro conto bancario', tipo: 'banca', saldo: null, iban: '' },
                    ])
                  }
                >
                  <Plus /> Conto bancario
                </Button>
              </div>
            </div>
          )}

          {passo === 2 && (
            <div>
              <h2 className="text-xl font-semibold">Quanto pagano i soci ogni anno?</h2>
              <p className="text-muted-foreground">
                La quota associativa per l'esercizio {esercizio.nome}. Se non c'è, lascia vuoto.
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Campo etichetta="Importo della quota">
                  <ImportoInput valore={quota} onValore={setQuota} grande />
                </Campo>
                <Campo
                  etichetta="Da pagare entro il"
                  aiuto="Dopo questa data chi non ha pagato risulta moroso."
                >
                  <DataInput value={scadenzaQuota} onChange={(e) => setScadenzaQuota(e.target.value)} />
                </Campo>
              </div>
            </div>
          )}

          {passo === 3 && (
            <div className="text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-entrata-soft text-entrata">
                <Rocket className="size-6" />
              </div>
              <h2 className="mt-4 text-xl font-semibold">
                Tutto pronto per {valori.denominazione || 'la tua associazione'}!
              </h2>
              <p className="mx-auto mt-2 max-w-md text-muted-foreground">
                Vuoi caricare anche dei dati di esempio per fare pratica? Verranno messi in un ente separato,
                "Associazione Demo APS", così i tuoi dati restano puliti.
              </p>
              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                <Button size="lg" onClick={() => fine(false)} caricamento={salvataggio}>
                  <Check /> Inizia con i miei dati
                </Button>
                <Button size="lg" variant="outline" onClick={() => fine(true)} disabled={salvataggio}>
                  <FlaskConical /> Sì, carica anche i dati di esempio
                </Button>
              </div>
            </div>
          )}
        </Card>

        <div className="mt-6 flex justify-between">
          {passo === 0 ? (
            <Button variant="ghost" onClick={onAnnulla}>
              Annulla
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setPasso(passo - 1)} disabled={salvataggio}>
              <ArrowLeft /> Indietro
            </Button>
          )}
          {passo < 3 && (
            <Button onClick={avanti}>
              Avanti <ArrowRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
