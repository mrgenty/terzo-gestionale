// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { FileText, FolderArchive, Link2, Trash2, Unlink, Upload } from 'lucide-react';
import {
  aggiornaDocumento,
  CLASSI_DOCUMENTO,
  collegaDocumento,
  elencoDocumenti,
  eliminaDocumento,
  scollegaDocumento,
  type AmbitoDocumento,
  type DocumentoConCollegamenti,
} from '@/data/repo/documenti';
import { elencoPersone } from '@/data/repo/soci';
import { elencoVolontari } from '@/data/repo/registri';
import { elencoCinquePerMille, elencoEventi, elencoRaccolte } from '@/data/repo/gestione';
import { nomePersona } from '@/domain/types';
import { aggiungiGiorni, formatData, oggiISO } from '@/domain/date';
import { Button } from '@/ui/button';
import { Badge, PageHeader, StatoVuoto } from '@/ui/misc';
import { Campo, DataInput, Input, Select, Textarea } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { Tabella, type ColonnaTabella } from '@/ui/tabella';
import { esegui, useApp, useDati } from '@/app/stato';
import { apriDocumento, caricaDocumento } from '@/app/componenti/DocumentiCollegati';
import { useModuli } from '@/app/componenti/Attribuzioni';

const ETICHETTE_AMBITO_DOC: Record<AmbitoDocumento, string> = {
  movimento: 'Movimento',
  persona: 'Persona / fornitore',
  volontario: 'Volontario',
  evento: 'Evento',
  raccolta: 'Raccolta fondi',
  cinquepermille: '5 per mille',
};

const etichettaClasse = (c: string) => CLASSI_DOCUMENTO.find((x) => x.valore === c)?.etichetta ?? c;

const dimensione = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

/** Nomi leggibili degli elementi a cui i documenti possono essere collegati. */
function useNomiCollegamenti() {
  const { dati } = useDati(async (d) => {
    const [persone, volontari, eventi, raccolte, annualita, movimenti] = await Promise.all([
      elencoPersone(d),
      elencoVolontari(d),
      elencoEventi(d),
      elencoRaccolte(d),
      elencoCinquePerMille(d),
      d.select<{ id: number; data: string; descrizione: string }>(
        "SELECT id, data, descrizione FROM movimenti WHERE id IN (SELECT riferimentoId FROM documentiCollegamenti WHERE ambito = 'movimento')",
      ),
    ]);
    const opzioni: Record<AmbitoDocumento, { valore: string; etichetta: string }[]> = {
      persona: persone.map((p) => ({ valore: String(p.id), etichetta: nomePersona(p) })),
      volontario: volontari.map((v) => ({ valore: String(v.id), etichetta: v.nominativo })),
      evento: eventi.map((e) => ({ valore: String(e.id), etichetta: e.nome })),
      raccolta: raccolte.map((r) => ({ valore: String(r.id), etichetta: r.nome })),
      cinquepermille: annualita.map((a) => ({
        valore: String(a.id),
        etichetta: `Anno finanziario ${a.annoFinanziario}`,
      })),
      movimento: movimenti.map((m) => ({
        valore: String(m.id),
        etichetta: `${formatData(m.data)} · ${m.descrizione}`,
      })),
    };
    return opzioni;
  });
  const nome = (ambito: AmbitoDocumento, id: number) =>
    dati?.[ambito].find((o) => o.valore === String(id))?.etichetta ?? `#${id}`;
  return { opzioni: dati, nome };
}

const LINK: Partial<Record<AmbitoDocumento, string>> = {
  evento: '/eventi/',
  raccolta: '/raccolte/',
  cinquepermille: '/cinque-per-mille/',
};

