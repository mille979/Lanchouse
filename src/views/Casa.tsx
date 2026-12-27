import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Pencil, Settings, X } from 'lucide-react'
import { Component, lazy, Suspense, useMemo, type ReactNode } from 'react'
import { attempt, go, useMedia, useRoute } from '../ui/bits'
import { BillRow, ChoreRow, DeviceCard, Due, nameOf, ShoppingRow, usePeople } from '../ui/rows'
import { gasForecast, monthlyTotals, settlement } from '../lib/bills'
import { diffDays, monthLabel, relative, today } from '../lib/dates'
import { db, useRows } from '../lib/db'
import { command, readDevice, useHa } from '../lib/ha'
import { money } from '../lib/money'
import { bounds, inRoom, roomAt } from '../lib/plan'
import type { Device, Fixture, FixtureKind, Room } from '../lib/types'
import { heightOf } from './parts'
import type { Focus, Pin } from './HouseScene'
import { DEVICE_KINDS, FIXTURES } from './meta'
import { PlanSvg } from './PlanSvg'

const HouseScene = lazy(() => import('./HouseScene'))

/** Senza WebGL la mappa resta usabile come pianta 2D. */
class Fallback extends Component<{ children: ReactNode; instead: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.instead : this.props.children
  }
}
const hasWebGL = (() => {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
})()

const useHouse = () => {
  const rooms = useRows(db.rooms)
  const fixtures = useRows(db.fixtures)
  const devices = useRows(db.devices)
  const chores = useRows(db.chores)
  const jobs = useRows(db.jobs)
  const bills = useRows(db.bills)
  const pantry = useRows(db.pantry)
  const shopping = useRows(db.shopping)
  const meals = useRows(db.meals)
  const recipes = useRows(db.recipes)
  const checklists = useRows(db.checklists)
  const all = { rooms, fixtures, devices, chores, jobs, bills, pantry, shopping, meals, recipes, checklists }
  return Object.values(all).every(Boolean) ? (all as { [K in keyof typeof all]: NonNullable<(typeof all)[K]> }) : null
}
type House = NonNullable<ReturnType<typeof useHouse>>

const due = (date: string | undefined, within: number) => date !== undefined && diffDays(date, today()) <= within

/** Il numero sul segnaposto: quante cose aspettano lì dentro. */
const badgesOf = (h: House): Partial<Record<FixtureKind, { n: number; alert?: boolean }>> => {
  const bills = h.bills.filter((b) => !b.paidAt && due(b.due, 7))
  const expiring = h.pantry.filter((p) => p.qty > 0 && due(p.expires, 2))
  const jobs = h.jobs.filter((j) => j.status !== 'fatto' && (j.priority === 'alta' || due(j.due, 14)))
  return {
    contatore: { n: bills.length, alert: bills.some((b) => due(b.due, -1)) },
    frigo: { n: expiring.length, alert: true },
    borsa: { n: h.shopping.filter((s) => !s.done).length },
    lavatrice: { n: h.chores.filter((c) => due(c.nextDue, 0)).length },
    attrezzi: { n: jobs.length },
    fornelli: { n: h.meals.filter((m) => !m.cookedAt).length },
  }
}

const More = ({ path, label }: { path: string; label: string }) => <a className="btn wide" href={`#/${path}`}>{label}<ChevronRight size={18} /></a>

