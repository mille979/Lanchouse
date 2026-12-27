import type { Fixture, Device, Room } from './types'

/** Geometria della pianta: muri unici fra stanze confinanti, varchi, sovrapposizioni. */
export interface Wall {
  axis: 'x' | 'z' // direzione in cui corre il muro
  at: number // coordinata fissa sull'altro asse
  from: number
  to: number
  low: boolean // parapetto di balconi e terrazzi
}

type Span = [number, number]
const r2 = (n: number) => Math.round(n * 100) / 100

export const union = (spans: Span[]): Span[] => {
  const out: Span[] = []
  for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1)
    if (last && a <= last[1] + 0.001) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

export const subtract = (spans: Span[], holes: Span[]): Span[] => {
  let out = spans
  for (const [ha, hb] of holes)
    out = out.flatMap(([a, b]): Span[] => {
      if (hb <= a || ha >= b) return [[a, b]]
      return ([[a, ha], [hb, b]] as Span[]).filter(([p, q]) => q - p > 0.001)
    })
  return out
}

const edges = (r: Room) => [
  { axis: 'x' as const, at: r2(r.z), span: [r.x, r.x + r.w] as Span },
  { axis: 'x' as const, at: r2(r.z + r.d), span: [r.x, r.x + r.w] as Span },
  { axis: 'z' as const, at: r2(r.x), span: [r.z, r.z + r.d] as Span },
  { axis: 'z' as const, at: r2(r.x + r.w), span: [r.z, r.z + r.d] as Span },
]

const DOOR = 0.9
const social = new Set(['cucina', 'soggiorno', 'corridoio', 'esterno'])

/** Un varco dove ha senso passare: dal corridoio ovunque, e fra le zone giorno. */
export const hasDoor = (a: Room, b: Room) =>
  (a.kind === 'corridoio') !== (b.kind === 'corridoio')
    ? a.kind !== 'esterno' && b.kind !== 'esterno'
    : social.has(a.kind) && social.has(b.kind)

export const buildWalls = (rooms: Room[]): Wall[] => {
  const lines = new Map<string, { axis: 'x' | 'z'; at: number; indoor: Span[]; outdoor: Span[]; doors: Span[] }>()
  const all = rooms.flatMap((room) => edges(room).map((e) => ({ ...e, room })))
  for (const e of all) {
    const key = `${e.axis}${e.at}`
    const line = lines.get(key) ?? { axis: e.axis, at: e.at, indoor: [], outdoor: [], doors: [] }
    lines.set(key, line)
    ;(e.room.kind === 'esterno' ? line.outdoor : line.indoor).push([...e.span])
  }
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i]
      const b = all[j]
      if (a.room === b.room || a.axis !== b.axis || a.at !== b.at || !hasDoor(a.room, b.room)) continue
      const from = Math.max(a.span[0], b.span[0])
      const to = Math.min(a.span[1], b.span[1])
      if (to - from < DOOR + 0.2) continue
      const mid = (from + to) / 2
      lines.get(`${a.axis}${a.at}`)!.doors.push([mid - DOOR / 2, mid + DOOR / 2])
    }
  return [...lines.values()].flatMap(({ axis, at, indoor, outdoor, doors }) => {
    const solid = union(indoor)
    return [
      ...subtract(solid, doors).map(([from, to]) => ({ axis, at, from, to, low: false })),
      ...subtract(union(outdoor), [...solid, ...doors]).map(([from, to]) => ({ axis, at, from, to, low: true })),
    ]
  })
}

export const roomAt = (rooms: Room[], x: number, z: number) =>
  rooms.find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d)

export const overlapping = (rooms: Room[]): Set<string> => {
  const bad = new Set<string>()
  for (const a of rooms)
    for (const b of rooms)
      if (a.id < b.id && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.02 && Math.min(a.z + a.d, b.z + b.d) - Math.max(a.z, b.z) > 0.02)
        bad.add(a.id).add(b.id)
  return bad
}

export const bounds = (rooms: Room[]) => {
  if (!rooms.length) return { x: 0, z: 0, w: 8, d: 8 }
  const x = Math.min(...rooms.map((r) => r.x))
  const z = Math.min(...rooms.map((r) => r.z))
  return { x, z, w: Math.max(...rooms.map((r) => r.x + r.w)) - x, d: Math.max(...rooms.map((r) => r.z + r.d)) - z }
}

export const inRoom = <T extends Fixture | Device>(items: T[], room: Room, rooms: Room[]) =>
  items.filter((i) => roomAt(rooms, i.x, i.z)?.id === room.id)

export const area = (r: Room) => Math.round(r.w * r.d * 10) / 10
