// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { toast } from 'sonner';
import { Download, Eraser, FileJson, FileText, Printer, ShieldCheck, ShieldUser } from 'lucide-react';
import { elencoPersone } from '@/data/repo/soci';
import { elencoConsensi, registraConsenso } from '@/data/repo/registri';
import { anonimizzaPersona, datiPersona, legamiPersona } from '@/data/repo/privacyImport';
import { pianoAnonimizzazione, ETICHETTE_CAMPI } from '@/domain/privacy';
import { formatData, oggiISO } from '@/domain/date';
import { nomePersona, type TipoConsenso } from '@/domain/types';
import { Button } from '@/ui/button';
import { Avviso, Badge, Card, CardHeader, PageHeader, StatoVuoto } from '@/ui/misc';
import { Switch } from '@/ui/form';
import { Conferma } from '@/ui/overlay';
import { esegui, useApp, useDati } from '@/app/stato';
import { SceltaPersona } from '@/app/pannelli/SceltaPersona';
import { salvaJson, salvaPdf } from '@/lib/salva';
import { pdfDatiPersona, pdfInformativaPrivacy } from '@/lib/pdf/documenti';

const CONSENSI: { tipo: TipoConsenso; etichetta: string; descrizione: string }[] = [
  {
    tipo: 'trattamento',
    etichetta: 'Presa visione dell’informativa',
    descrizione: 'Ha ricevuto e firmato l’informativa privacy',
  },
  {
    tipo: 'comunicazioni',
    etichetta: 'Comunicazioni sulle attività',
    descrizione: 'Newsletter, inviti, aggiornamenti',
  },
  { tipo: 'immagini', etichetta: 'Foto e video', descrizione: 'Uso di immagini in cui compare' },
];

