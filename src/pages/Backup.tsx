// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CloudOff,
  DatabaseBackup,
  FolderOpen,
  HardDriveDownload,
  History,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  analizzaNomeBackup,
  DIMENSIONE_MASSIMA_BACKUP,
  MAX_BACKUP_AUTOMATICI,
  type EsitoVerifica,
} from '@/domain/backup';
import { leggiImpostazione, scriviImpostazione } from '@/data/repo/ente';
import { verificaBackup } from '@/data/verificaBackup';
import { piattaforma, type InfoBackup } from '@/platform';
import { erroreFileTroppoGrande } from '@/platform/tipi';
import { Button } from '@/ui/button';
import { Avviso, Badge, Card, CardHeader, PageHeader } from '@/ui/misc';
import { Input, Interruttore, Label } from '@/ui/form';
import { Conferma, Dialog, DialogContent, DialogFooter } from '@/ui/overlay';
import { esegui, messaggioErrore, useApp, useDati } from '@/app/stato';
import { cartellaBackup, eseguiBackup, impostazioniBackup, ripristinaBackup } from '@/app/backup';
import { creaHash, type HashPassword } from '@/lib/password';
import { cifra, decifra, eCifrato, ESTENSIONE_CIFRATA } from '@/lib/cifratura';
import { nomeFileBackup } from '@/domain/backup';

const MOTIVI: Record<string, string> = {
  apertura: 'Apertura',
  chiusura: 'Chiusura',
  manuale: 'Manuale',
  'prima-ripristino': 'Prima di un ripristino',
  'prima-aggiornamento': "Prima dell'aggiornamento del programma",
};

