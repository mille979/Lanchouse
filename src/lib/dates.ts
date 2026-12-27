import type { ISODate } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export const toISO = (d: Date): ISODate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = (): ISODate => toISO(new Date())

const parts = (s: ISODate) => s.split('-').map(Number) as [number, number, number]
export const toDate = (s: ISODate) => {
  const [y, m, d] = parts(s)
  return new Date(y, m - 1, d)
}

export const addDays = (s: ISODate, n: number): ISODate => {
  const [y, m, d] = parts(s)
  return toISO(new Date(y, m - 1, d + n))
}

/** Somma mesi restando nel mese giusto: 31 gennaio + 1 mese = 28 febbraio. */
export const addMonths = (s: ISODate, n: number, anchorDay?: number): ISODate => {
  const [y, m, d] = parts(s)
  const last = new Date(y, m - 1 + n + 1, 0).getDate()
  return toISO(new Date(y, m - 1 + n, Math.min(anchorDay ?? d, last)))
}

/** Giorni da b ad a (positivo se a è dopo b). */
export const diffDays = (a: ISODate, b: ISODate): number => {
  const [ay, am, ad] = parts(a)
  const [by, bm, bd] = parts(b)
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86_400_000)
}

export const relative = (s: ISODate, ref: ISODate = today()): string => {
  const n = diffDays(s, ref)
  if (n === 0) return 'oggi'
  if (n === 1) return 'domani'
  if (n === -1) return 'ieri'
  if (n > 1 && n <= 14) return `tra ${n} giorni`
  if (n < -1 && n >= -60) return `${-n} giorni fa`
  return shortDate(s, ref)
}

export const shortDate = (s: ISODate, ref: ISODate = today()): string =>
  toDate(s).toLocaleDateString('it-IT', {
    day: 'numeric',
    month: 'short',
    ...(s.slice(0, 4) !== ref.slice(0, 4) && { year: 'numeric' }),
  })

export const monthKey = (s: ISODate) => s.slice(0, 7)
export const monthLabel = (key: string, style: 'short' | 'long' = 'short') =>
  toDate(`${key}-01`).toLocaleDateString('it-IT', style === 'short' ? { month: 'short' } : { month: 'long', year: 'numeric' })
