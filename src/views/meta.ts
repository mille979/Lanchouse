import {
  Bot, CalendarCheck2, ChefHat, CookingPot, Flame, Gauge, Lightbulb, ListChecks, LockKeyhole, Music, Plug, ReceiptText, Refrigerator, Router, ShoppingBasket,
  Sofa, Tally5, Thermometer, Wallet, WashingMachine, Wrench, type LucideIcon,
} from 'lucide-react'
import type { DeviceKind, FixtureKind, RoomKind } from '../lib/types'

/** Cosa apre ogni oggetto della casa. Gli arredi senza `path` sono solo scenografia. */
export const FIXTURES: Record<FixtureKind, { label: string; feature?: string; path?: string; Icon: LucideIcon }> = {
  frigo: { label: 'Frigorifero', feature: 'Dispensa', path: 'cucina/dispensa', Icon: Refrigerator },
  fornelli: { label: 'Fornelli', feature: 'Menù', path: 'cucina/menu', Icon: CookingPot },
  borsa: { label: 'Borsa della spesa', feature: 'Lista della spesa', path: 'cucina/lista', Icon: ShoppingBasket },
  contatore: { label: 'Contatore', feature: 'Bollette', path: 'conti/scadenze', Icon: ReceiptText },
  scrivania: { label: 'Scrivania', feature: 'Conti', path: 'conti/riepilogo', Icon: Wallet },
  bombola: { label: 'Bombola', feature: 'Bombola del gas', path: 'conti/bombola', Icon: Flame },
  lavatrice: { label: 'Lavatrice', feature: 'Faccende', path: 'dafare/faccende', Icon: WashingMachine },
  attrezzi: { label: 'Banco attrezzi', feature: 'Manutenzione', path: 'dafare/manutenzione', Icon: Wrench },
  lavagna: { label: 'Lavagna', feature: 'Checklist', path: 'dafare/checklist', Icon: ListChecks },
  hub: { label: 'Centralina', feature: 'Domotica', path: 'dispositivi', Icon: Router },
  letto: { label: 'Letto', Icon: Sofa },
  divano: { label: 'Divano', Icon: Sofa },
  tavolo: { label: 'Tavolo', Icon: Sofa },
  wc: { label: 'WC', Icon: Sofa },
  doccia: { label: 'Doccia', Icon: Sofa },
  pianta: { label: 'Pianta', Icon: Sofa },
  armadio: { label: 'Armadio', Icon: Sofa },
}

export const ROOM_KINDS: Record<RoomKind, { label: string; floor: string }> = {
  cucina: { label: 'Cucina', floor: '#f7a58b' },
  soggiorno: { label: 'Soggiorno', floor: '#e6b887' },
  camera: { label: 'Camera', floor: '#b3bffb' },
  bagno: { label: 'Bagno', floor: '#93dcd3' },
  corridoio: { label: 'Ingresso o corridoio', floor: '#f4ead9' },
  studio: { label: 'Studio', floor: '#f6b7cf' },
  ripostiglio: { label: 'Ripostiglio', floor: '#d9d3e6' },
  esterno: { label: 'Balcone o terrazzo', floor: '#a3d27f' },
}

export const DEVICE_KINDS: Record<DeviceKind, { label: string; Icon: LucideIcon }> = {
  luce: { label: 'Luce', Icon: Lightbulb },
  presa: { label: 'Presa', Icon: Plug },
  clima: { label: 'Termostato', Icon: Thermometer },
  tapparella: { label: 'Tapparella', Icon: Tally5 },
  serratura: { label: 'Serratura', Icon: LockKeyhole },
  sensore: { label: 'Sensore', Icon: Gauge },
  media: { label: 'Audio e TV', Icon: Music },
  robot: { label: 'Robot', Icon: Bot },
}

export const NAV_ICONS = { cucina: ChefHat, dafare: CalendarCheck2 }
