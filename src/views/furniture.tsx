import type { ThreeEvent } from '@react-three/fiber'
import { useMemo } from 'react'
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial, SphereGeometry, type BufferGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Fixture } from '../lib/types'
import { PARTS, type Part } from './parts'

// Geometrie e materiali condivisi: la scena resta leggera anche su telefono.
const geometries = new Map<string, BufferGeometry>()
const materials = new Map<string, MeshStandardMaterial>()
const cached = <T,>(map: Map<string, T>, key: string, make: () => T): T => {
  let v = map.get(key)
  if (v === undefined) map.set(key, (v = make()))
  return v
}
export const material = (color: string) => cached(materials, color, () => new MeshStandardMaterial({ color, roughness: 0.82 }))

const build = (p: Part): { geometry: BufferGeometry; y: number; color: string } => {
  const key = p.join()
  if (p[0] === 'box') {
    const [, , y, , w, h, d, color, round] = p
    return { y: y + h / 2, color, geometry: cached(geometries, key, () => (round ? new RoundedBoxGeometry(w, h, d, 2, Math.min(round, h / 2.1, w / 2.1, d / 2.1)) : new BoxGeometry(w, h, d))) }
  }
  if (p[0] === 'cyl') {
    const [, , y, , radius, h, color, top] = p
    return { y: y + h / 2, color, geometry: cached(geometries, key, () => new CylinderGeometry(top ?? radius, radius, h, 28)) }
  }
  return { y: p[2], color: p[5], geometry: cached(geometries, key, () => new SphereGeometry(p[4], 24, 16)) }
}

export const Furniture = ({ item, onPick }: { item: Fixture; onPick: (e: ThreeEvent<MouseEvent>) => void }) => {
  const parts = useMemo(() => PARTS[item.kind].map((p) => ({ x: p[1], z: p[3], ...build(p) })), [item.kind])
  return (
    <group position={[item.x, 0, item.z]} rotation-y={(item.rot * Math.PI) / 2} onClick={onPick}>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={material(p.color)} position={[p.x, p.y, p.z]} castShadow receiveShadow />
      ))}
    </group>
  )
}
