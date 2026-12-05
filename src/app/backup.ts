// SPDX-License-Identifier: EUPL-1.2
/** Servizio di backup: scrittura, verifica di integrità, rotazione, ripristino. */
import { backupDaEliminare, nomeFileBackup, type MotivoBackup } from '@/domain/backup';
import type { Db } from '@/data/db';
import { MODIFICA_SOLO_LOCALE } from '@/data/repo/comune';
import { leggiImpostazione, scriviImpostazione } from '@/data/repo/ente';
import { verificaBackup } from '@/data/verificaBackup';
import { piattaforma, type VoceEnte } from '@/platform';

export interface ImpostazioniBackup {
  cartella: string | null;
  automatico: boolean;
  ultimo: { quando: string; percorso: string; motivo: MotivoBackup } | null;
}

export async function impostazioniBackup(db: Db): Promise<ImpostazioniBackup> {
  return leggiImpostazione<ImpostazioniBackup>(db, 'backup', {
    cartella: null,
    automatico: true,
    ultimo: null,
  });
}

export async function cartellaBackup(db: Db): Promise<string> {
  return (await impostazioniBackup(db)).cartella ?? (await piattaforma.cartellaBackupPredefinita());
}

/** Crea un backup, ne verifica l'integrità e applica la rotazione degli automatici. */
export async function eseguiBackup(db: Db, voce: VoceEnte, denominazione: string, motivo: MotivoBackup) {
  const imp = await impostazioniBackup(db);
  const cartella = imp.cartella ?? (await piattaforma.cartellaBackupPredefinita());
  const nome = nomeFileBackup(denominazione, voce.id, new Date(), motivo);
  const percorso = await piattaforma.scriviBackup(db, cartella, nome);
  // copia dell'archivio attuale: basta che sia leggibile e integra (i controlli sui contenuti
  // valgono per il ripristino, e non devono impedire di salvare una copia di sicurezza)
  const esito = await verificaBackup(
    await piattaforma.leggiFileBackup(percorso),
    piattaforma.wasmUrl,
    'copia',
  );
  if (!esito.valido) throw new Error(`Il backup appena creato non è valido: ${esito.errori.join(' ')}`);
  const esistenti = await piattaforma.elencoBackup(cartella);
  for (const n of backupDaEliminare(
    esistenti.map((e) => e.nome),
    voce.id,
  )) {
    const f = esistenti.find((e) => e.nome === n);
    if (f) await piattaforma.eliminaFileBackup(f.percorso).catch(() => undefined);
  }
  await scriviImpostazione(
    db,
    'backup',
    { ...imp, ultimo: { quando: new Date().toISOString(), percorso, motivo } },
    MODIFICA_SOLO_LOCALE,
  );
  return percorso;
}

/** Ripristina un backup dopo averne verificato l'integrità. Prima salva una copia dello stato attuale. */
export async function ripristinaBackup(
  db: Db,
  voce: VoceEnte,
  denominazione: string,
  bytes: Uint8Array,
  riapri: () => Promise<void>,
) {
  const esito = await verificaBackup(bytes, piattaforma.wasmUrl);
  if (!esito.valido) throw new Error(esito.errori.join(' '));
  await eseguiBackup(db, voce, denominazione, 'prima-ripristino');
  await db.close();
  await piattaforma.sostituisciDb(voce, bytes);
  await riapri();
  return esito;
}
