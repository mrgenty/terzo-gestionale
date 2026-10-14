// SPDX-License-Identifier: EUPL-1.2
import {
  ArrowLeftRight,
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
}

export const NAVIGAZIONE: { sezione: string | null; voci: VoceNav[] }[] = [
  {
    sezione: null,
    voci: [
      { to: '/', etichetta: 'Home', icona: LayoutDashboard },
      { to: '/prima-nota', etichetta: 'Prima nota', icona: ArrowLeftRight },
      { to: '/rendiconti', etichetta: 'Rendiconti', icona: FileChartColumn },
    ],
  },
  {
    sezione: 'Persone',
    voci: [
      { to: '/soci', etichetta: 'Libro soci', icona: BookUser },
      { to: '/quote', etichetta: 'Quote', icona: IdCard },
      { to: '/volontari', etichetta: 'Volontari', icona: HandHeart },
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
