import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, RotateCw } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { db, patch, remove, save, uid, useRows } from '../lib/db'
import { area, bounds, inRoom, overlapping, roomAt } from '../lib/plan'
import { turnedBox } from '../lib/scanGeometry'
import type { Device, Fixture, FixtureKind, Room, RoomKind } from '../lib/types'
import { attempt, EditSheet, Page, toast } from '../ui/bits'
import { DEVICE_KINDS, FIXTURES, ROOM_KINDS } from './meta'
import { PlanSvg, type DragStart } from './PlanSvg'
import { ScanPanel, useUnderlay } from './ScanPanel'

const snap = (n: number, step: number) => Math.round(n / step) * step
const r2 = (n: number) => Math.round(n * 100) / 100

interface Drag {
  id: string
  mode: 'move' | 'resize' | 'scan'
  x: number
  z: number
  /** Cornice fissata all'inizio del gesto: la pianta non scappa sotto il dito. */
  frame: ReturnType<typeof bounds>
}

export const PlanEditor = () => {
  const rooms = useRows(db.rooms)
  const fixtures = useRows(db.fixtures)
  const devices = useRows(db.devices)
  const [selected, setSelected] = useState<string>()
  const [drag, setDrag] = useState<Drag | null>(null)
  const [delta, setDelta] = useState({ x: 0, z: 0 })
  const [editing, setEditing] = useState<Partial<Room> | null>(null)
  const [movingScan, setMovingScan] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const scan = useLiveQuery(() => db.scans.get('scan'))
  const underlay = useUnderlay(scan)

  if (!rooms || !fixtures || !devices) return <Page title="Pianta">{null}</Page>

  const toMeters = (e: PointerEvent) => {
    const m = wrap.current?.querySelector('svg')?.getScreenCTM()
    if (!m) return { x: 0, z: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, z: p.y }
  }

  /** La pianta con il trascinamento in corso già applicato. */
  const preview = (): { rooms: Room[]; fixtures: Fixture[]; devices: Device[] } => {
    if (!drag) return { rooms, fixtures, devices }
    const target = rooms.find((r) => r.id === drag.id)
    if (target && drag.mode === 'resize') {
      const next = { ...target, w: r2(Math.max(1, snap(target.w + delta.x, 0.25))), d: r2(Math.max(1, snap(target.d + delta.z, 0.25))) }
      return { rooms: rooms.map((r) => (r.id === drag.id ? next : r)), fixtures, devices }
    }
    if (target) {
      const x = r2(snap(target.x + delta.x, 0.25))
      const z = r2(snap(target.z + delta.z, 0.25))
      const shift = <T extends Fixture | Device>(items: T[]) => {
        const moved = new Set(inRoom(items, target, rooms).map((i) => i.id))
        return items.map((i) => (moved.has(i.id) ? { ...i, x: r2(i.x + x - target.x), z: r2(i.z + z - target.z) } : i))
      }
      return { rooms: rooms.map((r) => (r.id === drag.id ? { ...r, x, z } : r)), fixtures: shift(fixtures), devices: shift(devices) }
    }
    const nudge = <T extends Fixture | Device>(items: T[]) =>
      items.map((i) => (i.id === drag.id ? { ...i, x: r2(snap(i.x + delta.x, 0.05)), z: r2(snap(i.z + delta.z, 0.05)) } : i))
    return { rooms, fixtures: nudge(fixtures), devices: nudge(devices) }
  }
  const view = preview()

  const house = bounds(rooms)
  const middle = { x: r2(house.x + house.w / 2), z: r2(house.z + house.d / 2) }
  const scanAt = scan && { x: scan.x + (drag?.mode === 'scan' ? delta.x : 0), z: scan.z + (drag?.mode === 'scan' ? delta.z : 0) }
  /** Zona inquadrata: stanze e scansione insieme. */
  const frame = () => {
    if (!scan || !underlay.view) return house
    const t = turnedBox(underlay.view.w, underlay.view.d, scan.turn)
    const x = Math.min(house.x, scan.x - t.w / 2)
    const z = Math.min(house.z, scan.z - t.d / 2)
    return { x, z, w: Math.max(house.x + house.w, scan.x + t.w / 2) - x, d: Math.max(house.z + house.d, scan.z + t.d / 2) - z }
  }

  const start: DragStart = (id, mode, e) => {
    const p = toMeters(e)
    wrap.current?.setPointerCapture(e.pointerId)
    setDelta({ x: 0, z: 0 })
    setDrag({ id, mode: movingScan && scan ? 'scan' : mode, ...p, frame: frame() })
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const p = toMeters(e)
    setDelta({ x: p.x - drag.x, z: p.z - drag.z })
  }
  const end = async () => {
    if (!drag) return
    if (drag.mode === 'scan') {
      if (scanAt) await db.scans.update('scan', { x: r2(scanAt.x), z: r2(scanAt.z) })
      return setDrag(null)
    }
    const lost = [...view.fixtures, ...view.devices].find((i) => i.id === drag.id && !roomAt(view.rooms, i.x, i.z))
    if (lost) {
      setDrag(null)
      return toast('Gli oggetti vanno appoggiati dentro una stanza.')
    }
    await db.transaction('rw', db.rooms, db.fixtures, db.devices, async () => {
      for (const r of view.rooms) if (r !== rooms.find((o) => o.id === r.id)) await save(db.rooms, r)
      for (const f of view.fixtures) if (f !== fixtures.find((o) => o.id === f.id)) await save(db.fixtures, f)
      for (const d of view.devices) if (d !== devices.find((o) => o.id === d.id)) await save(db.devices, d)
    })
    setDrag(null)
  }

  const room = rooms.find((r) => r.id === selected)
  const fixture = fixtures.find((f) => f.id === selected)
  const device = devices.find((d) => d.id === selected)
  const bad = overlapping(view.rooms)
  const missing = (Object.keys(FIXTURES) as FixtureKind[]).filter((k) => !FIXTURES[k].path || !fixtures.some((f) => f.kind === k))

  const addFixture = async (kind: FixtureKind) => {
    const into = room ?? rooms[0]
    if (!into) return toast('Aggiungi prima una stanza.')
    // Un oggetto-funzione è unico: riusa il suo id, così due telefoni non lo duplicano.
    const id = await save(db.fixtures, { id: FIXTURES[kind].path ? `oggetto-${kind}` : uid(), kind, x: r2(into.x + into.w / 2), z: r2(into.z + into.d / 2), rot: 0 } as Fixture)
    setSelected(id)
  }

  const saveRoom = async (r: Room) => {
    if (r.w < 1 || r.d < 1) throw new Error('Ogni lato deve essere di almeno 1 metro.')
    if (r.id) return save(db.rooms, r)
    const b = bounds(rooms)
    return setSelected(await save(db.rooms, { ...r, id: undefined as unknown as string, x: b.x, z: rooms.length ? r2(b.z + b.d) : 0 }))
  }

  return (
    <Page title="Pianta" action={<a className="icon-btn" href="#/casa" aria-label="Torna alla casa"><ArrowLeft size={24} /></a>}>
      <p>Trascina stanze e oggetti per farli somigliare a casa tua. Tocca una stanza e tira il pallino blu per cambiarne la misura.</p>
      <div className="plan-wrap" ref={wrap} onPointerMove={move} onPointerUp={() => void attempt(end)} onPointerCancel={() => setDrag(null)}
        onPointerDown={(e) => { if (movingScan && scan) start('scan', 'move', e as unknown as PointerEvent<SVGElement>); else setSelected(undefined) }}>
        <PlanSvg {...view} selected={selected} bad={bad} frame={drag?.frame ?? frame()} onPick={(id) => !movingScan && setSelected(id)} onDrag={start} ghost={Boolean(underlay.view)}
          underlay={scanAt && scan && underlay.view && (
            <image href={underlay.view.url} x={-underlay.view.w / 2} y={-underlay.view.d / 2} width={underlay.view.w} height={underlay.view.d} transform={`translate(${scanAt.x} ${scanAt.z}) rotate(${-scan.turn})`} />
          )} />
      </div>
      {movingScan && scan && (
        <div className="note sec-head"><p>Stai spostando la scansione: allineala alle stanze.</p><button className="btn main" onClick={() => setMovingScan(false)}>Fatto</button></div>
      )}
      {bad.size > 0 && <p className="note bad">Le stanze con il bordo rosso si sovrappongono.</p>}

      {room && (
        <div className="sec-head">
          <div><h2>{room.name}</h2><p className="muted">{room.w.toLocaleString('it-IT')} × {room.d.toLocaleString('it-IT')} m, {area(room).toLocaleString('it-IT')} m²</p></div>
          <button className="btn" onClick={() => setEditing(room)}>Modifica</button>
        </div>
      )}
      {fixture && (
        <div className="sec-head">
          <div><h2>{FIXTURES[fixture.kind].label}</h2><p className="muted">{FIXTURES[fixture.kind].feature ? `Apre: ${FIXTURES[fixture.kind].feature}` : 'Solo arredo'}</p></div>
          <div className="actions">
            <button className="btn" onClick={() => void patch(db.fixtures, fixture.id, { rot: ((fixture.rot + 1) % 4) as Fixture['rot'] })}><RotateCw size={18} />Ruota</button>
            <button className="btn danger" onClick={() => void remove(db.fixtures, fixture.id)}>Togli</button>
          </div>
        </div>
      )}
      {device && <div><h2>{device.name}</h2><p className="muted">{DEVICE_KINDS[device.kind].label}. Si modifica dalla pagina Dispositivi.</p></div>}

      <section>
        <div className="sec-head"><h2>Aggiungi</h2><button className="btn main" onClick={() => setEditing({ kind: 'camera', w: 3, d: 3 })}>Nuova stanza</button></div>
        <p className="muted">Gli oggetti finiscono {room ? `in ${room.name.toLowerCase()}` : 'nella stanza selezionata'}. Quelli con una funzione possono stare in un punto solo.</p>
        <div className="chips">
          {missing.map((k) => <button key={k} className="chip" onClick={() => void addFixture(k)}>{FIXTURES[k].label}</button>)}
        </div>
      </section>

      {underlay.error && <p className="note bad">{underlay.error}</p>}
      <ScanPanel scan={scan} middle={middle} moving={movingScan} onMoving={setMovingScan} />

      {editing && (
        <EditSheet<Room> title={editing.id ? 'Modifica stanza' : 'Nuova stanza'} value={editing} onClose={() => setEditing(null)} onSave={saveRoom}
          onDelete={editing.id ? () => remove(db.rooms, editing.id!) : undefined}
          fields={[
            { k: 'name', label: 'Nome', type: 'text' },
            { k: 'kind', label: 'Tipo', type: 'select', options: (Object.keys(ROOM_KINDS) as RoomKind[]).map((k) => [k, ROOM_KINDS[k].label]) },
            { k: 'w', label: 'Larghezza in metri', type: 'number' },
            { k: 'd', label: 'Profondità in metri', type: 'number' },
          ]} />
      )}
    </Page>
  )
}
