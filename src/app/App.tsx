// SPDX-License-Identifier: EUPL-1.2
/** Avvio: elenco enti → apertura (migrazioni, password, backup) → primo avvio o applicazione. */
import * as React from 'react';
import { HashRouter } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { piattaforma, type VoceEnte } from '@/platform';
import type { Db } from '@/data/db';
import { applicaMigrazioni, VERSIONE_SCHEMA, versioneCorrente } from '@/data/migrazioni';
import { elencoEsercizi, leggiEnte, leggiImpostazione } from '@/data/repo/ente';
import { caricaDemo } from '@/data/repo/setup';
import { iscriviModifiche } from '@/data/repo/comune';
import { oggiISO } from '@/domain/date';
import type { Ente, Esercizio } from '@/domain/types';
import { TooltipProvider } from '@/ui/overlay';
import { ContestoApp, messaggioErrore, type StatoApp } from './stato';
import { eseguiBackup, impostazioniBackup } from './backup';
import { controlloAllAvvio, esitoAggiornamentoPrecedente } from './aggiornamenti';
import { preferenza } from './preferenze';
import {
  allaPerditaPresa,
  aperturaCloud,
  cloud,
  cloudDisponibile,
  sincronizzazioneAttiva,
  smettiDiTracciare,
  type InfoInUso,
  type SceltaInUso,
} from './cloud';
import { DialogoInUso } from './componenti/DialogoInUso';
import { SelezioneEnte, BloccoPassword, Caricamento } from './Avvio';
import { PrimoAvvio } from './PrimoAvvio';
import { Layout } from './Layout';
import type { HashPassword } from '@/lib/password';

type Fase =
  | { tipo: 'caricamento'; messaggio?: string }
  | { tipo: 'selezione'; enti: VoceEnte[] }
  | { tipo: 'password'; voce: VoceEnte; db: Db; hash: HashPassword }
  | { tipo: 'primoAvvio'; voce: VoceEnte; db: Db }
  | { tipo: 'pronto'; voce: VoceEnte; db: Db; ente: Ente; esercizi: Esercizio[] };

/**
 * Prima di aggiornare lo schema di un archivio esistente ne salva una copia verificata, che la
 * rotazione dei backup automatici non elimina. Se la copia non riesce l'archivio non viene toccato.
 */
async function backupPrimaDiAggiornare(db: Db, voce: VoceEnte) {
  const versione = await versioneCorrente(db);
  if (versione === 0 || versione >= VERSIONE_SCHEMA) return;
  const ente = await leggiEnte(db);
  if (!ente) return;
  try {
    await eseguiBackup(db, voce, ente.denominazione, 'prima-aggiornamento');
  } catch (e) {
    await db.close();
    throw new Error(
      `prima di aggiornare l'archivio alla nuova versione serve una copia di sicurezza, che non è riuscita (${messaggioErrore(e)}). Controlla la cartella dei backup e riprova.`,
    );
  }
}

export function App() {
  return (
    <TooltipProvider>
      <Avvio />
      <Toaster
        position="bottom-right"
        richColors
        closeButton
        toastOptions={{ className: 'text-[0.9375rem]' }}
      />
    </TooltipProvider>
  );
}

function esercizioPredefinito(voce: VoceEnte, esercizi: Esercizio[]): number {
  const salvato = Number(preferenza.leggi(`esercizio:${voce.id}`, '0'));
  if (esercizi.some((e) => e.id === salvato)) return salvato;
  const oggi = oggiISO();
  return (esercizi.find((e) => oggi >= e.dataInizio && oggi <= e.dataFine) ?? esercizi[esercizi.length - 1])
    .id;
}

const vaiAdAggiornamenti = () => {
  window.location.hash = '#/impostazioni?scheda=aggiornamenti';
};

/** Esito dell'aggiornamento della sessione precedente e controllo giornaliero di nuove versioni. */
async function notificaAggiornamenti() {
  const precedente = await esitoAggiornamentoPrecedente();
  if (precedente?.riuscito)
    toast.success(`Aggiornamento alla versione ${precedente.a} completato`, {
      description: 'Prima di installarlo è stato creato un punto di ripristino di tutti gli enti.',
      action: { label: 'Punti di ripristino', onClick: vaiAdAggiornamenti },
      duration: 12000,
    });
  else if (precedente)
    toast.warning(`L'aggiornamento alla versione ${precedente.a} non risulta installato`, {
      description: 'I dati non sono stati modificati. Puoi riprovare da Impostazioni › Aggiornamenti.',
      action: { label: 'Apri', onClick: vaiAdAggiornamenti },
      duration: 15000,
    });
  const controllo = await controlloAllAvvio();
  if (controllo?.stato === 'disponibile')
    toast.info(`È disponibile la versione ${controllo.versione}`, {
      description: "L'installazione crea prima un punto di ripristino verificato di tutti gli enti.",
      action: { label: 'Vedi', onClick: vaiAdAggiornamenti },
      duration: 15000,
    });
}

