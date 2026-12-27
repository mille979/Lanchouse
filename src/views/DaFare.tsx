import { Check, ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { finishJob } from '../lib/actions'
import { diffDays, monthKey, shortDate, today } from '../lib/dates'
import { db, patch, remove, save, uid, useRows } from '../lib/db'
import { money, moneyInput, parseMoney } from '../lib/money'
import { acceptedQuote, expectedCost } from '../lib/todo'
import type { Checklist, Chore, Job, JobStatus, PersonId, Quote } from '../lib/types'
import { attempt, EditSheet, Empty, Page, Section, Sheet, toast, useRoute, type FieldDef } from '../ui/bits'
import { ChoreRow, Due, nameOf, usePeople } from '../ui/rows'

const TABS = [{ path: 'dafare/faccende', label: 'Faccende' }, { path: 'dafare/manutenzione', label: 'Manutenzione' }, { path: 'dafare/checklist', label: 'Checklist' }]

export const DaFare = () => {
  const tab = useRoute()[1] ?? 'faccende'
  return <Page title="Da fare" tabs={TABS}>{tab === 'manutenzione' ? <Manutenzione /> : tab === 'checklist' ? <Liste /> : <Faccende />}</Page>
}

const useRoomField = (): FieldDef => {
  const rooms = useRows(db.rooms) ?? []
  return { k: 'roomId', label: 'Stanza', type: 'select', optional: true, options: [['', 'Tutta la casa'], ...rooms.map((r) => [r.id, r.name] as const)] }
}

// ---- Faccende ------------------------------------------------------------------------------
const Faccende = () => {
  const chores = useRows(db.chores)
  const log = useRows(db.choreLog)
  const rooms = useRows(db.rooms)
  const people = usePeople()
  const roomField = useRoomField()
  const [editing, setEditing] = useState<Partial<Chore> | null>(null)
  if (!chores || !log || !rooms) return null
  const sorted = [...chores].sort((a, b) => a.nextDue.localeCompare(b.nextDue))
  const now = sorted.filter((c) => diffDays(c.nextDue, today()) <= 0)
  const later = sorted.filter((c) => !now.includes(c))
  const month = log.filter((l) => monthKey(l.date) === monthKey(today()))
  const minutes = (id: PersonId) => month.filter((l) => l.by === id).reduce((s, l) => s + l.minutes, 0)
  const all = minutes('a') + minutes('b')
  const row = (c: Chore) => <ChoreRow key={c.id} chore={c} roomName={rooms.find((r) => r.id === c.roomId)?.name.toLowerCase()} onOpen={() => setEditing(c)} />
  return (
    <>
      <Section title={now.length ? 'Per oggi' : 'Oggi niente di urgente'} action={<button className="btn" onClick={() => setEditing({ everyDays: 7, nextDue: today(), assignee: 'a', rotate: true, minutes: 15 })}><Plus size={18} />Nuova</button>}>
        <ul className="rows">{now.map(row)}</ul>
      </Section>
      {all > 0 && (
        <Section title="Questo mese">
          {people.map((p) => <div key={p.id} className="split-bar"><span>{p.name}, {month.filter((l) => l.by === p.id).length} faccende</span><strong className="num">{minutes(p.id)} min</strong><div className="meter"><i style={{ width: `${(minutes(p.id) / all) * 100}%` }} /></div></div>)}
        </Section>
      )}
      {later.length > 0 && <Section title="Prossime"><ul className="rows">{later.map(row)}</ul></Section>}
      {editing && (
        <EditSheet<Chore> title={editing.id ? 'Modifica faccenda' : 'Nuova faccenda'} value={editing} onClose={() => setEditing(null)} onDelete={editing.id ? () => remove(db.chores, editing.id!) : undefined}
          onSave={(v) => {
            if (v.everyDays < 1) throw new Error('Deve ripetersi almeno ogni giorno.')
            return save(db.chores, { ...v, everyDays: Math.round(v.everyDays) })
          }}
          fields={[
            { k: 'title', label: 'Cosa c’è da fare', type: 'text' }, roomField, { k: 'everyDays', label: 'Ogni quanti giorni', type: 'number' }, { k: 'nextDue', label: 'Prossima volta', type: 'date' },
            { k: 'assignee', label: 'A chi tocca', type: 'select', options: people.map((p) => [p.id, p.name] as const) }, { k: 'minutes', label: 'Minuti', type: 'number' }, { k: 'rotate', label: 'Fate a turno', type: 'check' },
          ]} />
      )}
    </>
  )
}

// ---- Manutenzione ----------------------------------------------------------------------------
const STATUSES: JobStatus[] = ['da fare', 'preventivo', 'programmato']
const RANK = { alta: 0, media: 1, bassa: 2 }

const Manutenzione = () => {
  const jobs = useRows(db.jobs)
  const rooms = useRows(db.rooms)
  const roomField = useRoomField()
  const [editing, setEditing] = useState<Partial<Job> | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  if (!jobs || !rooms) return null
  const active = jobs.filter((j) => j.status !== 'fatto').sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.due ?? '9999').localeCompare(b.due ?? '9999'))
  const done = jobs.filter((j) => j.status === 'fatto').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''))
  const open = jobs.find((j) => j.id === openId)
  const year = today().slice(0, 4)
  return (
    <>
      <dl className="figures">
        <div><dt>Previsti</dt><dd>{money(active.reduce((s, j) => s + expectedCost(j), 0))}</dd></div>
        <div><dt>Già preventivati</dt><dd>{money(active.reduce((s, j) => s + (acceptedQuote(j)?.amount ?? 0), 0))}</dd></div>
        <div><dt>Spesi nel {year}</dt><dd>{money(done.filter((j) => j.doneAt?.startsWith(year)).reduce((s, j) => s + (j.finalCost ?? 0), 0))}</dd></div>
      </dl>
      <Section title="Interventi" action={<button className="btn" onClick={() => setEditing({ priority: 'media', status: 'da fare', everyMonths: 0, budget: 0, quotes: [] })}><Plus size={18} />Nuovo</button>}>
        {active.length === 0 && <Empty text="Nessun intervento aperto. Segna riparazioni, controlli periodici e lavori che vorreste fare, con i preventivi raccolti." />}
        <ul className="rows">
          {active.map((j) => (
            <li key={j.id}>
              <button className="grow" onClick={() => setOpenId(j.id)}>
                <strong>{j.title}</strong>
                <span className="small muted">{[j.priority === 'alta' && 'priorità alta', j.status, rooms.find((r) => r.id === j.roomId)?.name.toLowerCase(), j.quotes.length > 0 && !acceptedQuote(j) && `${j.quotes.length} preventivi`].filter(Boolean).join(', ')}{j.due && <>, <Due date={j.due} /></>}</span>
              </button>
              <strong className="num">{expectedCost(j) ? money(expectedCost(j)) : ''}</strong>
              <ChevronRight size={20} className="muted" />
            </li>
          ))}
        </ul>
      </Section>
      {done.length > 0 && <Section title="Conclusi"><ul className="rows">{done.map((j) => <li key={j.id}><div className="grow"><strong>{j.title}</strong><span className="small muted">{j.doneAt && shortDate(j.doneAt)}</span></div><span className="num">{money(j.finalCost ?? 0)}</span><button className="icon-btn" aria-label={`Elimina ${j.title}`} onClick={() => void remove(db.jobs, j.id)}><Trash2 size={19} /></button></li>)}</ul></Section>}
      {open && <JobSheet job={open} onClose={() => setOpenId(null)} onEdit={() => (setEditing(open), setOpenId(null))} />}
      {editing && (
        <EditSheet<Job> title={editing.id ? 'Modifica intervento' : 'Nuovo intervento'} value={editing} onClose={() => setEditing(null)} onSave={(v) => save(db.jobs, v)} onDelete={editing.id ? () => remove(db.jobs, editing.id!) : undefined}
          fields={[
            { k: 'title', label: 'Intervento', type: 'text' }, roomField, { k: 'priority', label: 'Priorità', type: 'select', options: [['alta', 'Alta'], ['media', 'Media'], ['bassa', 'Bassa']] },
            { k: 'status', label: 'A che punto è', type: 'select', options: STATUSES.map((s) => [s, s]) }, { k: 'budget', label: 'Costo previsto in euro', type: 'money', optional: true }, { k: 'due', label: 'Entro il', type: 'date', optional: true },
            { k: 'everyMonths', label: 'Si ripete', type: 'select', numeric: true, options: [['0', 'Una volta sola'], ['6', 'Ogni 6 mesi'], ['12', 'Ogni anno'], ['24', 'Ogni 2 anni'], ['60', 'Ogni 5 anni']] }, { k: 'notes', label: 'Note', type: 'area', optional: true },
          ]} />
      )}
    </>
  )
}

