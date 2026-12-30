// SPDX-License-Identifier: EUPL-1.2
/** Pannello laterale per inserire o modificare un movimento: pensato per registrare una spesa in pochi secondi. */
import * as React from 'react';
import { toast } from 'sonner';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Lock, Paperclip, Trash2, X } from 'lucide-react';
import type { TipoMovimento } from '@/domain/types';
import { oggiISO, compresaTra, formatData } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { latoMovimento } from '@/domain/storni';
import { suggerisciCategoria } from '@/domain/suggerimento';
import { elencoCategorie, elencoConti } from '@/data/repo/ente';
import {
  controparti,
  creaMovimento,
  aggiornaMovimento,
  eliminaMovimento,
  leggiMovimento,
  storicoDescrizioni,
  type MovimentoEsteso,
} from '@/data/repo/movimenti';
import { piattaforma, type FileLetto } from '@/platform';
import { archiviaDocumento, controllaDocumento, DIMENSIONE_MASSIMA_DOCUMENTO } from '@/data/repo/documenti';
import { DocumentiCollegati } from '../componenti/DocumentiCollegati';
import { AttribuzioniMovimento } from '../componenti/Attribuzioni';
import { SheetContent } from '@/ui/overlay';
import { Button } from '@/ui/button';
import { Campo, DataInput, ImportoInput, Input, Interruttore, Select } from '@/ui/form';
import { Avviso, Kbd, Termine } from '@/ui/misc';
import { cn } from '@/ui/cn';
import { esegui, messaggioErrore, notificaConAnnulla, useApp, useDati } from '../stato';
import { preferenza } from '../preferenze';
import { SceltaCategoria } from './SceltaCategoria';

const TIPI: { valore: TipoMovimento; etichetta: string; icona: typeof ArrowUpRight; cls: string }[] = [
  {
    valore: 'uscita',
    etichetta: 'Uscita',
    icona: ArrowUpRight,
    cls: 'data-[on=true]:bg-uscita data-[on=true]:text-white dark:data-[on=true]:text-[#2a1210]',
  },
  {
    valore: 'entrata',
    etichetta: 'Entrata',
    icona: ArrowDownLeft,
    cls: 'data-[on=true]:bg-entrata data-[on=true]:text-white dark:data-[on=true]:text-[#10261a]',
  },
  {
    valore: 'giroconto',
    etichetta: 'Giroconto',
    icona: ArrowLeftRight,
    cls: 'data-[on=true]:bg-foreground data-[on=true]:text-background',
  },
];