function Avvio() {
  const [fase, setFase] = React.useState<Fase>({ tipo: 'caricamento' });
  const [esercizioId, setEsercizioId] = React.useState<number | null>(null);
  const backupFatto = React.useRef(new Set<string>());
  const aggiornamentiControllati = React.useRef(false);
  const [inUso, setInUso] = React.useState<{ info: InfoInUso; rispondi: (s: SceltaInUso) => void } | null>(
    null,
  );
  const chiediInUso = React.useCallback(
    (info: InfoInUso) =>
      new Promise<SceltaInUso>((rispondi) =>
        setInUso({
          info,
          rispondi: (scelta) => {
            setInUso(null);
            rispondi(scelta);
          },
        }),
      ),
    [],
  );

  React.useEffect(
    () =>
      allaPerditaPresa(() =>
        toast.warning('Un altro dispositivo ha preso in carico l’ente', {
          description:
            'Le modifiche fatte qui da ora restano solo su questo PC. Chiudi e riapri l’ente per lavorare sulla versione del cloud.',
          duration: Infinity,
        }),
      ),
    [],
  );

  const mostraSelezione = React.useCallback(async () => {
    const enti = await piattaforma.elencoEnti();
    setFase({ tipo: 'selezione', enti });
    return enti;
  }, []);

  /** Ultimi passi dell'apertura: backup automatico e caricamento dei dati. */
  const completa = React.useCallback(
    async (voce: VoceEnte, db: Db) => {
      // cloud: presa in carico e allineamento con l'ultima versione (una volta per apertura)
      let sincronizzazione = sincronizzazioneAttiva();
      if (sincronizzazione?.voce.id === voce.id) sincronizzazione.impostaDb(db);
      else {
        setFase({ tipo: 'caricamento', messaggio: `Controllo del cloud per ${voce.denominazione}…` });
        const r = await aperturaCloud(voce, db, chiediInUso);
        db = r.db;
        if (r.sostituito) await applicaMigrazioni(db);
        if (r.avviso) toast.warning(r.avviso, { duration: 15000 });
        sincronizzazione = r.sincronizzazione;
      }
      const ente = await leggiEnte(db);
      if (!ente) {
        await sincronizzazione?.chiudi();
        setFase({ tipo: 'primoAvvio', voce, db });
        return;
      }
      const esercizi = await elencoEsercizi(db);
      await piattaforma.aggiornaVoceEnte(voce.id, {
        ultimoAccesso: new Date().toISOString(),
        denominazione: ente.denominazione,
      });
      preferenza.scrivi('ultimoEnte', voce.id);
      setEsercizioId(esercizioPredefinito(voce, esercizi));
      setFase({ tipo: 'pronto', voce, db, ente, esercizi });
      if (sincronizzazione && sincronizzazioneAttiva() !== sincronizzazione) sincronizzazione.avvia();
      if (!aggiornamentiControllati.current) {
        aggiornamentiControllati.current = true;
        void notificaAggiornamenti();
      }
      if (!backupFatto.current.has(voce.id) && (await impostazioniBackup(db)).automatico) {
        backupFatto.current.add(voce.id);
        eseguiBackup(db, voce, ente.denominazione, 'apertura').catch((e) =>
          toast.warning(`Backup automatico non riuscito: ${messaggioErrore(e)}`, { duration: 10000 }),
        );
      }
    },
    [chiediInUso],
  );

  const apri = React.useCallback(
    async (voce: VoceEnte) => {
      setFase({ tipo: 'caricamento', messaggio: `Apertura di ${voce.denominazione}…` });
      try {
        const db = await piattaforma.apriDb(voce);
        await backupPrimaDiAggiornare(db, voce);
        await applicaMigrazioni(db);
        const hash = await leggiImpostazione<HashPassword | null>(db, 'password', null);
        if (hash) {
          setFase({ tipo: 'password', voce, db, hash });
          return;
        }
        await completa(voce, db);
      } catch (e) {
        toast.error(`Impossibile aprire l'ente: ${messaggioErrore(e)}`);
        await mostraSelezione();
      }
    },
    [completa, mostraSelezione],
  );

  // avvio: se c'è un solo ente lo apriamo subito (per registrare una spesa in pochi secondi)
  React.useEffect(() => {
    void (async () => {
      const enti = await mostraSelezione();
      const ultimo = preferenza.leggi('ultimoEnte', '');
      const daAprire =
        enti.length === 1 ? enti[0] : enti.find((e) => e.id === ultimo && !e.protetto && enti.length <= 1);
      if (daAprire) await apri(daAprire);
    })();
  }, [apri, mostraSelezione]);

  const nuovoEnte = async () => {
    const voce = await piattaforma.nuovoEnte('Nuovo ente');
    await apri(voce);
  };

  const nuovoDemo = async () => {
    setFase({ tipo: 'caricamento', messaggio: 'Preparo i dati di esempio…' });
    try {
      const voce = await piattaforma.nuovoEnte('Associazione Demo APS');
      const db = await piattaforma.apriDb(voce);
      await caricaDemo(db, oggiISO());
      await completa(voce, db);
    } catch (e) {
      toast.error(messaggioErrore(e));
      await mostraSelezione();
    }
  };

  // backup automatico alla chiusura della finestra
  const faseRef = React.useRef(fase);
  faseRef.current = fase;
  React.useEffect(() => {
    piattaforma.allaChiusura(async () => {
      const f = faseRef.current;
      if (f.tipo !== 'pronto') return;
      if ((await impostazioniBackup(f.db)).automatico)
        await eseguiBackup(f.db, f.voce, f.ente.denominazione, 'chiusura').catch(() => undefined);
      await sincronizzazioneAttiva()?.chiudi();
    });
  }, []);

  const dialogoInUso = inUso && <DialogoInUso info={inUso.info} onScelta={inUso.rispondi} />;
  if (fase.tipo === 'caricamento')
    return (
      <>
        <Caricamento messaggio={fase.messaggio} />
        {dialogoInUso}
      </>
    );
  if (fase.tipo === 'selezione')
    return (
      <SelezioneEnte
        enti={fase.enti}
        onApri={apri}
        onNuovo={nuovoEnte}
        onDemo={nuovoDemo}
        onRimuovi={async (v) => {
          if (cloudDisponibile()) await cloud.scollega(v.id).catch(() => undefined);
          await piattaforma.rimuoviEnte(v.id);
          await mostraSelezione();
        }}
      />
    );
  if (fase.tipo === 'password')
    return (
      <BloccoPassword
        voce={fase.voce}
        hash={fase.hash}
        onSblocca={() => completa(fase.voce, fase.db)}
        onIndietro={async () => {
          await fase.db.close();
          await mostraSelezione();
        }}
      />
    );
  if (fase.tipo === 'primoAvvio')
    return (
      <PrimoAvvio
        db={fase.db}
        onCompletato={async (demo) => {
          await completa(fase.voce, fase.db);
          if (demo) await nuovoDemo();
        }}
        onAnnulla={async () => {
          await fase.db.close();
          await piattaforma.rimuoviEnte(fase.voce.id);
          await mostraSelezione();
        }}
      />
    );

  const esercizio =
    fase.esercizi.find((e) => e.id === esercizioId) ?? fase.esercizi[fase.esercizi.length - 1];
  return (
    <AppPronta
      fase={fase}
      esercizio={esercizio}
      setEsercizioId={(id) => {
        preferenza.scrivi(`esercizio:${fase.voce.id}`, String(id));
        setEsercizioId(id);
      }}
      onChiudi={async () => {
        if ((await impostazioniBackup(fase.db)).automatico) {
          await eseguiBackup(fase.db, fase.voce, fase.ente.denominazione, 'chiusura').catch(() => undefined);
        }
        backupFatto.current.delete(fase.voce.id);
        await sincronizzazioneAttiva()?.chiudi();
        smettiDiTracciare();
        await fase.db.close();
        preferenza.scrivi('ultimoEnte', '');
        await mostraSelezione();
      }}
      onRiapri={async () => {
        const db = await piattaforma.apriDb(fase.voce);
        await backupPrimaDiAggiornare(db, fase.voce);
        await applicaMigrazioni(db);
        await completa(fase.voce, db);
      }}
      onAggiorna={async () => {
        const [ente, esercizi] = await Promise.all([leggiEnte(fase.db), elencoEsercizi(fase.db)]);
        if (ente) setFase({ ...fase, ente, esercizi });
      }}
    />
  );
}

function AppPronta({
  fase,
  esercizio,
  setEsercizioId,
  onChiudi,
  onRiapri,
  onAggiorna,
}: {
  fase: Extract<Fase, { tipo: 'pronto' }>;
  esercizio: Esercizio;
  setEsercizioId: (id: number) => void;
  onChiudi: () => Promise<void>;
  onRiapri: () => Promise<void>;
  onAggiorna: () => Promise<void>;
}) {
  // ente ed esercizi si aggiornano quando cambiano nel database
  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const off = iscriviModifiche((tabelle) => {
      if (tabelle.some((x) => ['ente', 'esercizi', '*'].includes(x))) {
        clearTimeout(t);
        t = setTimeout(() => void onAggiorna(), 50);
      }
    });
    return () => {
      off();
      clearTimeout(t);
    };
  }, [onAggiorna]);

  const valore: StatoApp = {
    voce: fase.voce,
    db: fase.db,
    ente: fase.ente,
    esercizi: fase.esercizi,
    esercizio,
    setEsercizioId,
    chiudiEnte: onChiudi,
    riapri: onRiapri,
  };
  return (
    <ContestoApp.Provider value={valore}>
      <HashRouter>
        <Layout />
      </HashRouter>
    </ContestoApp.Provider>
  );
}
