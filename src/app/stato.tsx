// SPDX-License-Identifier: EUPL-1.2
/** Stato globale: ente aperto, database, esercizio selezionato; hook per leggere dati con aggiornamento automatico. */
import * as React from 'react';
import { toast } from 'sonner';
import type { Db } from '@/data/db';
import type { Ente, Esercizio } from '@/domain/types';
import { iscriviModifiche, ErroreUtente } from '@/data/repo/comune';
import { EsercizioChiusoError } from '@/domain/esercizi';
import type { VoceEnte } from '@/platform';
import type { Istantanea } from '@/data/repo/comune';
import { ripristina } from '@/data/repo/movimenti';

export interface StatoApp {
  voce: VoceEnte;
  db: Db;
  ente: Ente;
  esercizi: Esercizio[];
  esercizio: Esercizio;
  setEsercizioId: (id: number) => void;
  chiudiEnte: () => Promise<void>;
  /** Ricarica il database dal file (dopo un ripristino). */
  riapri: () => Promise<void>;
}

export const ContestoApp = React.createContext<StatoApp | null>(null);

export function useApp(): StatoApp {
  const c = React.useContext(ContestoApp);
  if (!c) throw new Error('useApp fuori dal contesto');
  return c;
}

/**
 * Carica dati dal database e li ricarica automaticamente dopo ogni modifica.
 * `chiave` identifica la richiesta (cambia → ricarica).
 */
export function useDati<T>(
  fn: (db: Db) => Promise<T>,
  chiave: unknown[] = [],
): {
  dati: T | undefined;
  caricamento: boolean;
  errore: Error | null;
  ricarica: () => void;
} {
  const { db } = useApp();
  const [stato, setStato] = React.useState<{
    dati: T | undefined;
    caricamento: boolean;
    errore: Error | null;
  }>({
    dati: undefined,
    caricamento: true,
    errore: null,
  });
  const fnRef = React.useRef(fn);
  fnRef.current = fn;
  const [versione, setVersione] = React.useState(0);
  const chiaveStr = JSON.stringify(chiave);

  React.useEffect(() => iscriviModifiche(() => setVersione((v) => v + 1)), []);

  React.useEffect(() => {
    let attivo = true;
    setStato((s) => ({ ...s, caricamento: true }));
    fnRef
      .current(db)
      .then((dati) => attivo && setStato({ dati, caricamento: false, errore: null }))
      .catch((errore: Error) => {
        // richieste arrivate mentre il database veniva chiuso (cambio ente, ripristino): si ignorano
        if (errore?.name === 'DatabaseChiusoError') return;
        console.error(errore);
        if (attivo) setStato((s) => ({ ...s, caricamento: false, errore }));
      });
    return () => {
      attivo = false;
    };
  }, [db, versione, chiaveStr]);

  return { ...stato, ricarica: () => setVersione((v) => v + 1) };
}

/** Messaggio leggibile per un errore. */
export function messaggioErrore(e: unknown): string {
  if (e instanceof ErroreUtente || e instanceof EsercizioChiusoError) return e.message;
  const m = (e as Error)?.message ?? String(e);
  if (/UNIQUE constraint failed/i.test(m)) return 'Esiste già un elemento con questi dati.';
  if (/FOREIGN KEY/i.test(m))
    return 'Questo elemento è collegato ad altri dati e non può essere modificato così.';
  return `Si è verificato un errore: ${m}`;
}

/** Esegue un'operazione mostrando un messaggio di errore comprensibile. Restituisce undefined se fallisce. */
export async function esegui<T>(fn: () => Promise<T>, successo?: string): Promise<T | undefined> {
  try {
    const r = await fn();
    if (successo) toast.success(successo);
    return r;
  } catch (e) {
    toast.error(messaggioErrore(e));
    return undefined;
  }
}

/** Notifica con "Annulla" per 5 secondi (al posto dei popup "Sei sicuro?"). */
export function notificaConAnnulla(db: Db, messaggio: string, istantanee: Istantanea[]) {
  toast(messaggio, {
    duration: 5000,
    action: {
      label: 'Annulla',
      onClick: () => void esegui(() => ripristina(db, istantanee), 'Operazione annullata'),
    },
  });
}
