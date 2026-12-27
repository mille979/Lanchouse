import { addDays, addMonths, diffDays, monthKey, toDate } from './dates'
import type { Bill, BillCategory, ISODate, PersonId } from './types'

export const CATEGORIES: Record<BillCategory, string> = {
  affitto: 'Affitto',
  luce: 'Luce',
  gas: 'Gas',
  bombola: 'Bombola del gas',
  acqua: 'Acqua',
  internet: 'Internet e telefono',
  rifiuti: 'Rifiuti (TARI)',
  condominio: 'Condominio',
  spesa: 'Spesa',
  manutenzione: 'Manutenzione',
  altro: 'Altro',
  conguaglio: 'Conguaglio',
}

/** Categorie il cui importo cambia ogni volta: la prossima parte da una stima. */
const VARIABLE: BillCategory[] = ['luce', 'gas', 'bombola', 'acqua', 'rifiuti', 'condominio']

const byPaidDesc = (a: Bill, b: Bill) => (b.paidAt ?? '').localeCompare(a.paidAt ?? '')

/** Media degli ultimi tre pagamenti della stessa categoria. */
export const estimateAmount = (category: BillCategory, history: Bill[]): number | null => {
  const last = history.filter((b) => b.category === category && b.paidAt).sort(byPaidDesc).slice(0, 3)
  return last.length ? Math.round(last.reduce((s, b) => s + b.amount, 0) / last.length) : null
}

/** La scadenza successiva di una spesa ricorrente appena pagata. */
export const nextBill = (paid: Bill, history: Bill[]): Omit<Bill, 'id' | 'updatedAt'> | null => {
  if (!paid.everyMonths) return null
  const { id: _i, updatedAt: _u, paidAt: _p, paidBy: _b, noticeCode: _n, ...rest } = paid
  const variable = VARIABLE.includes(paid.category)
  const anchorDay = paid.anchorDay ?? toDate(paid.due).getDate()
  return {
    ...rest,
    anchorDay,
    due: addMonths(paid.due, paid.everyMonths, anchorDay),
    amount: variable ? (estimateAmount(paid.category, [paid, ...history.filter((b) => b.id !== paid.id)]) ?? paid.amount) : paid.amount,
    estimated: variable,
  }
}

const isExpense = (b: Bill) => b.paidAt !== undefined && b.category !== 'conguaglio'

/** Totali pagati negli ultimi `count` mesi, dal più vecchio al più recente. */
export const monthlyTotals = (bills: Bill[], now: ISODate, count = 6) => {
  const months = Array.from({ length: count }, (_, i) => monthKey(addMonths(`${monthKey(now)}-01`, i - count + 1)))
  return months.map((month) => ({
    month,
    total: bills.filter((b) => isExpense(b) && monthKey(b.paidAt!) === month).reduce((s, b) => s + b.amount, 0),
  }))
}

export const byCategory = (bills: Bill[], month: string) => {
  const sums = new Map<BillCategory, number>()
  for (const b of bills) if (isExpense(b) && monthKey(b.paidAt!) === month) sums.set(b.category, (sums.get(b.category) ?? 0) + b.amount)
  return [...sums].map(([category, total]) => ({ category, total })).sort((a, b) => b.total - a.total)
}

/** Quanto deve ricevere A da B (negativo: è A a dovere a B). */
export const balance = (bills: Bill[]): number => {
  let a = 0
  for (const b of bills) {
    if (!b.paidAt || !b.paidBy) continue
    const share = b.category === 'conguaglio' ? b.amount : b.split ? Math.round(b.amount / 2) : 0
    a += b.paidBy === 'a' ? share : -share
  }
  return a
}

export const settlement = (bills: Bill[]): { from: PersonId; to: PersonId; amount: number } | null => {
  const a = balance(bills)
  if (a === 0) return null
  return a > 0 ? { from: 'b', to: 'a', amount: a } : { from: 'a', to: 'b', amount: -a }
}

/** Durata media di una bombola e data in cui dovrebbe finire quella in uso. */
export const gasForecast = (bills: Bill[], now: ISODate) => {
  const dates = bills.filter((b) => b.category === 'bombola' && b.paidAt).map((b) => b.paidAt!).sort()
  const last = dates.at(-1)
  if (!last || dates.length < 2) return { last, avgDays: null, emptyOn: null, left: null }
  const avgDays = Math.round(diffDays(last, dates[0]) / (dates.length - 1))
  if (avgDays < 1) return { last, avgDays: null, emptyOn: null, left: null }
  const emptyOn = addDays(last, avgDays)
  return { last, avgDays, emptyOn, left: Math.max(0, Math.min(1, diffDays(emptyOn, now) / avgDays)) }
}