/** Anteprima di una funzione, mostrata toccando il suo oggetto nella mappa. */
const FixturePreview = ({ kind, h }: { kind: FixtureKind; h: House }) => {
  const people = usePeople()
  const { entities, status } = useHa()
  const meta = FIXTURES[kind]
  const more = meta.path ? <More path={meta.path} label={`Apri ${meta.feature!.toLowerCase()}`} /> : null
  switch (kind) {
    case 'frigo': {
      const list = h.pantry.filter((p) => p.expires && p.qty > 0).sort((a, b) => a.expires!.localeCompare(b.expires!)).slice(0, 5)
      return (<>
        {list.length ? <ul className="rows">{list.map((p) => <li key={p.id}><strong className="grow">{p.name}</strong><span className="small"><Due date={p.expires!} /></span></li>)}</ul> : <p className="muted">Nessuna scadenza segnata in dispensa.</p>}
        {more}
      </>)
    }
    case 'fornelli': {
      const open = h.meals.filter((m) => !m.cookedAt).sort((a, b) => a.order - b.order)
      return (<>
        {open.length ? <ul className="rows">{open.map((m) => { const r = h.recipes.find((x) => x.id === m.recipeId); return r && <li key={m.id}><strong className="grow">{r.title}</strong><span className="small muted">{r.minutes} min, {r.steps.length} passi</span></li> })}</ul> : <p className="muted">Il menù è vuoto: scegli quante ricette preparare.</p>}
        {more}
      </>)
    }
    case 'borsa': {
      const list = h.shopping.filter((s) => !s.done).slice(0, 6)
      return (<>
        {list.length ? <ul className="rows">{list.map((s) => <ShoppingRow key={s.id} item={s} />)}</ul> : <p className="muted">Non manca niente. La lista si riempie dal menù e dalle scorte minime.</p>}
        {more}
      </>)
    }
    case 'contatore': {
      const list = h.bills.filter((b) => !b.paidAt).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4)
      return (<>{list.length ? <ul className="rows">{list.map((b) => <BillRow key={b.id} bill={b} />)}</ul> : <p className="muted">Nessuna scadenza in arrivo.</p>}{more}</>)
    }
    case 'scrivania': {
      const s = settlement(h.bills)
      const month = monthlyTotals(h.bills, today(), 1)[0]
      return (<>
        <dl className="figures">
          <div><dt>Speso a {monthLabel(month.month, 'long')}</dt><dd>{money(month.total)}</dd></div>
          <div><dt>{s ? `${nameOf(people, s.from)} deve a ${nameOf(people, s.to)}` : 'Fra voi due'}</dt><dd>{s ? money(s.amount) : 'Siete pari'}</dd></div>
        </dl>
        {more}
      </>)
    }
    case 'bombola': {
      const g = gasForecast(h.bills, today())
      return (<>
        {g?.left != null ? (<><p>Dovrebbe finire <strong>{relative(g.emptyOn)}</strong>, contando {g.avgDays} giorni a bombola.</p><div className="meter"><i style={{ width: `${g.left * 100}%` }} /></div></>) : <p className="muted">Registra due ricariche e qui compare quando finirà la prossima.</p>}
        {more}
      </>)
    }
    case 'lavatrice': {
      const list = [...h.chores].sort((a, b) => a.nextDue.localeCompare(b.nextDue)).slice(0, 5)
      return (<><ul className="rows">{list.map((c) => <ChoreRow key={c.id} chore={c} />)}</ul>{more}</>)
    }
    case 'attrezzi': {
      const list = h.jobs.filter((j) => j.status !== 'fatto')
      return (<>
        {list.length ? <ul className="rows">{list.map((j) => <li key={j.id}><strong className="grow">{j.title}</strong><span className="small muted">{j.status}</span></li>)}</ul> : <p className="muted">Nessun intervento in programma.</p>}
        {more}
      </>)
    }
    case 'lavagna':
      return (<><ul className="rows">{h.checklists.map((c) => <li key={c.id}><strong className="grow">{c.title}</strong><span className="small muted">{c.items.filter((i) => i.done).length} di {c.items.length}</span></li>)}</ul>{more}</>)
    case 'hub': {
      const on = h.devices.filter((d) => d.kind === 'luce' && readDevice(d, entities).on)
      return (<>
        <p>{status === 'collegato' ? 'Home Assistant è collegato.' : 'Home Assistant non è collegato.'} {on.length === 1 ? 'Una luce accesa.' : `${on.length} luci accese.`}</p>
        {on.length > 0 && <button className="btn main" onClick={() => void attempt(() => Promise.all(on.map((d) => command(d, { type: 'power', on: false }))), 'Luci spente.')}>Spegni tutte le luci</button>}
        {more}
      </>)
    }
    default:
      return null
  }
}

