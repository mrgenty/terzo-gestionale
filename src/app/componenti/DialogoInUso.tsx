// SPDX-License-Identifier: EUPL-1.2
/** All'apertura: l'ente è in uso su un altro dispositivo. Prendere in carico o lavorare solo in locale. */
import { MonitorSmartphone } from 'lucide-react';
import type { InfoInUso, SceltaInUso } from '@/app/cloud';
import { Button } from '@/ui/button';
import { Avviso } from '@/ui/misc';
import { Dialog, DialogContent, DialogFooter } from '@/ui/overlay';

const ora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) : 'poco fa';

export function DialogoInUso({ info, onScelta }: { info: InfoInUso; onScelta: (s: SceltaInUso) => void }) {
  return (
    <Dialog open onOpenChange={(aperto) => !aperto && onScelta('locale')}>
      <DialogContent
        titolo="Ente in uso su un altro dispositivo"
        descrizione={`«${info.dispositivo}» lo sta usando dalle ${ora(info.dal)}.`}
      >
        <div className="space-y-3 text-[0.9375rem]">
          <p>Con il cloud si lavora su un dispositivo alla volta, così le modifiche non si sovrappongono.</p>
          <Avviso tono="info" icona={MonitorSmartphone} titolo="Prendi in carico qui">
            L’altro dispositivo non potrà più caricare: quello che modifica da ora resterà solo lì, come copia
            separata. Fallo se l’altro PC è spento o se chi lo usa ha finito.
          </Avviso>
          <p className="text-sm text-muted-foreground">
            Se la presa non viene rinnovata, si libera da sola alle {ora(info.scade)}.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onScelta('locale')}>
            Apri solo su questo PC
          </Button>
          <Button onClick={() => onScelta('forza')}>Prendi in carico qui</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