const JobSheet = ({ job, onClose, onEdit }: { job: Job; onClose: () => void; onEdit: () => void }) => {
  const people = usePeople()
  const [supplier, setSupplier] = useState('')
  const [amount, setAmount] = useState('')
  const [cost, setCost] = useState(moneyInput(expectedCost(job)))
  const best = job.quotes.length > 1 ? Math.min(...job.quotes.map((q) => q.amount)) : null
  const setQuotes = (quotes: Quote[], status = job.status) => attempt(() => patch(db.jobs, job.id, { quotes, status }))
  const add = async () => {
    const cents = parseMoney(amount)
    if (!supplier.trim() || cents === null) return toast('Scrivi ditta e importo del preventivo.')
    await setQuotes([...job.quotes, { id: uid(), supplier: supplier.trim(), amount: cents, accepted: false }], job.status === 'da fare' ? 'preventivo' : job.status)
    setSupplier('')
    setAmount('')
  }
  const finish = (by: PersonId | null) =>
    attempt(async () => {
      const cents = cost.trim() ? parseMoney(cost) : 0
      if (cents === null) throw new Error('Il costo finale deve essere un importo, per esempio 85,00.')
      await finishJob(job, cents, by)
      onClose()
      toast(job.everyMonths ? 'Concluso. Il prossimo controllo è già in elenco.' : 'Concluso.')
    })
  return (
    <Sheet title={job.title} onClose={onClose}>
      {job.notes && <p>{job.notes}</p>}
      <h3>Preventivi</h3>
      {job.quotes.length > 0 && (
        <ul className="rows">
          {job.quotes.map((q) => (
            <li key={q.id}>
              <div className="grow"><strong>{q.supplier}</strong><span className="small muted">{money(q.amount)}{q.accepted ? ', accettato' : q.amount === best ? ', il più basso' : ''}</span></div>
              <button className={`btn ${q.accepted ? 'main' : ''}`} aria-pressed={q.accepted} onClick={() => void setQuotes(job.quotes.map((x) => ({ ...x, accepted: x.id === q.id && !q.accepted })), q.accepted ? 'preventivo' : 'programmato')}>{q.accepted ? <><Check size={18} />Scelto</> : 'Scegli'}</button>
              <button className="icon-btn" aria-label={`Elimina il preventivo di ${q.supplier}`} onClick={() => void setQuotes(job.quotes.filter((x) => x.id !== q.id))}><Trash2 size={19} /></button>
            </li>
          ))}
        </ul>
      )}
      <form className="two" onSubmit={(e) => (e.preventDefault(), void add())}>
        <label className="field"><span>Ditta</span><input value={supplier} onChange={(e) => setSupplier(e.target.value)} /></label>
        <label className="field"><span>Importo</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="120,00" /></label>
        <button className="btn" style={{ gridColumn: '1 / -1' }}>Aggiungi preventivo</button>
      </form>
      <h3>Lavoro concluso</h3>
      <label className="field"><span>Costo finale</span><input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      <p>Chi ha pagato? Il costo finisce nei conti, diviso a metà.</p>
      <div className="two">{people.map((p) => <button key={p.id} className="btn main" onClick={() => void finish(p.id)}>{nameOf(people, p.id)}</button>)}</div>
      <div className="actions"><button className="btn plain" onClick={() => void finish(null)}>Concludi senza segnare la spesa</button><button className="btn plain" onClick={onEdit}>Modifica</button></div>
    </Sheet>
  )
}