export function Backup() {
  const { db, voce, ente, riapri } = useApp();
  const { dati } = useDati(async (d) => {
    const imp = await impostazioniBackup(d);
    const cartella = await cartellaBackup(d);
    const elenco = await piattaforma.elencoBackup(cartella).catch(() => [] as InfoBackup[]);
    return {
      imp,
      cartella,
      elenco: elenco.sort((a, b) => b.nome.localeCompare(a.nome)),
      password: await leggiImpostazione<HashPassword | null>(d, 'password', null),
    };
  });
  const [inCorso, setInCorso] = React.useState(false);
  const [daRipristinare, setDaRipristinare] = React.useState<{
    nome: string;
    bytes: Uint8Array;
    esito: EsitoVerifica;
  } | null>(null);

  const backupOra = async () => {
    setInCorso(true);
    const p = await esegui(() => eseguiBackup(db, voce, ente.denominazione, 'manuale'));
    setInCorso(false);
    if (p) toast.success('Backup creato e verificato', { description: p });
  };

  const [cifrato, setCifrato] = React.useState<{ nome: string; bytes: Uint8Array } | null>(null);
  const prepara = async (nome: string, bytes: Uint8Array) => {
    if (eCifrato(bytes)) {
      setCifrato({ nome, bytes });
      return;
    }
    const esito = await verificaBackup(bytes, piattaforma.wasmUrl);
    if (!esito.valido) {
      toast.error('Il file non può essere ripristinato', { description: esito.errori.join(' ') });
      return;
    }
    setDaRipristinare({ nome, bytes, esito });
  };

  const imp = dati?.imp;
  return (
    <div className="max-w-4xl">
      <PageHeader
        titolo="Backup"
        descrizione="Copie di sicurezza dei dati, verificate a ogni salvataggio"
        azioni={
          <Button onClick={() => void backupOra()} caricamento={inCorso}>
            <DatabaseBackup /> Fai un backup adesso
          </Button>
        }
      />
      <Avviso
        tono="avviso"
        icona={CloudOff}
        className="mb-6"
        titolo="Non aprire lo stesso archivio da più computer"
      >
        Il file dei dati non va messo in cartelle sincronizzate (Dropbox, OneDrive, Google Drive…) per aprirlo
        contemporaneamente da più PC: si rischia di perdere dati. Puoi invece salvare lì i backup.
      </Avviso>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader
            titolo="Backup automatico"
            descrizione={`All'apertura e alla chiusura del programma. Si tengono gli ultimi ${MAX_BACKUP_AUTOMATICI}.`}
          />
          <div className="space-y-4 px-5 pb-5">
            <Interruttore
              etichetta="Backup automatico attivo"
              checked={imp?.automatico ?? true}
              onChange={(v) =>
                imp &&
                void esegui(() =>
                  scriviImpostazione(db, 'backup', { ...imp, automatico: v }).then(() => true),
                )
              }
            />
            <div>
              <Label>Cartella dei backup</Label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  readOnly
                  value={dati?.cartella ?? ''}
                  className="text-sm"
                  aria-label="Cartella dei backup"
                />
                {piattaforma.tipo === 'desktop' && (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const c = await piattaforma.scegliCartella();
                      if (c && imp)
                        await esegui(
                          () => scriviImpostazione(db, 'backup', { ...imp, cartella: c }).then(() => true),
                          'Cartella aggiornata',
                        );
                    }}
                  >
                    Cambia
                  </Button>
                )}
              </div>
              {piattaforma.tipo === 'desktop' && dati?.cartella && (
                <Button
                  variant="link"
                  size="sm"
                  className="mt-1"
                  onClick={() => void piattaforma.apriCartella(dati.cartella)}
                >
                  <FolderOpen /> Apri cartella
                </Button>
              )}
            </div>
            {imp?.ultimo && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="size-4 text-entrata" /> Ultimo backup:{' '}
                {new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' }).format(
                  new Date(imp.ultimo.quando),
                )}{' '}
                ({MOTIVI[imp.ultimo.motivo]})
              </p>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader
            titolo="Ripristino"
            descrizione="Riporta i dati com'erano al momento del backup. Prima viene salvata una copia dello stato attuale."
          />
          <div className="space-y-3 px-5 pb-5">
            <Button
              variant="outline"
              onClick={async () => {
                const f = await esegui(() =>
                  piattaforma.apriFile({
                    nome: 'Backup Terzo Gestionale',
                    estensioni: ['sqlite', 'db', 'enc'],
                    maxByte: DIMENSIONE_MASSIMA_BACKUP,
                  }),
                );
                if (f) await prepara(f.nome, f.bytes);
              }}
            >
              <HardDriveDownload /> Ripristina da un file…
            </Button>
            <p className="text-sm text-muted-foreground">Oppure scegli un backup dall'elenco qui sotto.</p>
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          titolo={
            <span className="flex items-center gap-2">
              <History className="size-4" /> Backup disponibili
            </span>
          }
          descrizione={`${dati?.elenco.length ?? 0} file nella cartella`}
        />
        <ul className="divide-y px-2 pb-2">
          {dati?.elenco.length === 0 && (
            <li className="px-3 py-6 text-center text-muted-foreground">Nessun backup ancora.</li>
          )}
          {dati?.elenco.slice(0, 60).map((b) => {
            const info = analizzaNomeBackup(b.nome);
            return (
              <li key={b.percorso} className="flex items-center gap-3 px-3 py-2.5">
                <DatabaseBackup className="size-4 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem]">
                    {info
                      ? `${info.timestamp.slice(8, 10)}/${info.timestamp.slice(5, 7)}/${info.timestamp.slice(0, 4)} alle ${info.timestamp.slice(11, 16).replace('-', ':')}`
                      : b.nome}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{b.nome}</span>
                </span>
                {info && (
                  <Badge tono={info.motivo === 'manuale' ? 'primario' : 'neutro'}>
                    {MOTIVI[info.motivo]}
                  </Badge>
                )}
                {b.dimensione != null && (
                  <span className="w-16 text-right text-sm text-muted-foreground tabular">
                    {Math.round(b.dimensione / 1024)} KB
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    try {
                      if (b.dimensione != null && b.dimensione > DIMENSIONE_MASSIMA_BACKUP)
                        throw erroreFileTroppoGrande(b.nome, b.dimensione, DIMENSIONE_MASSIMA_BACKUP);
                      await prepara(b.nome, await piattaforma.leggiFileBackup(b.percorso));
                    } catch (e) {
                      toast.error(messaggioErrore(e));
                    }
                  }}
                >
                  <RotateCcw /> Ripristina
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>

      <CopiaCifrata />

      <PasswordEnte protetto={!!dati?.password} />

      <ChiediPassword
        aperto={!!cifrato}
        titolo="Backup cifrato"
        descrizione={`Inserisci la password usata per cifrare «${cifrato?.nome ?? ''}».`}
        testoConferma="Decifra"
        onAnnulla={() => setCifrato(null)}
        onConferma={async (pwd) => {
          const c = cifrato!;
          const bytes = await decifra(c.bytes, pwd);
          setCifrato(null);
          await prepara(c.nome.replace(/[.]enc$/, ''), bytes);
        }}
      />

      <Conferma
        aperto={!!daRipristinare}
        onAperto={(v) => !v && setDaRipristinare(null)}
        titolo="Ripristinare questo backup?"
        descrizione={`Il file "${daRipristinare?.nome}" è integro (ente: ${daRipristinare?.esito.denominazione}). I dati attuali verranno sostituiti; prima ne salvo comunque una copia.`}
        testoConferma="Ripristina"
        pericolosa
        onConferma={async () => {
          const r = daRipristinare!;
          const ok = await esegui(() => ripristinaBackup(db, voce, ente.denominazione, r.bytes, riapri));
          if (ok) toast.success('Backup ripristinato');
        }}
      >
        {daRipristinare && daRipristinare.esito.denominazione !== ente.denominazione && (
          <Avviso tono="uscita" icona={AlertTriangle}>
            Attenzione: il backup appartiene a «{daRipristinare.esito.denominazione}», non a «
            {ente.denominazione}».
          </Avviso>
        )}
      </Conferma>
    </div>
  );
}

function PasswordEnte({ protetto }: { protetto: boolean }) {
  const { db, voce } = useApp();
  const [p1, setP1] = React.useState('');
  const [p2, setP2] = React.useState('');
  return (
    <Card className="mt-6">
      <CardHeader
        titolo={
          <span className="flex items-center gap-2">
            <Lock className="size-4" /> Password all'apertura
          </span>
        }
        descrizione="Facoltativa: chiede una password ogni volta che si apre questo ente."
      />
      <div className="space-y-3 px-5 pb-5">
        <Avviso tono="info">
          La password impedisce l'accesso dal programma ma <strong>non cifra il file</strong>: chi ha il file
          può leggerlo con altri strumenti. Per una protezione completa attiva la cifratura del disco
          (BitLocker su Windows, FileVault su Mac). Se dimentichi la password puoi ripristinare un backup
          precedente alla sua impostazione.
        </Avviso>
        <div className="grid max-w-lg gap-3 sm:grid-cols-2">
          <Input
            type="password"
            placeholder="Nuova password"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            aria-label="Nuova password"
            autoComplete="new-password"
          />
          <Input
            type="password"
            placeholder="Ripeti password"
            value={p2}
            onChange={(e) => setP2(e.target.value)}
            aria-label="Ripeti password"
            autoComplete="new-password"
          />
        </div>
        <div className="flex gap-2">
          <Button
            disabled={p1.length < 6 || p1 !== p2}
            onClick={async () => {
              const ok = await esegui(async () => {
                await scriviImpostazione(db, 'password', await creaHash(p1));
                await piattaforma.aggiornaVoceEnte(voce.id, { protetto: true });
                return true;
              }, 'Password impostata');
              if (ok) {
                setP1('');
                setP2('');
              }
            }}
          >
            {protetto ? 'Cambia password' : 'Imposta password'}
          </Button>
          {protetto && (
            <Button
              variant="outline"
              onClick={() =>
                void esegui(async () => {
                  await scriviImpostazione(db, 'password', null);
                  await piattaforma.aggiornaVoceEnte(voce.id, { protetto: false });
                  return true;
                }, 'Password rimossa')
              }
            >
              Rimuovi password
            </Button>
          )}
        </div>
        {p1 && p1.length < 6 && <p className="text-sm text-muted-foreground">Almeno 6 caratteri.</p>}
        {p2 && p1 !== p2 && <p className="text-sm text-uscita">Le due password non coincidono.</p>}
      </div>
    </Card>
  );
}

/** Dialogo per chiedere una password (con conferma facoltativa). */
function ChiediPassword({
  aperto,
  titolo,
  descrizione,
  testoConferma,
  conferma,
  onAnnulla,
  onConferma,
}: {
  aperto: boolean;
  titolo: string;
  descrizione: string;
  testoConferma: string;
  conferma?: boolean;
  onAnnulla: () => void;
  onConferma: (pwd: string) => Promise<void>;
}) {
  const [p1, setP1] = React.useState('');
  const [p2, setP2] = React.useState('');
  const [errore, setErrore] = React.useState<string | null>(null);
  const [inCorso, setInCorso] = React.useState(false);
  React.useEffect(() => {
    if (aperto) {
      setP1('');
      setP2('');
      setErrore(null);
    }
  }, [aperto]);
  const valida = conferma ? p1.length >= 8 && p1 === p2 : p1.length > 0;
  return (
    <Dialog open={aperto} onOpenChange={(v) => !v && onAnnulla()}>
      <DialogContent titolo={titolo} descrizione={descrizione}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valida) return;
            setInCorso(true);
            setErrore(null);
            try {
              await onConferma(p1);
            } catch (err) {
              setErrore((err as Error).message);
            } finally {
              setInCorso(false);
            }
          }}
        >
          <Input
            type="password"
            autoFocus
            placeholder="Password"
            value={p1}
            onChange={(e) => setP1(e.target.value)}
            aria-label="Password"
            autoComplete="new-password"
          />
          {conferma && (
            <Input
              type="password"
              placeholder="Ripeti la password"
              value={p2}
              onChange={(e) => setP2(e.target.value)}
              aria-label="Ripeti la password"
              autoComplete="new-password"
            />
          )}
          {conferma && p1 && p1.length < 8 && (
            <p className="text-sm text-muted-foreground">Almeno 8 caratteri.</p>
          )}
          {conferma && p2 && p1 !== p2 && (
            <p className="text-sm text-uscita">Le due password non coincidono.</p>
          )}
          {errore && <p className="text-sm text-uscita">{errore}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onAnnulla}>
              Annulla
            </Button>
            <Button type="submit" disabled={!valida} caricamento={inCorso}>
              {testoConferma}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Copia cifrata da portare fuori dal computer (chiavetta, cloud, email al tesoriere). */
function CopiaCifrata() {
  const { db, voce, ente } = useApp();
  const [aperto, setAperto] = React.useState(false);
  return (
    <Card className="mt-6">
      <CardHeader
        titolo={
          <span className="flex items-center gap-2">
            <KeyRound className="size-4" /> Copia cifrata
          </span>
        }
        descrizione="Per portare i dati fuori da questo computer (chiavetta, cloud, consegna al nuovo tesoriere): il file è protetto da una password e illeggibile senza."
        azioni={
          <Button variant="outline" onClick={() => setAperto(true)}>
            <Lock /> Esporta copia cifrata…
          </Button>
        }
      />
      <p className="px-5 pb-5 text-sm text-muted-foreground">
        Conserva la password in un luogo sicuro: senza password la copia non può essere ripristinata da
        nessuno, nemmeno da noi. I backup automatici restano in chiaro nella cartella scelta, sul tuo
        computer.
      </p>
      <ChiediPassword
        aperto={aperto}
        conferma
        titolo="Esporta copia cifrata"
        descrizione="Scegli una password di almeno 8 caratteri."
        testoConferma="Cifra e salva"
        onAnnulla={() => setAperto(false)}
        onConferma={async (pwd) => {
          const chiaro = await piattaforma.esportaBytes(db);
          const file = await cifra(chiaro, pwd);
          const nome = nomeFileBackup(ente.denominazione, voce.id, new Date(), 'manuale').replace(
            '.tgbak.sqlite',
            ESTENSIONE_CIFRATA,
          );
          const p = await piattaforma.salvaFile(nome, file, { nome: 'Backup cifrato', estensioni: ['enc'] });
          setAperto(false);
          if (p)
            toast.success('Copia cifrata salvata', {
              description: piattaforma.tipo === 'desktop' ? p : undefined,
            });
        }}
      />
    </Card>
  );
}