const RoomPanel = ({ room, h }: { room: Room; h: House }) => {
  const here = inRoom(h.fixtures, room, h.rooms).filter((f) => FIXTURES[f.kind].path)
  const devices = inRoom(h.devices, room, h.rooms)
  const chores = h.chores.filter((c) => c.roomId === room.id).sort((a, b) => a.nextDue.localeCompare(b.nextDue))
  const jobs = h.jobs.filter((j) => j.roomId === room.id && j.status !== 'fatto')
  if (!here.length && !devices.length && !chores.length && !jobs.length)
    return <p className="muted">Qui non c’è ancora niente. Dalla modifica della pianta puoi mettere in questa stanza oggetti e dispositivi.</p>
  return (<>
    {devices.length > 0 && <section className="devices">{devices.map((d) => <DeviceCard key={d.id} device={d} />)}</section>}
    {here.length > 0 && (
      <section><ul className="rows">{here.map((f) => { const { Icon, feature } = FIXTURES[f.kind]; return (
        <li key={f.id}><span className="ico"><Icon size={20} /></span><a className="grow" href={`#/casa/${f.id}`}><strong>{feature}</strong></a><ChevronRight size={20} className="muted" /></li>
      ) })}</ul></section>
    )}
    {chores.length > 0 && <section><h3>Faccende</h3><ul className="rows">{chores.map((c) => <ChoreRow key={c.id} chore={c} />)}</ul></section>}
    {jobs.length > 0 && <section><h3>Interventi</h3><ul className="rows">{jobs.map((j) => <li key={j.id}><strong className="grow">{j.title}</strong><span className="small">{j.due ? <Due date={j.due} /> : <span className="muted">{j.status}</span>}</span></li>)}</ul></section>}
  </>)
}