export function Privacy() {
  const { db, ente } = useApp();
  const [personaId, setPersonaId] = React.useState<number | null>(null);
  const [conferma, setConferma] = React.useState(false);
  const { dati: persone } = useDati((d) => elencoPersone(d));
  const { dati } = useDati(
    async (d) =>
      personaId
        ? { consensi: await elencoConsensi(d, personaId), legami: await legamiPersona(d, personaId) }
        : null,
    [personaId],
  );
  const persona = persone?.find((p) => p.id === personaId);
  const piano = dati?.legami ? pianoAnonimizzazione(dati.legami) : null;
  const ultimo = (t: TipoConsenso) => dati?.consensi.find((c) => c.tipo === t);

  return (
    <div>
      <PageHeader
        titolo="Privacy (GDPR)"
        descrizione="Consensi, informativa, accesso ai dati e cancellazione"
        azioni={
          <Button
            variant="outline"
            onClick={() => void salvaPdf('Informativa privacy', pdfInformativaPrivacy(ente))}
          >
            <Printer /> Stampa informativa
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <Card className="h-fit p-5">
          <div className="mb-2 text-sm font-medium">Scegli una persona</div>
          <SceltaPersona persone={persone ?? []} valore={personaId} onValore={setPersonaId} />
          <p className="mt-3 text-sm text-muted-foreground">
            Soci, volontari e donatori: tutte le persone registrate nell'archivio.
          </p>
        </Card>
        {!persona ? (
          <Card>
            <StatoVuoto
              icona={ShieldUser}
              titolo="Seleziona una persona"
              testo="Potrai registrare i consensi, esportare i suoi dati o cancellarli nel rispetto dei libri obbligatori."
            />
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader
                titolo={`Consensi di ${nomePersona(persona)}`}
                descrizione="Ogni modifica viene registrata con la data, così resta traccia dello storico."
              />
              <ul className="divide-y px-5 pb-3">
                {CONSENSI.map((c) => {
                  const u = ultimo(c.tipo);
                  return (
                    <li key={c.tipo} className="flex items-center gap-4 py-3">
                      <div className="flex-1">
                        <div className="font-medium">{c.etichetta}</div>
                        <div className="text-sm text-muted-foreground">
                          {c.descrizione}
                          {u && ` · ${u.prestato ? 'prestato' : 'negato'} il ${formatData(u.data)}`}
                        </div>
                      </div>
                      <Switch
                        aria-label={c.etichetta}
                        checked={!!u?.prestato}
                        onCheckedChange={(v) =>
                          void esegui(
                            () =>
                              registraConsenso(db, {
                                personaId: persona.id,
                                tipo: c.tipo,
                                prestato: v,
                                data: oggiISO(),
                              }).then(() => true),
                            v ? 'Consenso registrato' : 'Revoca registrata',
                          )
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card>
              <CardHeader
                titolo="Accesso e portabilità dei dati"
                descrizione="Consegna alla persona tutti i dati che la riguardano (artt. 15 e 20 GDPR)."
              />
              <div className="flex flex-wrap gap-2 px-5 pb-5">
                <Button
                  variant="outline"
                  onClick={async () =>
                    void salvaPdf(
                      `Dati personali - ${nomePersona(persona)}`,
                      pdfDatiPersona(ente, await datiPersona(db, persona.id)),
                    )
                  }
                >
                  <FileText /> Esporta in PDF
                </Button>
                <Button
                  variant="outline"
                  onClick={async () =>
                    void salvaJson(`dati-${nomePersona(persona)}`, await datiPersona(db, persona.id))
                  }
                >
                  <FileJson /> Esporta in JSON
                </Button>
              </div>
            </Card>
            <Card>
              <CardHeader
                titolo="Cancellazione (diritto all'oblio)"
                descrizione="Cosa verrà cancellato e cosa no, e perché."
              />
              <div className="space-y-4 px-5 pb-5">
                {persona.anonimizzata ? (
                  <Avviso tono="info" icona={ShieldCheck}>
                    Dati già anonimizzati.
                  </Avviso>
                ) : (
                  piano && (
                    <>
                      <ul className="list-disc space-y-1 pl-5 text-[0.9375rem]">
                        {piano.spiegazione.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                      {piano.conservati.length > 0 && (
                        <div className="rounded-lg border">
                          <div className="border-b bg-muted/50 px-4 py-2 text-sm font-medium">
                            Dati che restano (obbligo di conservazione)
                          </div>
                          <ul className="divide-y text-sm">
                            {[
                              ...new Map(
                                piano.conservati.map((c) => [
                                  c.motivo,
                                  piano.conservati
                                    .filter((x) => x.motivo === c.motivo)
                                    .map((x) => ETICHETTE_CAMPI[x.campo]),
                                ]),
                              ),
                            ].map(([motivo, campi]) => (
                              <li key={motivo} className="px-4 py-2">
                                <span className="font-medium">{campi.join(', ')}</span>
                                <span className="block text-muted-foreground">{motivo}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {piano.cancellati.map((c) => (
                          <Badge key={c} tono="uscita">
                            {ETICHETTE_CAMPI[c]}
                          </Badge>
                        ))}
                      </div>
                      <Button variant="destructive" onClick={() => setConferma(true)}>
                        <Eraser />{' '}
                        {piano.completa ? 'Anonimizza completamente' : 'Cancella i dati non obbligatori'}
                      </Button>
                    </>
                  )
                )}
              </div>
            </Card>
          </div>
        )}
      </div>
      <Conferma
        aperto={conferma}
        onAperto={setConferma}
        titolo="Confermi la cancellazione?"
        descrizione="Questa operazione non si può annullare. Prima di procedere puoi esportare i dati per consegnarli alla persona."
        testoConferma="Sì, cancella"
        pericolosa
        onConferma={async () => {
          if (!personaId) return;
          const p = await esegui(() => anonimizzaPersona(db, personaId));
          if (p) toast.success(p.completa ? 'Persona anonimizzata' : 'Dati non obbligatori cancellati');
        }}
      >
        <Button
          variant="link"
          className="mb-2"
          onClick={async () => personaId && void salvaJson('dati-persona', await datiPersona(db, personaId))}
        >
          <Download /> Esporta prima i dati
        </Button>
      </Conferma>
    </div>
  );
}
