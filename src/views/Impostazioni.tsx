import { ArrowLeft, CalendarPlus, Download, Upload } from 'lucide-react'
import { useState } from 'react'
import { exportBackup, importBackup } from '../lib/backup'
import { today } from '../lib/dates'
import { db, patch, useRows, useSettings } from '../lib/db'
import { buildIcs, type IcsEvent } from '../lib/ics'
import { money } from '../lib/money'
import { clearDemo } from '../lib/seed'
import { syncShopping } from '../lib/actions'
import { attempt, Page, Section, toast } from '../ui/bits'
import { nameOf } from '../ui/rows'

/** Su telefono apre il foglio di condivisione, altrove scarica il file. */
const deliver = async (name: string, type: string, text: string) => {
  const file = new File([text], name, { type })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const Impostazioni = () => {
  const settings = useSettings()
  const bills = useRows(db.bills)
  const chores = useRows(db.chores)
  const jobs = useRows(db.jobs)
  const pantry = useRows(db.pantry)
  const devices = useRows(db.devices)
  const [names, setNames] = useState<[string, string] | null>(null)
  if (!settings || !bills || !chores || !jobs || !pantry || !devices) return <Page title="Impostazioni">{null}</Page>
  const value = names ?? [settings.people[0].name, settings.people[1].name]
  const hasDemo = [bills, jobs, pantry, devices].some((l) => l.some((r) => r.demo))

  const calendar = () => {
    const events: IcsEvent[] = [
      ...bills.filter((b) => !b.paidAt).map((b) => ({ uid: b.id, date: b.due, title: `Pagare: ${b.title}`, note: `${b.estimated ? 'Circa ' : ''}${money(b.amount)}` })),
      ...jobs.filter((j) => j.status !== 'fatto' && j.due).map((j) => ({ uid: j.id, date: j.due!, title: `Casa: ${j.title}`, note: j.notes })),
      ...chores.map((c) => ({ uid: c.id, date: c.nextDue, title: `${c.title} (${nameOf(settings.people, c.assignee)})` })),
    ]
    return deliver('lanchouse.ics', 'text/calendar', buildIcs(events))
  }

  return (
    <Page title="Impostazioni" action={<a className="icon-btn" href="#/casa" aria-label="Torna alla casa"><ArrowLeft size={24} /></a>}>
      <Section title="Chi abita qui">
        <div className="two">
          {([0, 1] as const).map((i) => (
            <label key={i} className="field"><span>Persona {i + 1}</span>
              <input value={value[i]} onChange={(e) => setNames(i === 0 ? [e.target.value, value[1]] : [value[0], e.target.value])} />
            </label>
          ))}
        </div>
        {names && (
          <button className="btn main" onClick={() => void attempt(async () => {
            if (!names[0].trim() || !names[1].trim()) throw new Error('Servono tutti e due i nomi.')
            await patch(db.settings, 'main', { people: [{ id: 'a', name: names[0].trim() }, { id: 'b', name: names[1].trim() }] })
            setNames(null)
          }, 'Nomi salvati.')}>Salva i nomi</button>
        )}
      </Section>

      <Section title="Due telefoni, stessa casa">
        <p>Per ora i dati vivono su questo telefono. Per allineare l’altro, esporta il file da qui e aprilo di là: per ogni voce vince la modifica più recente, quindi si può fare nei due sensi.</p>
        <div className="actions">
          <button className="btn main grow" onClick={() => void attempt(async () => deliver(`lanchouse-${today()}.json`, 'application/json', await exportBackup()))}><Download size={18} />Esporta</button>
          <label className="btn grow" style={{ position: 'relative' }}><Upload size={18} />Unisci un file
            <input type="file" accept="application/json,.json" style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void attempt(async () => {
                const n = await importBackup(await file.text())
                await syncShopping()
                toast(n ? `Unito: ${n} voci aggiornate.` : 'Era già tutto allineato.')
              })
            }} />
          </label>
        </div>
      </Section>

      <Section title="Promemoria">
        <p>Porta scadenze, faccende e interventi nel calendario del telefono, con un avviso alle 9 del giorno prima.</p>
        <button className="btn" onClick={() => void attempt(calendar)}><CalendarPlus size={18} />Aggiungi al calendario</button>
      </Section>

      <Section title="Pianta della casa">
        <a className="btn" href="#/pianta">Modifica stanze e oggetti</a>
      </Section>

      {hasDemo && (
        <Section title="Dati di esempio">
          <p>Bollette, dispensa, interventi e dispositivi inventati servono solo a provare l’app.</p>
          <button className="btn danger" onClick={() => void attempt(async () => { await clearDemo(); await syncShopping() }, 'Dati di esempio tolti.')}>Togli i dati di esempio</button>
        </Section>
      )}
    </Page>
  )
}
