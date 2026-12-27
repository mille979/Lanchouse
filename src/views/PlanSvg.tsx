import type { PointerEvent, ReactNode } from 'react'
import { bounds } from '../lib/plan'
import type { Device, Fixture, Room } from '../lib/types'
import { FOOTPRINT } from './parts'
import { DEVICE_KINDS, FIXTURES, ROOM_KINDS } from './meta'

export type DragStart = (id: string, mode: 'move' | 'resize', e: PointerEvent<SVGElement>) => void

/** Pianta 2D: usata dall'editor e come ripiego quando il 3D non è disponibile. */
export const PlanSvg = ({ rooms, fixtures, devices, selected, bad, frame, underlay, ghost, onPick, onDrag }: {
  rooms: Room[]
  fixtures: Fixture[]
  devices: Device[]
  selected?: string
  bad?: Set<string>
  frame?: { x: number; z: number; w: number; d: number }
  /** Sfondo da ricalcare, per esempio la scansione vista dall'alto. */
  underlay?: ReactNode
  /** Stanze in trasparenza, per vedere lo sfondo. */
  ghost?: boolean
  onPick: (id: string) => void
  onDrag?: DragStart
}) => {
  const b = frame ?? bounds(rooms)
  const down = (id: string, mode: 'move' | 'resize' = 'move') => (e: PointerEvent<SVGElement>) => {
    e.stopPropagation()
    onPick(id)
    onDrag?.(id, mode, e)
  }
  return (
    <svg viewBox={`${b.x - 0.6} ${b.z - 0.6} ${b.w + 1.2} ${b.d + 1.2}`} role="group" aria-label="Pianta della casa" style={{ width: '100%', height: '100%' }}>
      {underlay}
      {rooms.map((r) => (
        <g key={r.id}>
          <rect className={onDrag ? 'grab' : ''} x={r.x} y={r.z} width={r.w} height={r.d} rx={0.06} fill={ROOM_KINDS[r.kind].floor} fillOpacity={ghost ? 0.35 : 1} stroke={bad?.has(r.id) ? '#b81d36' : r.id === selected ? '#2b46e5' : '#ffffff'}
            strokeWidth={r.id === selected || bad?.has(r.id) ? 0.14 : 0.1} role="button" tabIndex={0} aria-label={`${r.name}, ${r.w} per ${r.d} metri`} onPointerDown={down(r.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(r.id))} />
          <text x={r.x + r.w / 2} y={r.z + r.d / 2 + 0.12} textAnchor="middle" fontSize={Math.min(0.4, r.w / (r.name.length * 0.6))}>{r.name}</text>
        </g>
      ))}
      {fixtures.map((f) => {
        const [w, d] = f.rot % 2 ? [...FOOTPRINT[f.kind]].reverse() : FOOTPRINT[f.kind]
        const { Icon, path, feature, label } = FIXTURES[f.kind]
        const on = f.id === selected
        return (
          <g key={f.id} transform={`translate(${f.x} ${f.z})`} className={onDrag ? 'grab' : ''} role="button" tabIndex={0} aria-label={feature ?? label} onPointerDown={down(f.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(f.id))}>
            <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={0.08} fill={path ? '#fff' : 'rgb(255 255 255 / .5)'} stroke={on ? '#2b46e5' : '#1d1a2b'} strokeWidth={on ? 0.09 : 0.03} />
            {path && <Icon x={-0.2} y={-0.2} width={0.4} height={0.4} color="#1d1a2b" />}
            <circle r={0.42} fill="transparent" />
          </g>
        )
      })}
      {devices.map((v) => {
        const { Icon } = DEVICE_KINDS[v.kind]
        return (
          <g key={v.id} transform={`translate(${v.x} ${v.z})`} className="grab" role="button" tabIndex={0} aria-label={v.name} onPointerDown={down(v.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(v.id))}>
            <circle r={0.27} fill="#2b46e5" stroke={v.id === selected ? '#1d1a2b' : '#fff'} strokeWidth={0.06} />
            <Icon x={-0.16} y={-0.16} width={0.32} height={0.32} color="#fff" />
          </g>
        )
      })}
      {onDrag && rooms.filter((r) => r.id === selected).map((r) => (
        <g key="handle" transform={`translate(${r.x + r.w} ${r.z + r.d})`} style={{ cursor: 'nwse-resize' }} onPointerDown={down(r.id, 'resize')}>
          <circle r={0.45} fill="transparent" />
          <circle r={0.22} fill="#2b46e5" stroke="#fff" strokeWidth={0.06} />
        </g>
      ))}
    </svg>
  )
}
