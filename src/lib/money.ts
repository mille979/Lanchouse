const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' })
const eur0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' })

export const money = (cents: number) => eur.format(cents / 100)
export const moneyShort = (cents: number) => eur0.format(cents / 100)

/** Legge "1.234,50", "1234.5" o "12" e restituisce centesimi. */
export const parseMoney = (text: string): number | null => {
  let t = text.replace(/[€\s]/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}

export const moneyInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')