export function Documenti() {
  const { db } = useApp();
  const oggi = oggiISO();
  const { dati, caricamento } = useDati((d) => elencoDocumenti(d));
  const { nome } = useNomiCollegamenti();
  const [aperto, setAperto] = React.useState<DocumentoConCollegamenti | null>(null);
  const traMese = aggiungiGiorni(oggi, 30);

  const colonne: ColonnaTabella<DocumentoConCollegamenti>[] = [
    {
      id: 'titolo',
      titolo: 'Documento',
      riempi: true,
      valore: (d) => `${d.titolo} ${d.numero ?? ''} ${d.note ?? ''} ${d.nomeFile}`,
      cella: (d) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{d.titolo}</div>
          <div className="truncate text-sm text-muted-foreground">
            {d.numero ? `n. ${d.numero} · ` : ''}
            {d.nomeFile} · {dimensione(d.dimensione)}
          </div>
        </div>
      ),
    },
    {
      id: 'classe',
      titolo: 'Tipo',
      valore: (d) => etichettaClasse(d.classe),
      cella: (d) => etichettaClasse(d.classe),
      nascondiSotto: 'lg',
    },
    {
      id: 'data',
      titolo: 'Data',
      tipo: 'data',
      valore: (d) => d.dataDocumento,
      cella: (d) => (d.dataDocumento ? formatData(d.dataDocumento) : '—'),
    },
    {
      id: 'scadenza',
      titolo: 'Scadenza',
      tipo: 'data',
      valore: (d) => d.scadenza,
      cella: (d) =>
        d.scadenza ? (
          <Badge tono={d.scadenza < oggi ? 'uscita' : d.scadenza <= traMese ? 'avviso' : 'neutro'}>
            {formatData(d.scadenza)}
          </Badge>
        ) : (
          '—'
        ),
    },
    {
      id: 'collegamenti',
      titolo: 'Collegato a',
      nascondiSotto: 'xl',
      valore: (d) => d.collegamenti.map((c) => nome(c.ambito, c.riferimentoId)).join(', '),
      cella: (d) =>
        d.collegamenti.length ? (
          <span className="text-sm">
            {d.collegamenti
              .slice(0, 2)
              .map((c) => nome(c.ambito, c.riferimentoId))
              .join(', ')}
            {d.collegamenti.length > 2 ? ` e altri ${d.collegamenti.length - 2}` : ''}
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Nessuno</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        titolo="Archivio documenti"
        descrizione="Fatture, ricevute, contratti, polizze e giustificativi, salvati nel file dell'ente e inclusi nei backup"
        icona={FolderArchive}
        azioni={
          <Button onClick={() => void caricaDocumento(db, null)}>
            <Upload /> Carica documento
          </Button>
        }
      />
      <Tabella
        dati={dati}
        caricamento={caricamento}
        colonne={colonne}
        nomeExport="Documenti"
        segnapostoCerca="Cerca per titolo, numero, note o nome del file…"
        onRiga={setAperto}
        testId="tabella-documenti"
        filtri={[
          {
            id: 'scadenza',
            etichetta: 'In scadenza o scaduti',
            test: (d) => !!d.scadenza && d.scadenza <= traMese,
          },
          { id: 'scollegati', etichetta: 'Non collegati', test: (d) => d.collegamenti.length === 0 },
          ...CLASSI_DOCUMENTO.filter((c) => dati?.some((d) => d.classe === c.valore)).map((c) => ({
            id: c.valore,
            etichetta: c.etichetta,
            test: (d: DocumentoConCollegamenti) => d.classe === c.valore,
          })),
        ]}
        vuoto={
          <StatoVuoto
            icona={FolderArchive}
            titolo="Archivio vuoto"
            testo="Carica qui i documenti dell'ente. Puoi anche allegarli direttamente da un movimento, un evento o una raccolta fondi."
            azione={
              <Button onClick={() => void caricaDocumento(db, null)}>
                <Upload /> Carica il primo documento
              </Button>
            }
          />
        }
      />
      <SchedaDocumento documento={aperto} onChiudi={() => setAperto(null)} />
    </div>
  );
}

function SchedaDocumento({
  documento,
  onChiudi,
}: {
  documento: DocumentoConCollegamenti | null;
  onChiudi: () => void;
}) {
  const { db } = useApp();
  const moduli = useModuli();
  const { opzioni, nome } = useNomiCollegamenti();
  const { dati: elenco } = useDati((d) => elencoDocumenti(d), [documento?.id]);
  const d = documento ? (elenco?.find((x) => x.id === documento.id) ?? documento) : null;
  const [f, setF] = React.useState({
    titolo: '',
    classe: 'altro',
    numero: '',
    dataDocumento: '',
    scadenza: '',
    note: '',
  });
  const [nuovo, setNuovo] = React.useState<{ ambito: AmbitoDocumento | ''; id: string }>({
    ambito: '',
    id: '',
  });
  const [elimina, setElimina] = React.useState(false);
  React.useEffect(() => {
    if (documento)
      setF({
        titolo: documento.titolo,
        classe: documento.classe,
        numero: documento.numero ?? '',
        dataDocumento: documento.dataDocumento ?? '',
        scadenza: documento.scadenza ?? '',
        note: documento.note ?? '',
      });
    setNuovo({ ambito: '', id: '' });
  }, [documento]);
  const ambitiCollegabili: AmbitoDocumento[] = [
    'persona',
    'volontario',
    'evento',
    'raccolta',
    ...(moduli.cinquePerMille ? (['cinquepermille'] as const) : []),
  ];
  return (
    <Dialog open={!!documento} onOpenChange={(v) => !v && onChiudi()}>
      <DialogContent
        titolo="Documento"
        descrizione={d ? `${d.nomeFile} · archiviato il ${formatData(d.creatoIl.slice(0, 10))}` : undefined}
        larghezza="max-w-2xl"
      >
        {d && (
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await esegui(() =>
                aggiornaDocumento(db, d.id, {
                  titolo: f.titolo.trim() || d.titolo,
                  classe: f.classe,
                  numero: f.numero || null,
                  dataDocumento: f.dataDocumento || null,
                  scadenza: f.scadenza || null,
                  note: f.note || null,
                }).then(() => true),
              );
              if (ok) {
                toast.success('Documento aggiornato');
                onChiudi();
              }
            }}
          >
            <Campo etichetta="Titolo" className="sm:col-span-2">
              <Input value={f.titolo} onChange={(e) => setF({ ...f, titolo: e.target.value })} />
            </Campo>
            <Campo etichetta="Tipo di documento">
              <Select
                valore={f.classe}
                onValore={(v) => setF({ ...f, classe: v })}
                opzioni={CLASSI_DOCUMENTO.map((c) => ({ valore: c.valore, etichetta: c.etichetta }))}
              />
            </Campo>
            <Campo etichetta="Numero">
              <Input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} />
            </Campo>
            <Campo etichetta="Data del documento">
              <DataInput
                value={f.dataDocumento}
                onChange={(e) => setF({ ...f, dataDocumento: e.target.value })}
              />
            </Campo>
            <Campo
              etichetta="Scadenza"
              aiuto="Per polizze, contratti, documenti d'identità: compare nello scadenzario."
            >
              <DataInput value={f.scadenza} onChange={(e) => setF({ ...f, scadenza: e.target.value })} />
            </Campo>
            <Campo etichetta="Note" className="sm:col-span-2">
              <Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            </Campo>
            <div className="sm:col-span-2">
              <div className="mb-2 text-sm font-medium">Collegato a</div>
              {d.collegamenti.length === 0 && (
                <p className="text-sm text-muted-foreground">Nessun collegamento.</p>
              )}
              <ul className="space-y-1">
                {d.collegamenti.map((c) => (
                  <li key={`${c.ambito}-${c.riferimentoId}`} className="flex items-center gap-2 text-sm">
                    <Badge tono="neutro">{ETICHETTE_AMBITO_DOC[c.ambito]}</Badge>
                    {LINK[c.ambito] ? (
                      <Link
                        to={`${LINK[c.ambito]}${c.riferimentoId}`}
                        className="min-w-0 flex-1 truncate text-primary hover:underline"
                        onClick={onChiudi}
                      >
                        {nome(c.ambito, c.riferimentoId)}
                      </Link>
                    ) : (
                      <span className="min-w-0 flex-1 truncate">{nome(c.ambito, c.riferimentoId)}</span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Scollega"
                      onClick={() =>
                        void esegui(() =>
                          scollegaDocumento(db, d.id, c.ambito, c.riferimentoId).then(() => true),
                        )
                      }
                    >
                      <Unlink />
                    </Button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Select
                  aria-label="Tipo di collegamento"
                  className="w-44"
                  valore={nuovo.ambito || undefined}
                  segnaposto="Collega a…"
                  onValore={(v) => setNuovo({ ambito: v as AmbitoDocumento, id: '' })}
                  opzioni={ambitiCollegabili.map((a) => ({ valore: a, etichetta: ETICHETTE_AMBITO_DOC[a] }))}
                />
                {nuovo.ambito && (
                  <Select
                    aria-label="Elemento da collegare"
                    className="min-w-56 flex-1"
                    valore={nuovo.id || undefined}
                    onValore={(v) => setNuovo({ ...nuovo, id: v })}
                    opzioni={opzioni?.[nuovo.ambito] ?? []}
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={!nuovo.ambito || !nuovo.id}
                  onClick={async () => {
                    const ok = await esegui(() =>
                      collegaDocumento(db, d.id, nuovo.ambito as AmbitoDocumento, Number(nuovo.id)).then(
                        () => true,
                      ),
                    );
                    if (ok) setNuovo({ ambito: '', id: '' });
                  }}
                >
                  <Link2 /> Collega
                </Button>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Per collegarlo a un movimento, aprilo dalla prima nota.
              </p>
            </div>
            <DialogFooter className="sm:col-span-2 sm:justify-between">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-uscita"
                  onClick={() => setElimina(true)}
                >
                  <Trash2 /> Elimina
                </Button>
                <Button type="button" variant="outline" onClick={() => void apriDocumento(db, d.id)}>
                  <FileText /> Apri file
                </Button>
              </div>
              <Button type="submit">Salva</Button>
            </DialogFooter>
          </form>
        )}
        <Conferma
          aperto={elimina}
          onAperto={setElimina}
          titolo="Eliminare definitivamente il documento?"
          descrizione="Il file viene cancellato dall'archivio e scollegato da tutti gli elementi. Non si può annullare: se ti serve, conservane una copia o fai prima un backup."
          testoConferma="Elimina definitivamente"
          pericolosa
          onConferma={async () => {
            if (!d) return;
            const ok = await esegui(() => eliminaDocumento(db, d.id).then(() => true), 'Documento eliminato');
            if (ok) onChiudi();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
