import { addDays, addMonths } from './dates'
import type { Chore, ISODate, Job, PersonId } from './types'

/** Prossimo turno di una faccenda appena fatta da `by`. */
export const afterChore = (c: Chore, by: PersonId, date: ISODate): Chore => ({
  ...c,
  nextDue: addDays(date, c.everyDays),
  assignee: c.rotate ? (by === 'a' ? 'b' : 'a') : c.assignee,
})

export const acceptedQuote = (j: Job) => j.quotes.find((q) => q.accepted)
/** Costo da mettere a budget: consuntivo, poi preventivo accettato, poi il più basso, poi la stima. */
export const expectedCost = (j: Job) =>
  j.finalCost ?? acceptedQuote(j)?.amount ?? (j.quotes.length ? Math.min(...j.quotes.map((q) => q.amount)) : j.budget)

/** Un controllo periodico concluso si ripropone alla scadenza successiva. */
export const nextJob = (j: Job, done: ISODate): Omit<Job, 'id' | 'updatedAt'> | null => {
  if (!j.everyMonths) return null
  const { id: _i, updatedAt: _u, doneAt: _d, finalCost, ...rest } = j
  return { ...rest, status: 'da fare', quotes: [], budget: finalCost ?? expectedCost(j), due: addMonths(done, j.everyMonths) }
}
