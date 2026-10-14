// SPDX-License-Identifier: EUPL-1.2
import type { ModuliEnte } from '@/data/repo/gestione';
import {
  ArrowLeftRight,
  CalendarDays,
  ClipboardCheck,
  FolderArchive,
  Gauge,
  Percent,
  PiggyBank,
  CalendarRange,
  BookUser,
  CalendarClock,
  DatabaseBackup,
  FileChartColumn,
  FileSpreadsheet,
  HandHeart,
  HeartHandshake,
  IdCard,
  LayoutDashboard,
  ListTree,
  ScrollText,
  Settings2,
  ShieldUser,
  type LucideIcon,
} from 'lucide-react';

export interface VoceNav {
  to: string;
  etichetta: string;
  icona: LucideIcon;
  /** Voce visibile solo se il modulo è attivo per l'ente. */
  modulo?: keyof ModuliEnte;
}

export const NAVIGAZIONE: { sezione: string | null; voci: VoceNav[] }[] = [
  {
    sezione: null,
    voci: [
      { to: '/', etichetta: 'Home', icona: LayoutDashboard },
      { to: '/prima-nota', etichetta: 'Prima nota', icona: ArrowLeftRight },
      { to: '/rendiconti', etichetta: 'Rendiconti', icona: FileChartColumn },
      { to: '/chiusura', etichetta: 'Chiusura esercizio', icona: ClipboardCheck },
    ],
  },
  {
    sezione: 'Gestione',
    voci: [
      { to: '/eventi', etichetta: 'Eventi', icona: CalendarDays },
      { to: '/raccolte', etichetta: 'Raccolte fondi', icona: PiggyBank },
      { to: '/cinque-per-mille', etichetta: '5 per mille', icona: Percent, modulo: 'cinquePerMille' },
      { to: '/budget', etichetta: 'Budget', icona: Gauge },
      { to: '/documenti', etichetta: 'Documenti', icona: FolderArchive },
    ],
  },
  {
    sezione: 'Persone',
    voci: [
      { to: '/soci', etichetta: 'Libro soci', icona: BookUser },
      { to: '/quote', etichetta: 'Quote', icona: IdCard },
      { to: '/volontari', etichetta: 'Volontari', icona: HandHeart },
      { to: '/turni', etichetta: 'Turni volontari', icona: CalendarRange },
      { to: '/donazioni', etichetta: 'Donazioni', icona: HeartHandshake },
    ],
  },
  {
    sezione: 'Organi e scadenze',
    voci: [
      { to: '/verbali', etichetta: 'Verbali', icona: ScrollText },
      { to: '/scadenze', etichetta: 'Scadenze', icona: CalendarClock },
    ],
  },
  {
    sezione: 'Strumenti',
    voci: [
      { to: '/piano-dei-conti', etichetta: 'Piano dei conti', icona: ListTree },
      { to: '/importa', etichetta: 'Importa da Excel', icona: FileSpreadsheet },
      { to: '/backup', etichetta: 'Backup', icona: DatabaseBackup },
      { to: '/privacy', etichetta: 'Privacy', icona: ShieldUser },
      { to: '/impostazioni', etichetta: 'Impostazioni', icona: Settings2 },
    ],
  },
];

/** Navigazione senza le voci dei moduli non attivi. */
export function navigazioneVisibile(moduli: ModuliEnte) {
  return NAVIGAZIONE.map((g) => ({ ...g, voci: g.voci.filter((v) => !v.modulo || moduli[v.modulo]) }));
}