export function PannelloMovimento({
  id,
  tipoIniziale,
  preset,
  onChiudi,
}: {
  id?: number;
  tipoIniziale: TipoMovimento;
  preset?: { categoriaId?: number; contoId?: number };
  onChiudi: () => void;
}) {
  const { db, esercizio, esercizi, voce } = useApp();
  const { dati } = useDati(
    async (d) => {
      const [categorie, conti, storico, cp, esistente] = await Promise.all([
        elencoCategorie(d),
        elencoConti(d, true),
        storicoDescrizioni(d),
        controparti(d),
        id ? leggiMovimento(d, id) : Promise.resolve(null),
      ]);
      return { categorie, conti, storico, controparti: cp, esistente };
    },
    [id],
  );

  const oggi = oggiISO();
  const dataPredefinita = compresaTra(oggi, esercizio.dataInizio, esercizio.dataFine)
    ? oggi
    : esercizio.stato === 'aperto'
      ? esercizio.dataInizio
      : oggi;
  const [tipo, setTipo] = React.useState<TipoMovimento>(tipoIniziale);
  const [importo, setImporto] = React.useState<number | null>(null);
  const [descrizione, setDescrizione] = React.useState('');
  const [categoriaId, setCategoriaId] = React.useState<number | null>(preset?.categoriaId ?? null);
  const [sceltaManuale, setSceltaManuale] = React.useState(!!preset?.categoriaId);
  const [storno, setStorno] = React.useState(false);
  const [data, setData] = React.useState(dataPredefinita);
  const [contoId, setContoId] = React.useState<number | null>(
    preset?.contoId ?? (Number(preferenza.leggi(`conto:${voce.id}`, '0')) || null),
  );
  const [contoDest, setContoDest] = React.useState<number | null>(null);
  const [controparte, setControparte] = React.useState('');
  const [allegato, setAllegato] = React.useState<string | null>(null);
  const [daArchiviare, setDaArchiviare] = React.useState<FileLetto | null>(null);
  const [salvataggio, setSalvataggio] = React.useState(false);
  const [errori, setErrori] = React.useState<Record<string, string>>({});
  const caricato = React.useRef(false);

  // inizializzazione da movimento esistente o valori predefiniti
  React.useEffect(() => {
    if (!dati || caricato.current) return;
    caricato.current = true;
    const m: MovimentoEsteso | null = dati.esistente;
    if (m) {
      setTipo(m.tipo);
      setImporto(m.importo);
      setDescrizione(m.descrizione);
      setCategoriaId(m.categoriaId);
      setSceltaManuale(true);
      setStorno(m.storno);
      setData(m.data);
      setContoId(m.contoId);
      setContoDest(m.contoDestinazioneId);
      setControparte(m.controparte ?? '');
      setAllegato(m.allegato);
    } else if (!dati.conti.some((c) => c.id === contoId)) {
      setContoId(dati.conti[0]?.id ?? null);
    }
  }, [dati, contoId]);

  /** Tipo delle categorie da proporre: per uno storno è quello opposto. */
  const lato = latoMovimento({ tipo, storno });
  const suggerita = React.useMemo(() => {
    if (!dati || lato === 'giroconto' || descrizione.trim().length < 3) return null;
    return suggerisciCategoria(descrizione, lato, dati.categorie, dati.storico);
  }, [dati, descrizione, lato]);

  // la categoria suggerita viene applicata finché l'utente non ne sceglie una
  React.useEffect(() => {
    if (!sceltaManuale && suggerita) setCategoriaId(suggerita);
  }, [suggerita, sceltaManuale]);

  const esistente = dati?.esistente ?? null;
  const esDelMovimento = esercizi.find((e) => compresaTra(data, e.dataInizio, e.dataFine));
  const bloccato =
    (esistente && esercizi.find((e) => e.id === esistente.esercizioId)?.stato === 'chiuso') ||
    esDelMovimento?.stato === 'chiuso';
  const collegato = esistente && (esistente.origine === 'quota' || esistente.origine === 'donazione');

  /** Cambiando lato la categoria già scelta non è più adatta: si riparte dal suggerimento. */
  const cambiaLato = (nuovoTipo: TipoMovimento, nuovoStorno: boolean) => {
    setTipo(nuovoTipo);
    setStorno(nuovoStorno);
    const nuovoLato = latoMovimento({ tipo: nuovoTipo, storno: nuovoStorno });
    if (!sceltaManuale) setCategoriaId(null);
    else if (dati?.categorie.find((c) => c.id === categoriaId)?.tipo !== nuovoLato) {
      setCategoriaId(null);
      setSceltaManuale(false);
    }
  };

  const salva = async () => {
    const e: Record<string, string> = {};
    if (!importo || importo <= 0) e.importo = "Scrivi l'importo";
    if (!descrizione.trim()) e.descrizione = 'Scrivi una breve descrizione';
    if (!contoId) e.conto = 'Scegli il conto';
    if (tipo === 'giroconto' && (!contoDest || contoDest === contoId))
      e.contoDest = 'Scegli un conto di destinazione diverso';
    setErrori(e);
    if (Object.keys(e).length) return;
    setSalvataggio(true);
    const valori = {
      data,
      tipo,
      contoId: contoId!,
      contoDestinazioneId: tipo === 'giroconto' ? contoDest : null,
      importo: importo!,
      descrizione,
      controparte: controparte || null,
      categoriaId: tipo === 'giroconto' ? null : categoriaId,
      storno: tipo !== 'giroconto' && storno,
      allegato,
    };
    const r = await esegui(async () => {
      if (esistente) {
        await aggiornaMovimento(db, esistente.id, valori);
        return esistente.id;
      }
      // l'allegato si controlla prima di registrare il movimento: se non è valido non si scrive nulla
      if (daArchiviare) controllaDocumento(daArchiviare.nome, daArchiviare.bytes);
      const id = await creaMovimento(db, valori);
      if (daArchiviare) {
        await archiviaDocumento(db, {
          titolo: daArchiviare.nome.replace(/\.[^.]+$/, ''),
          classe: tipo === 'uscita' ? 'fattura' : 'ricevuta',
          dataDocumento: data,
          nomeFile: daArchiviare.nome,
          bytes: daArchiviare.bytes,
          collegamenti: [{ ambito: 'movimento', riferimentoId: id }],
        });
      }
      return id;
    });
    setSalvataggio(false);
    if (r === undefined) return;
    preferenza.scrivi(`conto:${voce.id}`, String(contoId));
    const nome = tipo === 'entrata' ? 'Entrata' : tipo === 'uscita' ? 'Uscita' : 'Giroconto';
    if (esistente) toast.success(`${nome} aggiornata`);
    else {
      toast.success(`${nome} di ${formatEuro(importo!)} registrata`, {
        description:
          categoriaId || tipo === 'giroconto'
            ? undefined
            : 'Senza categoria: ricordati di assegnarla prima del rendiconto.',
        action: {
          label: 'Annulla',
          onClick: () => void esegui(() => eliminaMovimento(db, r), 'Registrazione annullata'),
        },
        duration: 5000,
      });
    }
    onChiudi();
  };

  const elimina = async () => {
    if (!esistente) return;
    const ist = await esegui(() => eliminaMovimento(db, esistente.id));
    if (!ist) return;
    notificaConAnnulla(db, 'Movimento eliminato', ist);
    onChiudi();
  };

  const conti = dati?.conti ?? [];
  const titolo = esistente
    ? 'Modifica movimento'
    : tipo === 'entrata'
      ? 'Nuova entrata'
      : tipo === 'uscita'
        ? 'Nuova uscita'
        : 'Nuovo giroconto';

  return (
    <SheetContent
      titolo={titolo}
      descrizione={esistente ? `Registrato il ${formatData(esistente.data)}` : 'Premi Invio per salvare'}
    >
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(ev) => {
          ev.preventDefault();
          void salva();
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
            ev.preventDefault();
            void salva();
          }
        }}
      >
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {bloccato && (
            <Avviso tono="avviso" icona={Lock} titolo="Esercizio chiuso">
              I movimenti degli esercizi chiusi non si possono modificare. Per correggere, riapri l'esercizio
              dalle Impostazioni.
            </Avviso>
          )}
          {collegato && (
            <Avviso
              tono="info"
              titolo={`Collegato a ${esistente!.origine === 'quota' ? 'un pagamento di quota' : 'una donazione'}`}
            >
              Importo e data si modificano dal modulo {esistente!.origine === 'quota' ? 'Quote' : 'Donazioni'}
              .
            </Avviso>
          )}
          <div
            role="radiogroup"
            aria-label="Tipo di movimento"
            className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
          >
            {TIPI.map((t) => (
              <button
                key={t.valore}
                type="button"
                role="radio"
                aria-checked={tipo === t.valore}
                data-on={tipo === t.valore}
                disabled={!!esistente && (collegato || t.valore === 'giroconto' || tipo === 'giroconto')}
                onClick={() => cambiaLato(t.valore, false)}
                className={cn(
                  'flex h-9 items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground transition-colors disabled:opacity-50',
                  t.cls,
                )}
              >
                <t.icona className="size-4" /> {t.etichetta}
              </button>
            ))}
          </div>

          <Campo etichetta="Importo" errore={errori.importo}>
            <ImportoInput
              valore={importo}
              onValore={setImporto}
              grande
              autoFocus
              disabled={bloccato || !!collegato}
            />
          </Campo>

          <Campo etichetta="Descrizione" errore={errori.descrizione}>
            <Input
              value={descrizione}
              onChange={(e) => setDescrizione(e.target.value)}
              placeholder={
                tipo === 'uscita'
                  ? 'Es. Bolletta luce marzo'
                  : tipo === 'entrata'
                    ? 'Es. Offerte festa di primavera'
                    : 'Es. Prelievo per piccole spese'
              }
              disabled={bloccato}
            />
          </Campo>

          {tipo !== 'giroconto' && !collegato && !bloccato && (
            <Interruttore
              etichetta="È un rimborso o uno storno"
              descrizione={
                tipo === 'entrata'
                  ? "Soldi che tornano indietro da una spesa: riducono l'uscita, non aumentano le entrate."
                  : "Soldi restituiti a chi li aveva versati: riducono l'entrata, non aumentano le uscite."
              }
              checked={storno}
              onChange={(v) => cambiaLato(tipo, v)}
            />
          )}

          {lato !== 'giroconto' ? (
            <Campo
              etichetta={storno ? `Categoria di ${lato} da ridurre` : 'Categoria'}
              aiuto={
                !categoriaId
                  ? 'Puoi lasciarla vuota e sceglierla dopo, ma serve per il rendiconto.'
                  : undefined
              }
            >
              <SceltaCategoria
                categorie={dati?.categorie ?? []}
                tipo={lato}
                valore={categoriaId}
                onValore={(v) => {
                  setCategoriaId(v);
                  setSceltaManuale(true);
                }}
                suggerita={suggerita}
              />
            </Campo>
          ) : (
            <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">
              Un <Termine id="giroconto">giroconto</Termine> sposta soldi tra due conti dell'associazione e
              non compare nel rendiconto.
            </p>
          )}

          <div className="grid grid-cols-2 gap-4">
            <Campo etichetta="Data">
              <DataInput
                value={data}
                onChange={(e) => setData(e.target.value)}
                required
                disabled={bloccato || !!collegato}
              />
            </Campo>
            <Campo
              etichetta={
                tipo === 'giroconto' ? 'Dal conto' : tipo === 'entrata' ? 'Incassato su' : 'Pagato da'
              }
              errore={errori.conto}
            >
              <Select
                valore={contoId ? String(contoId) : undefined}
                onValore={(v) => setContoId(Number(v))}
                opzioni={conti.map((c) => ({ valore: String(c.id), etichetta: c.nome }))}
                disabled={bloccato}
              />
            </Campo>
          </div>
          {tipo === 'giroconto' && (
            <Campo etichetta="Al conto" errore={errori.contoDest}>
              <Select
                valore={contoDest ? String(contoDest) : undefined}
                onValore={(v) => setContoDest(Number(v))}
                opzioni={conti
                  .filter((c) => c.id !== contoId)
                  .map((c) => ({ valore: String(c.id), etichetta: c.nome }))}
              />
            </Campo>
          )}
          {tipo !== 'giroconto' && (
            <Campo etichetta={tipo === 'entrata' ? 'Da chi (facoltativo)' : 'A chi (facoltativo)'}>
              <Input
                value={controparte}
                onChange={(e) => setControparte(e.target.value)}
                list="controparti"
                placeholder="Fornitore, ente, persona…"
                disabled={bloccato}
              />
            </Campo>
          )}
          <datalist id="controparti">
            {dati?.controparti.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <div>
            <div className="mb-1.5 text-sm font-medium">Giustificativi (facoltativo)</div>
            {allegato && (
              <div className="mb-2 flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
                <Paperclip className="size-4 text-muted-foreground" />
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-primary hover:underline"
                  onClick={() =>
                    void piattaforma
                      .apriAllegato(voce, allegato)
                      .catch((e: unknown) => toast.error(messaggioErrore(e)))
                  }
                >
                  {allegato.replace(/^\d+-/, '')}
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Rimuovi allegato"
                  onClick={() => setAllegato(null)}
                  disabled={bloccato}
                >
                  <X />
                </Button>
              </div>
            )}
            {esistente ? (
              <DocumentiCollegati
                ambito="movimento"
                riferimentoId={esistente.id}
                classe="fattura"
                disabilitato={bloccato}
                compatto
              />
            ) : daArchiviare ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
                <Paperclip className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{daArchiviare.nome}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Togli il file"
                  onClick={() => setDaArchiviare(null)}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bloccato}
                onClick={async () => {
                  const f = await esegui(() =>
                    piattaforma.apriFile({
                      nome: 'Documenti',
                      estensioni: ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'webp', 'doc', 'docx', 'xlsx'],
                      maxByte: DIMENSIONE_MASSIMA_DOCUMENTO,
                    }),
                  );
                  if (!f) return;
                  try {
                    controllaDocumento(f.nome, f.bytes);
                    setDaArchiviare(f);
                  } catch (e) {
                    toast.error(messaggioErrore(e));
                  }
                }}
              >
                <Paperclip /> Allega scontrino o fattura
              </Button>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              I file vengono salvati nell'archivio documentale dell'ente e inclusi nei backup.
            </p>
          </div>
          {esistente && esistente.tipo !== 'giroconto' && (
            <div>
              <div className="mb-1.5 text-sm font-medium">Attribuito a</div>
              <AttribuzioniMovimento movimento={esistente} disabilitato={bloccato} />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 border-t bg-muted/40 px-6 py-4">
          {esistente && !bloccato && (
            <Button type="button" variant="ghost" className="text-uscita" onClick={elimina}>
              <Trash2 /> Elimina
            </Button>
          )}
          <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
            <Kbd>Invio</Kbd> per salvare
          </span>
          <Button type="button" variant="outline" onClick={onChiudi}>
            Annulla
          </Button>
          <Button
            type="submit"
            caricamento={salvataggio}
            disabled={bloccato}
            variant={tipo === 'entrata' ? 'entrata' : tipo === 'uscita' ? 'uscita' : 'default'}
          >
            Salva
          </Button>
        </div>
      </form>
    </SheetContent>
  );
}
