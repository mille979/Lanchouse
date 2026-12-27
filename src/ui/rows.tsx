import { Check, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { doChore } from '../lib/actions'
import { formatQty } from '../lib/catalog'
import { diffDays, relative, shortDate, today } from '../lib/dates'
import { db, patch, useSettings } from '../lib/db'
import { command, readDevice, useHa, type Command } from '../lib/ha'
import { money } from '../lib/money'
import type { Bill, Chore, Device, Person, PersonId, ShoppingItem } from '../lib/types'
import { DEVICE_KINDS } from '../views/meta'
import { attempt, Sheet, Stepper } from './bits'

export const usePeople = (): [Person, Person] => useSettings()?.people ?? [{ id: 'a', name: 'Persona 1' }, { id: 'b', name: 'Persona 2' }]
export const nameOf = (people: Person[], id?: PersonId) => people.find((p) => p.id === id)?.name ?? ''

/** Data di scadenza con il giusto allarme. */
export const Due = ({ date, prefix = '' }: { date: string; prefix?: string }) => {
  const n = diffDays(date, today())
  return <span className={n < 0 ? 'bad' : n <= 3 ? 'warn' : 'muted'}>{prefix}{n < 0 ? `in ritardo, era ${n === -1 ? 'ieri' : shortDate(date)}` : relative(date)}</span>
}

/** Chi l'ha fatto / chi ha pagato: due bottoni con i nomi, il più probabile per primo. */
export const PersonPicker = ({ title, first, onPick, onClose, children }: { title: string; first?: PersonId; onPick: (id: PersonId) => void; onClose: () => void; children?: ReactNode }) => {
  const people = usePeople()
  const order = first === 'b' ? [people[1], people[0]] : people
  return (
    <Sheet title={title} onClose={onClose}>
      {children}
      <div className="two">
        {order.map((p, i) => <button key={p.id} className={`btn ${i === 0 ? 'main' : ''}`} onClick={() => onPick(p.id)}>{p.name}</button>)}
      </div>
    </Sheet>
  )
}

export const ChoreRow = ({ chore, roomName, onOpen }: { chore: Chore; roomName?: string; onOpen?: () => void }) => {
  const people = usePeople()
  const [asking, setAsking] = useState(false)
  const body = (
    <>
      <strong>{chore.title}</strong>
      <span className="small"><Due date={chore.nextDue} /><span className="muted">, tocca a {nameOf(people, chore.assignee)}{roomName && `, ${roomName}`}</span></span>
    </>
  )
  return (
    <li>
      {onOpen ? <button className="grow" onClick={onOpen}>{body}</button> : <div className="grow">{body}</div>}
      <button className="btn" onClick={() => setAsking(true)} aria-label={`Fatto: ${chore.title}`}><Check size={18} />Fatto</button>
      {asking && (
        <PersonPicker title={`Chi ha fatto «${chore.title}»?`} first={chore.assignee} onClose={() => setAsking(false)}
          onPick={(by) => (setAsking(false), void attempt(() => doChore(chore, by), 'Segnato. La prossima volta è già in calendario.'))} />
      )}
    </li>
  )
}

export const BillRow = ({ bill, onOpen, action }: { bill: Bill; onOpen?: () => void; action?: ReactNode }) => {
  const people = usePeople()
  const body = (
    <>
      <strong>{bill.title}</strong>
      <span className="small">
        {bill.paidAt ? <span className="muted">{shortDate(bill.paidAt)}{bill.paidBy && `, ${nameOf(people, bill.paidBy)}`}</span> : <Due date={bill.due} />}
      </span>
    </>
  )
  return (
    <li>
      {onOpen ? <button className="grow" onClick={onOpen}>{body}</button> : <div className="grow">{body}</div>}
      <span className="num"><strong>{bill.estimated && 'circa '}{money(bill.amount)}</strong></span>
      {action}
    </li>
  )
}

export const ShoppingRow = ({ item, onOpen }: { item: ShoppingItem; onOpen?: () => void }) => {
  const id = `spesa-${item.id}`
  return (
    <li className={item.done ? 'done' : ''}>
      <input id={id} type="checkbox" checked={item.done} onChange={(e) => void patch(db.shopping, item.id, { done: e.target.checked })} />
      <label htmlFor={id} className="grow" style={{ cursor: 'pointer', paddingBlock: 8 }}>
        <strong>{item.name}</strong>
        {item.check && <span className="small muted">In casa ce n’è già: controlla quanto</span>}
      </label>
      <span className="muted num">{formatQty(item.qty, item.unit)}</span>
      {onOpen && <button className="icon-btn" aria-label={`Modifica ${item.name}`} onClick={onOpen}><ChevronRight size={20} /></button>}
    </li>
  )
}

export const DeviceCard = ({ device, onOpen }: { device: Device; onOpen?: () => void }) => {
  const { entities } = useHa()
  const r = readDevice(device, entities)
  const [level, setLevel] = useState<number | null>(null)
  const [unlocking, setUnlocking] = useState(false)
  const { Icon } = DEVICE_KINDS[device.kind]
  const send = (c: Command) => attempt(() => command(device, c))
  const toggle = () => (device.kind === 'serratura' && !r.on ? setUnlocking(true) : void send({ type: 'power', on: !r.on }))
  const name = (<><strong>{device.name}</strong><br /><span className={`small ${r.available ? 'muted' : 'bad'}`}>{r.text}</span></>)
  return (
    <div className={`device ${r.on && device.kind !== 'sensore' ? 'on' : ''}`}>
      <div>
        <Icon size={22} aria-hidden />
        {onOpen ? <button className="grow" onClick={onOpen} style={{ display: 'block' }}>{name}</button> : <div className="grow">{name}</div>}
        {device.kind !== 'sensore' && <button className="switch" role="switch" aria-checked={r.on} aria-label={device.name} disabled={!r.available} onClick={toggle} />}
      </div>
      {device.kind === 'luce' && r.on && r.level !== undefined && (
        <input type="range" min={1} max={100} aria-label={`Intensità ${device.name}`} value={level ?? r.level} onChange={(e) => setLevel(Number(e.target.value))}
          onPointerUp={() => level !== null && void send({ type: 'level', value: level }).then(() => setLevel(null))}
          onKeyUp={() => level !== null && void send({ type: 'level', value: level }).then(() => setLevel(null))} />
      )}
      {device.kind === 'clima' && r.on && r.target !== undefined && (
        <Stepper label={`Temperatura ${device.name}`} value={r.target} min={5} max={30} step={0.5} format={(n) => `${n.toLocaleString('it-IT')}°`} onChange={(value) => void send({ type: 'target', value })} />
      )}
      {unlocking && (
        <Sheet title={`Aprire «${device.name}»?`} onClose={() => setUnlocking(false)}>
          <p>La serratura si sblocca subito.</p>
          <div className="actions">
            <button className="btn main" onClick={() => (setUnlocking(false), void send({ type: 'power', on: true }))}>Apri</button>
            <button className="btn" onClick={() => setUnlocking(false)}>Annulla</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