// ---- Checklist ----------------------------------------------------------------------------------
const Liste = () => {
  const lists = useRows(db.checklists)
  const [title, setTitle] = useState('')
  if (!lists) return null
  const add = async () => {
    if (!title.trim()) return
    await save(db.checklists, { title: title.trim(), items: [] })
    setTitle('')
  }
  return (
    <>
      {lists.length === 0 && <Empty text="Crea una lista per tutto quello che si ripete: partenze, ospiti, pulizie di stagione." />}
      {lists.map((l) => <ListCard key={l.id} list={l} />)}
      <form className="inline-form" onSubmit={(e) => (e.preventDefault(), void attempt(add))}>
        <input aria-label="Nome della nuova checklist" placeholder="Nuova checklist" value={title} onChange={(e) => setTitle(e.target.value)} /><button className="btn main">Crea</button>
      </form>
    </>
  )
}

const ListCard = ({ list }: { list: Checklist }) => {
  const [text, setText] = useState('')
  const [sure, setSure] = useState(false)
  const set = (items: Checklist['items']) => void patch(db.checklists, list.id, { items })
  const done = list.items.filter((i) => i.done).length
  return (
    <Section title={list.title} action={
      <div style={{ display: 'flex' }}>
        {done > 0 && <button className="icon-btn" aria-label={`Azzera ${list.title}`} onClick={() => set(list.items.map((i) => ({ ...i, done: false })))}><RotateCcw size={20} /></button>}
        <button className={sure ? 'btn danger' : 'icon-btn'} aria-label={`Elimina ${list.title}`} onBlur={() => setSure(false)} onClick={() => (sure ? void remove(db.checklists, list.id) : setSure(true))}>{sure ? 'Elimina?' : <Trash2 size={20} />}</button>
      </div>
    }>
      {list.items.length > 0 && <div className="meter" role="img" aria-label={`${done} di ${list.items.length} fatte`}><i style={{ width: `${(done / list.items.length) * 100}%` }} /></div>}
      <ul className="rows">
        {list.items.map((i) => (
          <li key={i.id} className={i.done ? 'done' : ''} style={{ minHeight: 50, paddingBlock: 2 }}>
            <label className="check grow"><input type="checkbox" checked={i.done} onChange={() => set(list.items.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)))} /><strong>{i.text}</strong></label>
            <button className="icon-btn" aria-label={`Togli ${i.text}`} onClick={() => set(list.items.filter((x) => x.id !== i.id))}><Trash2 size={18} /></button>
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) set([...list.items, { id: uid(), text: text.trim(), done: false }]); setText('') }}>
        <input aria-label={`Aggiungi a ${list.title}`} placeholder="Aggiungi una voce" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn" aria-label={`Aggiungi la voce a ${list.title}`}><Plus size={20} /></button>
      </form>
    </Section>
  )
}
