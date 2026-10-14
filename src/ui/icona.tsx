// SPDX-License-Identifier: EUPL-1.2
/** Icone delle categorie: nome (stringa salvata nel database) → componente lucide. */
import {
  Banknote,
  Bike,
  BookOpen,
  Briefcase,
  Building,
  Building2,
  Calculator,
  Camera,
  Car,
  CircleDot,
  CircleMinus,
  CirclePlus,
  FilePen,
  Gift,
  Globe,
  GraduationCap,
  HandCoins,
  Handshake,
  HeartHandshake,
  HeartPulse,
  House,
  IdCard,
  KeyRound,
  Landmark,
  Monitor,
  Music,
  PackageOpen,
  Paintbrush,
  PartyPopper,
  Pencil,
  Percent,
  Phone,
  PiggyBank,
  Printer,
  Receipt,
  Scale,
  ShieldCheck,
  ShoppingBasket,
  Store,
  Trees,
  Truck,
  UserRoundCheck,
  Users,
  Utensils,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { cn } from './cn';

export const ICONE: Record<string, LucideIcon> = {
  banknote: Banknote,
  bike: Bike,
  'book-open': BookOpen,
  briefcase: Briefcase,
  building: Building,
  'building-2': Building2,
  calculator: Calculator,
  camera: Camera,
  car: Car,
  'circle-dot': CircleDot,
  'circle-minus': CircleMinus,
  'circle-plus': CirclePlus,
  'file-pen': FilePen,
  gift: Gift,
  globe: Globe,
  'graduation-cap': GraduationCap,
  'hand-coins': HandCoins,
  handshake: Handshake,
  'heart-handshake': HeartHandshake,
  'heart-pulse': HeartPulse,
  house: House,
  'id-card': IdCard,
  'key-round': KeyRound,
  landmark: Landmark,
  monitor: Monitor,
  music: Music,
  'package-open': PackageOpen,
  paintbrush: Paintbrush,
  'party-popper': PartyPopper,
  pencil: Pencil,
  percent: Percent,
  phone: Phone,
  'piggy-bank': PiggyBank,
  printer: Printer,
  receipt: Receipt,
  scale: Scale,
  'shield-check': ShieldCheck,
  'shopping-basket': ShoppingBasket,
  store: Store,
  trees: Trees,
  truck: Truck,
  'user-round-check': UserRoundCheck,
  users: Users,
  utensils: Utensils,
  wrench: Wrench,
  zap: Zap,
};

export function IconaCategoria({
  nome,
  tipo,
  className,
  dimensione = 'md',
}: {
  nome: string | null | undefined;
  tipo?: 'entrata' | 'uscita' | 'giroconto' | null;
  className?: string;
  dimensione?: 'sm' | 'md';
}) {
  const I = (nome && ICONE[nome]) || CircleDot;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg',
        dimensione === 'sm' ? 'size-7 [&_svg]:size-3.5' : 'size-9 [&_svg]:size-[1.1rem]',
        tipo === 'entrata'
          ? 'bg-entrata-soft text-entrata'
          : tipo === 'uscita'
            ? 'bg-uscita-soft text-uscita'
            : 'bg-muted text-muted-foreground',
        className,
      )}
      aria-hidden
    >
      <I />
    </span>
  );
}
