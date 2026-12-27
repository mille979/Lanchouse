import { toISO } from './dates'
import { parseMoney } from './money'
import type { PagoPaNotice } from './pagopa'
import type { Bill, BillCategory, ISODate } from './types'

/** Quello che si riesce a capire da una bolletta. Va sempre confermato da chi la carica. */
export interface BillFacts {
  amount?: number
  due?: ISODate
  category?: BillCategory
  supplier?: string
  notice?: PagoPaNotice
}

const HINTS: [BillCategory, RegExp][] = [
  ['luce', /\bkwh\b|energia elettrica|\bpod\b|\bit\d{3}e\d{8}\b/gi],
  ['gas', /\bsmc\b|gas naturale|\bpdr\b|metano/gi],
  ['acqua', /servizio idrico|acquedotto|fognatura|depurazione|acqua potabile/gi],
  ['rifiuti', /\btari\b|tassa (?:sui )?rifiuti|igiene urbana/gi],
  ['internet', /\bfibra\b|\badsl\b|\bftth\b|linea (?:fissa|mobile)|traffico (?:dati|voce)/gi],
  ['condominio', /condomini\w+|millesimi|rata condominiale/gi],
  ['affitto', /canone di locazione|\blocatore\b|contratto di locazione/gi],
]

const SUPPLIERS = [
  'Enel Energia', 'Servizio Elettrico Nazionale', 'Plenitude', 'Edison', 'A2A', 'Iren', 'Hera', 'Acea', 'Sorgenia', 'Engie', 'E.ON', 'Illumia', 'Octopus Energy', 'NeN',
  'Fastweb', 'WindTre', 'Vodafone', 'Iliad', 'TIM', 'Sky Wifi', 'Eolo', 'PosteMobile', 'Publiacqua', 'Smat', 'Acquedotto Pugliese', 'Gruppo CAP', 'AMA', 'AMSA',
]

const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre']
const DATE = String.raw`(\d{1,2})(?:\s*[./-]\s*(\d{1,2})\s*[./-]\s*|\s+(${MONTHS.join('|')})\s+)(\d{4}|\d{2})\b`
const AMOUNT = String.raw`(?:€|eur|euro)?\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?!\d|\s*%)`

// Fra la dicitura e l'importo c'è spesso una data: «Totale da pagare entro il 15/01/2027 € 83,90».
const GAP = String.raw`[^\d€]{0,40}(?:\d{1,2}(?:[./-]\d{1,2}[./-]| [a-z]+ )\d{2,4}[^\d€]{0,20})?`

const makeDate = (m: RegExpMatchArray): ISODate | undefined => {
  const [d, month, year] = [Number(m[1]), m[2] ? Number(m[2]) : MONTHS.indexOf(m[3].toLowerCase()) + 1, Number(m[4]) + (m[4].length === 2 ? 2000 : 0)]
  const date = new Date(year, month - 1, d)
  return date.getMonth() === month - 1 && date.getDate() === d && year > 2000 && year < 2100 ? toISO(date) : undefined
}

const first = (text: string, patterns: string[], tail: string) => {
  for (const p of patterns) {
    const m = text.match(new RegExp(p + tail, 'i'))
    if (m) return m
  }
  return null
}

export const parseBillText = (raw: string): BillFacts => {
  const text = raw.replace(/\s+/g, ' ')
  const amount = first(text, ['(?:totale|importo|somma) (?:da pagare|dovut[oa])', 'totale (?:della )?(?:bolletta|fattura|bollettino)', 'da pagare', 'importo(?: totale)?', String.raw`\btotale`], `${GAP}${AMOUNT}`)
  const due = first(text, ['(?:da pagare |pagare |pagamento )?entro (?:e non oltre )?(?:il)?', 'data (?:di )?scadenza', '(?:scadenza|scade)(?: pagamento| il)?'], String.raw`[^\d]{0,30}${DATE}`)
  const scores = HINTS.map(([category, re]) => ({ category, n: text.match(re)?.length ?? 0 })).sort((a, b) => b.n - a.n)
  const supplier = SUPPLIERS.find((s) => new RegExp(`(?<![\\w.])${s.replace('.', '\\.')}(?!\\w)`, s.length <= 4 ? '' : 'i').test(text))
  return {
    amount: amount ? (parseMoney(amount[1]) ?? undefined) : undefined,
    due: due ? makeDate(due) : undefined,
    category: scores[0].n > 0 ? scores[0].category : undefined,
    supplier,
  }
}

/** La scadenza già in elenco a cui questa bolletta corrisponde con più probabilità. */
export const matchBill = (facts: BillFacts, bills: Bill[]): Bill | undefined => {
  const open = bills.filter((b) => !b.paidAt)
  return (
    open.find((b) => facts.notice && b.noticeCode === facts.notice.noticeCode) ??
    open.filter((b) => facts.category && b.category === facts.category && !b.noticeCode).sort((a, b) => Number(b.estimated ?? false) - Number(a.estimated ?? false) || a.due.localeCompare(b.due))[0]
  )
}

/** Unisce ciò che si è letto a una scadenza, nuova o esistente. */
export const applyFacts = (facts: BillFacts, base: Partial<Bill>): Partial<Bill> => {
  const amount = facts.notice?.amount ?? facts.amount
  return {
    ...base,
    ...(amount !== undefined && { amount, estimated: false }),
    ...(facts.due && { due: facts.due }),
    ...(facts.notice && { method: 'pagopa' as const, noticeCode: facts.notice.noticeCode, creditorCf: facts.notice.creditorCf }),
  }
}
