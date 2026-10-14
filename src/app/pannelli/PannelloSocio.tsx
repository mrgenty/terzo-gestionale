// SPDX-License-Identifier: EUPL-1.2
/** Scheda socio: anagrafica, ammissione, cessazione, storico quote. */
import * as React from 'react';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BadgeCheck, IdCard, UserMinus, UserCheck, CircleX } from 'lucide-react';
import { oggiISO, formatData, isDataISO } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { CAUSE_CESSAZIONE, ETICHETTE_STATO_SOCIO } from '@/domain/soci';
import { codiceFiscaleValido, emailValida } from '@/domain/validazione';
import type { CausaCessazione } from '@/domain/types';
import {
  PERSONA_VUOTA,
  aggiornaPersona,
  aggiornaSocio,
  ammettiSocio,
  cessaSocio,
  creaSocio,
  elencoPagamenti,
  leggiSocio,
  prossimaTessera,
  respingiDomanda,
  riattivaSocio,
} from '@/data/repo/soci';
import { SheetContent, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Button } from '@/ui/button';
import { Campo, DataInput, Input, Select, Textarea } from '@/ui/form';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/misc';
import { esegui, useApp, useDati } from '../stato';
import { useAzioni } from '../Azioni';

const opz = z.string().trim().optional().or(z.literal(''));
const schema = z
  .object({
    tipo: z.enum(['fisica', 'giuridica']),
    nome: z.string().trim(),
    cognome: z.string().trim(),
    ragioneSociale: opz,
    codiceFiscale: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => !v || codiceFiscaleValido(v), 'Codice fiscale non valido'),
    dataNascita: opz,
    luogoNascita: opz,
    indirizzo: opz,
    cap: opz,
    comune: opz,
    provincia: opz,
    email: z
      .string()
      .trim()
      .refine((v) => !v || emailValida(v), 'Email non valida'),
    telefono: opz,
    note: opz,
    qualifica: z.string().trim().min(1),
    dataDomanda: opz,
    dataAmmissione: opz,
  })
  .superRefine((v, ctx) => {
    if (v.tipo === 'fisica' && !v.nome)
      ctx.addIssue({ code: 'custom', path: ['nome'], message: 'Il nome è obbligatorio' });
    if (v.tipo === 'fisica' && !v.cognome)
      ctx.addIssue({ code: 'custom', path: ['cognome'], message: 'Il cognome è obbligatorio' });
    if (v.tipo === 'giuridica' && !v.ragioneSociale)
      ctx.addIssue({ code: 'custom', path: ['ragioneSociale'], message: 'Obbligatoria' });
    if (v.dataAmmissione && v.dataDomanda && v.dataAmmissione < v.dataDomanda)
      ctx.addIssue({
        code: 'custom',
        path: ['dataAmmissione'],
        message: "L'ammissione non può precedere la domanda",
      });
  });
type Form = z.infer<typeof schema>;

const vuotoANull = (s: string | undefined) => (s && s.trim() ? s.trim() : null);

