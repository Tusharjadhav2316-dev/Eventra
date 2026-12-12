import {
  Calendar,
  Cpu,
  Music,
  Palette,
  Presentation,
  Trophy,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export interface CategoryTheme {
  bannerClass: string
  chipClass: string
  iconClass: string
  Icon: LucideIcon
}

const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  technology: {
    bannerClass: 'bg-indigo-50 border-b border-indigo-100',
    chipClass: 'border-indigo-200 bg-white text-indigo-700',
    iconClass: 'text-indigo-600',
    Icon: Cpu,
  },
  music: {
    bannerClass: 'bg-amber-50 border-b border-amber-100',
    chipClass: 'border-amber-200 bg-white text-amber-900',
    iconClass: 'text-amber-600',
    Icon: Music,
  },
  workshop: {
    bannerClass: 'bg-emerald-50 border-b border-emerald-100',
    chipClass: 'border-emerald-200 bg-white text-emerald-800',
    iconClass: 'text-emerald-600',
    Icon: Wrench,
  },
  conference: {
    bannerClass: 'bg-indigo-50 border-b border-indigo-100',
    chipClass: 'border-indigo-200 bg-white text-indigo-700',
    iconClass: 'text-indigo-600',
    Icon: Presentation,
  },
  sports: {
    bannerClass: 'bg-emerald-50 border-b border-emerald-100',
    chipClass: 'border-emerald-200 bg-white text-emerald-800',
    iconClass: 'text-emerald-600',
    Icon: Trophy,
  },
  arts: {
    bannerClass: 'bg-amber-50 border-b border-amber-100',
    chipClass: 'border-amber-200 bg-white text-amber-900',
    iconClass: 'text-amber-600',
    Icon: Palette,
  },
}

const DEFAULT_THEME: CategoryTheme = {
  bannerClass: 'bg-slate-100 border-b border-slate-200',
  chipClass: 'border-slate-200 bg-white text-slate-700',
  iconClass: 'text-slate-600',
  Icon: Calendar,
}

export const EVENT_CATEGORY_PRESETS = [
  'Technology',
  'Music',
  'Workshop',
  'Conference',
  'Sports',
  'Arts',
] as const

export function getCategoryTheme(category: string): CategoryTheme {
  return CATEGORY_THEMES[category.trim().toLowerCase()] ?? DEFAULT_THEME
}

export interface SeatAvailabilityBadge {
  label: string
  className: string
}

export function getSeatAvailabilityBadge(availableSeats: number): SeatAvailabilityBadge {
  if (availableSeats <= 0) {
    return {
      label: 'Sold Out',
      className: 'border-red-200 bg-red-50 text-red-800',
    }
  }
  if (availableSeats <= 5) {
    return {
      label: `Only ${availableSeats} ${availableSeats === 1 ? 'seat' : 'seats'} left`,
      className: 'border-amber-200 bg-amber-50 text-amber-900',
    }
  }
  return {
    label: `${availableSeats} seats available`,
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  }
}
