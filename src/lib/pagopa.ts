/**
 * QR degli avvisi pagoPA: PAGOPA|002|codice avviso (18)|codice fiscale ente (11)|importo in centesimi.
 * I codici restano stringhe: possono iniziare con zero.
 */
export interface PagoPaNotice {
  noticeCode: string
  creditorCf: string
  amount: number
}

export const parsePagoPa = (text: string): PagoPaNotice | null => {
  const m = text.trim().match(/^PAGOPA\|002\|(\d{18})\|(\d{11})\|(\d{1,11})$/)
  return m ? { noticeCode: m[1], creditorCf: m[2], amount: Number(m[3]) } : null
}

export const spaced = (code: string) => code.replace(/(.{4})(?=.)/g, '$1 ')

/** Controllo di validità IBAN (ISO 13616, resto 1 modulo 97). */
export const isIban = (iban: string) => {
  const s = iban.replace(/\s/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) || (s.startsWith('IT') && s.length !== 27)) return false
  let rest = 0
  for (const ch of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(ch, 36))) rest = (rest * 10 + Number(d)) % 97
  return rest === 1
}