export const Casa = () => {
  const h = useHouse()
  const scan = useLiveQuery(() => db.scans.get('scan'))
  const { entities } = useHa()
  const dark = useMedia('(prefers-color-scheme: dark)')
  const still = useMedia('(prefers-reduced-motion: reduce)')
  const wide = useMedia('(min-width: 900px)')
  const selected = useRoute()[1]

  const room = h?.rooms.find((r) => r.id === selected)
  const fixture = h?.fixtures.find((f) => f.id === selected)
  const inside = room ?? (h && fixture ? roomAt(h.rooms, fixture.x, fixture.z) : undefined)
  const box = useMemo<Focus>(() => (inside ? { x: inside.x, z: inside.z, w: inside.w, d: inside.d } : bounds(h?.rooms ?? [])), [inside, h?.rooms])

  const pins = useMemo<Pin[]>(() => {
    if (!h) return []
    const badges = badgesOf(h)
    const visible = <T extends Fixture | Device>(items: T[]) => (inside ? inRoom(items, inside, h.rooms) : items)
    const out: Pin[] = visible(h.fixtures).flatMap((f) => {
      const { Icon, label, feature, path } = FIXTURES[f.kind]
      if (!path) return []
      const b = badges[f.kind]
      const name = feature ?? label
      // Su telefono le etichette si coprirebbero: i nomi stanno già nel pannello sotto.
      const named = inside && wide
      return [{
        key: f.id, x: f.x, y: heightOf(f.kind) + 0.35, z: f.z,
        content: (
          <button className={`pin ${named ? 'wide' : ''} ${f.id === selected ? 'on' : ''}`} title={name} aria-label={b?.n ? `${name}, ${b.n} in attesa` : name} onClick={() => go(`casa/${f.id}`)}>
            <Icon size={20} />{named && name}{b !== undefined && b.n > 0 && <em className={b.alert ? 'alert' : ''}>{b.n}</em>}
          </button>
        ),
      }]
    })
    if (room)
      for (const d of visible(h.devices)) {
        const r = readDevice(d, entities)
        const { Icon } = DEVICE_KINDS[d.kind]
        const act = d.kind === 'luce' || d.kind === 'presa'
        out.push({
          key: d.id, x: d.x, y: d.kind === 'luce' ? 1.6 : 0.9, z: d.z,
          content: act
            ? <button className={`pin ${r.on ? 'on' : ''}`} title={d.name} aria-pressed={r.on} aria-label={d.name} onClick={() => void attempt(() => command(d, { type: 'power', on: !r.on }))}><Icon size={20} /></button>
            : <span className="pin" title={d.name}><Icon size={20} />{r.text.split(',')[0]}</span>,
        })
      }
    return out
  }, [h, inside, room, selected, entities, wide])

  if (!h) return <div className="house" />

  const lamps = h.devices.filter((d) => d.kind === 'luce').map((device) => ({ device, reading: readDevice(device, entities), roomId: roomAt(h.rooms, device.x, device.z)?.id }))
  const chores = h.chores.filter((c) => due(c.nextDue, 0)).length
  const bills = h.bills.filter((b) => !b.paidAt && due(b.due, 7))
  const late = bills.filter((b) => due(b.due, -1)).length
  const missing = h.shopping.filter((s) => !s.done).length
  const pick = (id: string) => go(id === selected ? 'casa' : `casa/${id}`)
  const flat = (
    <div style={{ position: 'absolute', inset: '110px 12px 12px' }}>
      <PlanSvg rooms={h.rooms} fixtures={h.fixtures} devices={[]} selected={selected} onPick={pick} />
    </div>
  )

  return (
    <div className={`house ${inside ? 'open' : ''}`}>
      <div className="stage">
        <div className="stage-head">
          <div className="head-row">
            <h1>{inside ? inside.name : 'Casa'}</h1>
            <div style={{ display: 'flex' }}>
              <a className="icon-btn" href="#/pianta" aria-label="Modifica la pianta" style={{ color: 'var(--ink)' }}><Pencil size={22} /></a>
              <a className="icon-btn" href="#/impostazioni" aria-label="Impostazioni" style={{ color: 'var(--ink)' }}><Settings size={23} /></a>
            </div>
          </div>
          <nav className="chips" aria-label="Stanze">
            <button className="chip" aria-pressed={!inside} onClick={() => go('casa')}>Tutta la casa</button>
            {h.rooms.map((r) => <button key={r.id} className="chip" aria-pressed={r.id === inside?.id} onClick={() => go(`casa/${r.id}`)}>{r.name}</button>)}
          </nav>
        </div>
        {hasWebGL ? (
          <Fallback instead={flat}>
            <Suspense fallback={null}>
              <HouseScene rooms={h.rooms} fixtures={h.fixtures} lamps={lamps} pins={pins} scan={scan} focus={box} close={Boolean(inside)} dark={dark} still={still} top={inside && !wide ? 70 : 124} onRoom={(id) => go(`casa/${id}`)}
                onFixture={(f) => { const at = FIXTURES[f.kind].path ? f.id : roomAt(h.rooms, f.x, f.z)?.id; if (at) go(`casa/${at}`) }} />
            </Suspense>
          </Fallback>
        ) : flat}
      </div>
      {inside ? (
        <aside className="panel" key={selected} aria-label={fixture ? FIXTURES[fixture.kind].feature : inside.name}>
          <div className="sec-head">
            <h2>{fixture ? (FIXTURES[fixture.kind].feature ?? FIXTURES[fixture.kind].label) : inside.name}</h2>
            <button className="icon-btn" aria-label={fixture ? `Torna a ${inside.name}` : 'Torna a tutta la casa'} onClick={() => go(fixture ? `casa/${inside.id}` : 'casa')}><X size={22} /></button>
          </div>
          {fixture ? <FixturePreview kind={fixture.kind} h={h} /> : <RoomPanel room={inside} h={h} />}
        </aside>
      ) : (
        <section className="today" aria-label="Oggi">
          <a href="#/dafare/faccende"><b>{chores}</b><span>{chores === 1 ? 'faccenda oggi' : 'faccende oggi'}</span></a>
          <a href="#/conti/scadenze"><b className={late ? 'bad' : ''}>{bills.length}</b><span>{late ? `da pagare, ${late} in ritardo` : 'da pagare entro 7 giorni'}</span></a>
          <a href="#/cucina/lista"><b>{missing}</b><span>da comprare</span></a>
        </section>
      )}
    </div>
  )
}


