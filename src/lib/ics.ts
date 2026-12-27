import { addDays } from './dates'
import type { ISODate } from './types'

export interface IcsEvent {
  uid: string
  date: ISODate
  title: string
  note?: string
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const compact = (d: ISODate) => d.replaceAll('-', '')

/** Righe oltre 75 byte vanno spezzate (RFC 5545), senza tagliare un carattere a metà. */
const fold = (line: string) => {
  const out: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    if (bytes + n > 73) {
      out.push(cur)
      cur = ' '
      bytes = 1
    }
    cur += ch
    bytes += n
  }
  return [...out, cur].join('\r\n')
}

/** Calendario con un avviso alle 9 del giorno prima. */
export const buildIcs = (events: IcsEvent[], stamp = new Date()): string =>
  [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lanchouse//IT', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Lanchouse',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}@lanchouse`,
      `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `DTSTART;VALUE=DATE:${compact(e.date)}`,
      `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`,
      `SUMMARY:${esc(e.title)}`,
      ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'TRIGGER:-PT15H', 'END:VALARM',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n'