export function PannelloSocio({ id, onChiudi }: { id?: number; onChiudi: () => void }) {
  const { db } = useApp();
  const azioni = useAzioni();
  const { dati } = useDati(
    async (d) => ({
      socio: id ? await leggiSocio(d, id) : null,
      pagamenti: id ? (await elencoPagamenti(d)).filter((p) => p.socioId === id) : [],
      tessera: await prossimaTessera(d),
    }),
    [id],
  );
  const socio = dati?.socio ?? null;
  const [dialogo, setDialogo] = React.useState<'ammetti' | 'cessa' | null>(null);
  const [dataAzione, setDataAzione] = React.useState(oggiISO());
  const [causa, setCausa] = React.useState<CausaCessazione>('recesso');
  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      tipo: 'fisica',
      nome: '',
      cognome: '',
      codiceFiscale: '',
      email: '',
      qualifica: 'Ordinario',
      dataDomanda: oggiISO(),
      dataAmmissione: '',
    },
  });
  const inizializzato = React.useRef(false);
  React.useEffect(() => {
    if (!socio || inizializzato.current) return;
    inizializzato.current = true;
    const p = socio.persona;
    form.reset({
      tipo: p.tipo,
      nome: p.nome,
      cognome: p.cognome,
      ragioneSociale: p.ragioneSociale ?? '',
      codiceFiscale: p.codiceFiscale ?? '',
      dataNascita: p.dataNascita ?? '',
      luogoNascita: p.luogoNascita ?? '',
      indirizzo: p.indirizzo ?? '',
      cap: p.cap ?? '',
      comune: p.comune ?? '',
      provincia: p.provincia ?? '',
      email: p.email ?? '',
      telefono: p.telefono ?? '',
      note: p.note ?? '',
      qualifica: socio.qualifica,
      dataDomanda: socio.dataDomanda ?? '',
      dataAmmissione: socio.dataAmmissione ?? '',
    });
  }, [socio, form]);

  const tipo = form.watch('tipo');
  const err = form.formState.errors;

  const salva = form.handleSubmit(async (v) => {
    const persona = {
      ...PERSONA_VUOTA,
      tipo: v.tipo,
      nome: v.tipo === 'fisica' ? v.nome : '',
      cognome: v.tipo === 'fisica' ? v.cognome : '',
      ragioneSociale: v.tipo === 'giuridica' ? vuotoANull(v.ragioneSociale) : null,
      codiceFiscale: vuotoANull(v.codiceFiscale),
      dataNascita: vuotoANull(v.dataNascita),
      luogoNascita: vuotoANull(v.luogoNascita),
      indirizzo: vuotoANull(v.indirizzo),
      cap: vuotoANull(v.cap),
      comune: vuotoANull(v.comune),
      provincia: vuotoANull(v.provincia),
      email: vuotoANull(v.email),
      telefono: vuotoANull(v.telefono),
      note: vuotoANull(v.note),
    };
    const ok = await esegui(async () => {
      if (socio) {
        await aggiornaPersona(db, socio.personaId, persona);
        await aggiornaSocio(db, socio.id, { qualifica: v.qualifica, dataDomanda: vuotoANull(v.dataDomanda) });
        return socio.id;
      }
      return creaSocio(db, {
        persona,
        dataDomanda: vuotoANull(v.dataDomanda),
        dataAmmissione: vuotoANull(v.dataAmmissione),
        qualifica: v.qualifica,
      });
    });
    if (ok === undefined) return;
    toast.success(
      socio
        ? 'Scheda aggiornata'
        : v.dataAmmissione
          ? 'Socio iscritto nel libro soci'
          : 'Domanda di ammissione registrata',
    );
    onChiudi();
  });

  return (
    <SheetContent
      larghezza="w-[min(40rem,100vw)]"
      titolo={socio ? socio.nominativo : 'Nuovo socio'}
      descrizione={
        socio ? (
          <span className="flex items-center gap-2">
            {socio.numeroTessera ? `Tessera n. ${socio.numeroTessera}` : 'Senza tessera'}
            <Badge
              tono={socio.stato === 'attivo' ? 'entrata' : socio.stato === 'cessato' ? 'neutro' : 'avviso'}
            >
              {ETICHETTE_STATO_SOCIO[socio.stato]}
            </Badge>
          </span>
        ) : (
          'Compila i dati: quelli con * sono obbligatori'
        )
      }
    >
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={salva}>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {socio && (
            <div className="mb-5 flex flex-wrap gap-2">
              {socio.stato === 'in_attesa' && (
                <>
                  <Button type="button" size="sm" variant="entrata" onClick={() => setDialogo('ammetti')}>
                    <UserCheck /> Ammetti (delibera)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void esegui(() => respingiDomanda(db, socio.id), 'Domanda respinta')}
                  >
                    <CircleX /> Respingi domanda
                  </Button>
                </>
              )}
              {socio.stato === 'attivo' && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => azioni.nuovoPagamentoQuota(socio.id)}
                  >
                    <IdCard /> Registra quota
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDialogo('cessa')}>
                    <UserMinus /> Cessazione
                  </Button>
                </>
              )}
              {socio.stato === 'cessato' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void esegui(() => riattivaSocio(db, socio.id), 'Socio riattivato')}
                >
                  <BadgeCheck /> Annulla cessazione
                </Button>
              )}
            </div>
          )}
          <Tabs defaultValue="anagrafica">
            <TabsList>
              <TabsTrigger value="anagrafica">Anagrafica</TabsTrigger>
              <TabsTrigger value="associativo">Dati associativi</TabsTrigger>
              {socio && <TabsTrigger value="quote">Quote ({dati?.pagamenti.length ?? 0})</TabsTrigger>}
            </TabsList>
            <TabsContent value="anagrafica" className="grid grid-cols-6 gap-4">
              <Campo etichetta="Tipo" className="col-span-6">
                <Select
                  valore={tipo}
                  onValore={(v) => form.setValue('tipo', v as 'fisica' | 'giuridica')}
                  opzioni={[
                    { valore: 'fisica', etichetta: 'Persona fisica' },
                    { valore: 'giuridica', etichetta: 'Ente o società (persona giuridica)' },
                  ]}
                />
              </Campo>
              {tipo === 'fisica' ? (
                <>
                  <Campo etichetta="Nome" errore={err.nome?.message} className="col-span-3" obbligatorio>
                    <Input autoFocus {...form.register('nome')} />
                  </Campo>
                  <Campo
                    etichetta="Cognome"
                    errore={err.cognome?.message}
                    className="col-span-3"
                    obbligatorio
                  >
                    <Input {...form.register('cognome')} />
                  </Campo>
                </>
              ) : (
                <Campo
                  etichetta="Ragione sociale"
                  errore={err.ragioneSociale?.message}
                  className="col-span-6"
                  obbligatorio
                >
                  <Input {...form.register('ragioneSociale')} />
                </Campo>
              )}
              <Campo etichetta="Codice fiscale" errore={err.codiceFiscale?.message} className="col-span-6">
                <Input className="uppercase" {...form.register('codiceFiscale')} />
              </Campo>
              {tipo === 'fisica' && (
                <>
                  <Campo etichetta="Data di nascita" className="col-span-3">
                    <DataInput {...form.register('dataNascita')} />
                  </Campo>
                  <Campo etichetta="Luogo di nascita" className="col-span-3">
                    <Input {...form.register('luogoNascita')} />
                  </Campo>
                </>
              )}
              <Campo etichetta="Indirizzo di residenza" className="col-span-6">
                <Input {...form.register('indirizzo')} />
              </Campo>
              <Campo etichetta="CAP" className="col-span-1">
                <Input maxLength={5} {...form.register('cap')} />
              </Campo>
              <Campo etichetta="Comune" className="col-span-4">
                <Input {...form.register('comune')} />
              </Campo>
              <Campo etichetta="Prov." className="col-span-1">
                <Input maxLength={2} className="uppercase" {...form.register('provincia')} />
              </Campo>
              <Campo etichetta="Email" errore={err.email?.message} className="col-span-3">
                <Input type="email" {...form.register('email')} />
              </Campo>
              <Campo etichetta="Telefono" className="col-span-3">
                <Input type="tel" {...form.register('telefono')} />
              </Campo>
              <Campo etichetta="Note" className="col-span-6">
                <Textarea className="min-h-16" {...form.register('note')} />
              </Campo>
            </TabsContent>
            <TabsContent value="associativo" className="grid grid-cols-2 gap-4">
              <Campo etichetta="Qualifica" aiuto="Es. Ordinario, Fondatore, Onorario" className="col-span-2">
                <Input {...form.register('qualifica')} />
              </Campo>
              <Campo etichetta="Data della domanda di ammissione">
                <DataInput {...form.register('dataDomanda')} />
              </Campo>
              {socio ? (
                <div className="space-y-1.5">
                  <div className="text-sm font-medium">Data della delibera di ammissione</div>
                  <div className="flex h-10 items-center text-[0.9375rem]">
                    {socio.dataAmmissione ? formatData(socio.dataAmmissione) : '—'}
                  </div>
                </div>
              ) : (
                <Campo
                  etichetta="Data della delibera di ammissione"
                  errore={err.dataAmmissione?.message}
                  aiuto={`Se la indichi, riceve subito la tessera n. ${dati?.tessera ?? '…'}. Lasciala vuota se la domanda è ancora da approvare.`}
                >
                  <DataInput {...form.register('dataAmmissione')} />
                </Campo>
              )}
              {socio?.dataCessazione && (
                <p className="col-span-2 rounded-lg bg-muted px-4 py-3 text-sm">
                  Cessato il {formatData(socio.dataCessazione)} per{' '}
                  {CAUSE_CESSAZIONE.find((c) => c.valore === socio.causaCessazione)?.etichetta.toLowerCase()}.
                </p>
              )}
            </TabsContent>
            {socio && (
              <TabsContent value="quote">
                {dati?.pagamenti.length ? (
                  <ul className="divide-y rounded-lg border">
                    {dati.pagamenti.map((p) => (
                      <li key={p.id} className="flex items-center justify-between px-4 py-2.5">
                        <span>{formatData(p.data)}</span>
                        <span className="font-medium tabular">{formatEuro(p.importo)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">Nessuna quota registrata.</p>
                )}
              </TabsContent>
            )}
          </Tabs>
        </div>
        <div className="flex justify-end gap-2 border-t bg-muted/40 px-6 py-4">
          <Button type="button" variant="outline" onClick={onChiudi}>
            Annulla
          </Button>
          <Button type="submit" caricamento={form.formState.isSubmitting}>
            {socio ? 'Salva modifiche' : 'Salva socio'}
          </Button>
        </div>
      </form>

      <Dialog open={dialogo !== null} onOpenChange={(v) => !v && setDialogo(null)}>
        <DialogContent
          titolo={dialogo === 'ammetti' ? 'Ammissione del socio' : 'Cessazione del socio'}
          descrizione={
            dialogo === 'ammetti'
              ? `Indica la data della delibera del Consiglio. Il socio riceverà la tessera n. ${dati?.tessera}.`
              : 'Il socio resta nel libro soci con la data e la causa di cessazione.'
          }
        >
          <div className="grid gap-4">
            <Campo etichetta={dialogo === 'ammetti' ? 'Data della delibera' : 'Data di cessazione'}>
              <DataInput value={dataAzione} onChange={(e) => setDataAzione(e.target.value)} />
            </Campo>
            {dialogo === 'cessa' && (
              <Campo etichetta="Causa">
                <Select
                  valore={causa}
                  onValore={(v) => setCausa(v as CausaCessazione)}
                  opzioni={CAUSE_CESSAZIONE.map((c) => ({ valore: c.valore, etichetta: c.etichetta }))}
                />
              </Campo>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogo(null)}>
              Annulla
            </Button>
            <Button
              disabled={!isDataISO(dataAzione)}
              onClick={async () => {
                if (!socio) return;
                if (dialogo === 'ammetti') {
                  const n = await esegui(() => ammettiSocio(db, socio.id, dataAzione));
                  if (n) toast.success(`Socio ammesso con tessera n. ${n}`);
                } else
                  await esegui(() => cessaSocio(db, socio.id, dataAzione, causa), 'Cessazione registrata');
                setDialogo(null);
              }}
            >
              Conferma
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SheetContent>
  );
}
