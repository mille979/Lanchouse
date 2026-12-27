import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import CameraControls from 'camera-controls'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import type { Reading } from '../lib/ha'
import { bounds, buildWalls } from '../lib/plan'
import type { Device, Fixture, Room, ScanSettings } from '../lib/types'
import { toast } from '../ui/bits'
import { Furniture, material } from './furniture'
import { ROOM_KINDS } from './meta'
import { clipAt, loadScan, type LoadedScan } from './scan'

CameraControls.install({ THREE })

export interface Pin {
  key: string
  x: number
  y: number
  z: number
  content: ReactNode
}
export interface Focus {
  x: number
  z: number
  w: number
  d: number
}

const WALL = 0.82
const FOV = 30

/** Distanza minima a cui tutta la zona sta nell'inquadratura, per una direzione data. */
const fitDistance = (dir: THREE.Vector3, box: Focus, aspect: number, margin: [number, number]) => {
  const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize()
  const up = dir.clone().cross(right)
  const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * margin[1]
  const tanH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * aspect * margin[0]
  let far = 0
  for (const sx of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) for (const y of [0, 1.2]) {
    const v = new THREE.Vector3(sx * box.w, y, sz * box.d)
    far = Math.max(far, v.dot(dir) + Math.max(Math.abs(v.dot(right)) / tanH, Math.abs(v.dot(up)) / tanV))
  }
  return far
}

const Rig = ({ focus, close, still, top }: { focus: Focus; close: boolean; still: boolean; top: number }) => {
  const { camera, gl, invalidate, size } = useThree()
  const controls = useRef<CameraControls | null>(null)
  const placed = useRef(false)

  useEffect(() => {
    const c = new CameraControls(camera as THREE.PerspectiveCamera, gl.domElement)
    c.minPolarAngle = 0.05
    c.maxPolarAngle = 1.3
    c.minDistance = 4
    c.maxDistance = 60
    c.smoothTime = 0.32
    const wake = () => invalidate()
    for (const e of ['controlstart', 'control', 'transitionstart', 'wake', 'update'] as const) c.addEventListener(e, wake)
    controls.current = c
    return () => {
      controls.current = null
      placed.current = false
      c.dispose()
    }
  }, [camera, gl, invalidate])

  useEffect(() => {
    const c = controls.current
    if (!c || !size.width || !size.height) return
    const aspect = size.width / size.height
    // In verticale la casa si guarda quasi di fronte, così riempie la larghezza.
    const dir = new THREE.Vector3().setFromSphericalCoords(1, close ? 0.72 : 0.56, aspect < 1 && !close ? 0.09 : 0.24)
    // La parte alta è coperta da titolo e stanze: si inquadra solo lo spazio libero.
    const free = Math.max(0.3, 1 - top / size.height)
    const distance = fitDistance(dir, focus, aspect, close ? [0.74, free * 0.74] : [0.93, free * 0.86])
    const up = dir.clone().cross(new THREE.Vector3(0, 1, 0).cross(dir).normalize())
    const target = new THREE.Vector3(focus.x + focus.w / 2, 0.3, focus.z + focus.d / 2)
      .addScaledVector(up, (1 - free) * distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2)))
    const eye = dir.multiplyScalar(distance).add(target)
    void c.setLookAt(eye.x, eye.y, eye.z, target.x, target.y, target.z, placed.current && !still)
    placed.current = true
    invalidate()
  }, [focus.x, focus.z, focus.w, focus.d, close, still, top, size.width, size.height, invalidate])

  // Dopo una pausa il primo delta può essere enorme: si limita per non saltare.
  useFrame((_, dt) => {
    if (controls.current?.update(Math.min(dt, 0.04))) invalidate()
  })
  return null
}

/** Porta i segnaposto HTML sopra i punti 3D a ogni fotogramma. */
const Projector = ({ pins, nodes }: { pins: Pin[]; nodes: Map<string, HTMLElement> }) => {
  const invalidate = useThree((s) => s.invalidate)
  const v = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => invalidate(), [pins, invalidate])
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld()
    for (const p of pins) {
      const el = nodes.get(p.key)
      if (!el) continue
      v.set(p.x, p.y, p.z).project(camera)
      const x = ((v.x + 1) / 2) * size.width
      const y = ((1 - v.y) / 2) * size.height
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
      el.style.visibility = v.z < 1 ? 'visible' : 'hidden'
    }
  })
  return null
}

const useNameTexture = (name: string, dark: boolean) => {
  const invalidate = useThree((s) => s.invalidate)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [])
  useEffect(() => {
    let alive = true
    const font = '650 74px "Gabarito Variable", system-ui, sans-serif'
    const draw = () => {
      const canvas = texture.image as HTMLCanvasElement
      const g = canvas.getContext('2d')
      if (!alive || !g) return
      g.clearRect(0, 0, canvas.width, canvas.height)
      g.font = font
      // Il bordo chiaro lo tiene leggibile anche sopra i mobili.
      g.lineJoin = 'round'
      g.lineWidth = 14
      g.strokeStyle = dark ? '#262048' : 'rgba(255,255,255,.75)'
      g.fillStyle = dark ? '#f4f1ff' : '#1d1a2b'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.strokeText(name, 256, 64, 490)
      g.fillText(name, 256, 64, 490)
      texture.needsUpdate = true
      invalidate()
    }
    draw()
    void document.fonts.load(font).then(draw)
    return () => void (alive = false)
  }, [name, dark, texture, invalidate])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const RoomFloor = ({ room, dark, lit, ghost, onPick }: { room: Room; dark: boolean; lit: boolean; ghost: boolean; onPick: () => void }) => {
  const texture = useNameTexture(room.name, dark)
  const color = useMemo(() => {
    const c = new THREE.Color(ROOM_KINDS[room.kind].floor)
    return dark && !lit ? c.multiplyScalar(0.55) : c
  }, [room.kind, dark, lit])
  const width = Math.min(room.w * 0.8, 2.3)
  return (
    <group position={[room.x + room.w / 2, 0, room.z + room.d / 2]}>
      <mesh position-y={-0.06} receiveShadow onClick={(e: ThreeEvent<MouseEvent>) => (e.stopPropagation(), e.delta < 8 && onPick())}>
        <boxGeometry args={[room.w, 0.12, room.d]} />
        {/* Con la scansione il pavimento disegnato sparisce ma resta toccabile. */}
        <meshStandardMaterial key={String(ghost)} color={color} roughness={0.9} transparent={ghost} opacity={ghost ? 0 : 1} depthWrite={!ghost} />
      </mesh>
      <mesh position-y={0.012} rotation-x={-Math.PI / 2} raycast={() => null} renderOrder={2}>
        <planeGeometry args={[width, width / 4]} />
        <meshBasicMaterial map={texture} transparent opacity={0.9} depthWrite={false} depthTest={false} />
      </mesh>
    </group>
  )
}

const glowTexture = (() => {
  let t: THREE.CanvasTexture | undefined
  return () => {
    if (t) return t
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const g = canvas.getContext('2d')!
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,238,150,1)')
    r.addColorStop(1, 'rgba(255,238,150,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
    return (t = new THREE.CanvasTexture(canvas))
  }
})()

/** Una luce accesa si vede: lampadina luminosa e alone sul pavimento. */
const Lamp = ({ device, reading, dark, bare }: { device: Device; reading: Reading; dark: boolean; bare: boolean }) => {
  const power = reading.on ? 0.35 + ((reading.level ?? 100) / 100) * 0.65 : 0
  return (
    <group position={[device.x, 0, device.z]}>
      {!bare && (<>
      <mesh position-y={0.55} material={material('#2c2846')}><cylinderGeometry args={[0.02, 0.02, 1.1, 10]} /></mesh>
      <mesh position-y={0.02} material={material('#2c2846')}><cylinderGeometry args={[0.13, 0.13, 0.04, 20]} /></mesh>
      <mesh position-y={1.16}>
        <sphereGeometry args={[0.16, 20, 14]} />
        <meshBasicMaterial color={reading.on ? (dark ? '#fff3c4' : '#ffc21f') : dark ? '#6b6590' : '#c9c5da'} />
      </mesh>
      </>)}
      {power > 0 && (
        <mesh position-y={0.03} rotation-x={-Math.PI / 2} raycast={() => null}>
          <planeGeometry args={[3.6, 3.6]} />
          <meshBasicMaterial map={glowTexture()} transparent opacity={power * (dark ? 0.75 : 0.95)} depthWrite={false} />
        </mesh>
      )}
    </group>
  )
}

const Scan = ({ scan, settings, dark }: { scan: LoadedScan; settings: ScanSettings; dark: boolean }) => {
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.localClippingEnabled = true
    clipAt(scan, settings.cut)
    for (const m of scan.materials) if (m.map || m.vertexColors) m.color.set(dark ? '#8a86b0' : '#ffffff')
    invalidate()
  }, [scan, settings, dark, gl, invalidate])
  return <primitive object={scan.object} position={[settings.x, 0, settings.z]} rotation-y={(settings.turn * Math.PI) / 180} />
}

/** La scansione salvata, se è attiva. Se non si apre si torna alla casa disegnata. */
const useScan = (settings: ScanSettings | undefined) => {
  const [scan, setScan] = useState<LoadedScan | null>(null)
  const wanted = settings?.show ?? false
  useEffect(() => {
    if (!wanted) return setScan(null)
    let alive = true
    loadScan().then((s) => alive && setScan(s), () => alive && toast('La scansione non si apre: mostro la casa disegnata.'))
    return () => void (alive = false)
  }, [wanted, settings?.name])
  return scan
}

export default function HouseScene({ rooms, fixtures, lamps, pins, scan: settings, focus, close, dark, still, top, onRoom, onFixture }: {
  rooms: Room[]
  fixtures: Fixture[]
  lamps: { device: Device; reading: Reading; roomId?: string }[]
  pins: Pin[]
  scan?: ScanSettings
  focus: Focus
  close: boolean
  dark: boolean
  still: boolean
  /** Altezza in pixel coperta dall'intestazione. */
  top: number
  onRoom: (id: string) => void
  onFixture: (f: Fixture) => void
}) {
  const nodes = useRef(new Map<string, HTMLElement>())
  const walls = useMemo(() => buildWalls(rooms), [rooms])
  const all = useMemo(() => bounds(rooms), [rooms])
  const lit = new Set(lamps.filter((l) => l.reading.on).map((l) => l.roomId))
  const mid: [number, number] = [all.x + all.w / 2, all.z + all.d / 2]
  const reach = Math.max(all.w, all.d)
  const scan = useScan(settings)
  const sunTarget = useMemo(() => new THREE.Object3D(), [])

  return (
    <>
      <Canvas frameloop="demand" shadows="percentage" dpr={[1, 2]} camera={{ fov: FOV, near: 0.5, far: 120, position: [0, 20, 10] }} flat
        fallback={<p>La vista 3D non è disponibile su questo dispositivo.</p>}>
        <color attach="background" args={[dark ? '#262048' : '#ffd85c']} />
        <hemisphereLight args={[dark ? '#8d8ad6' : '#ffffff', dark ? '#30285e' : '#ffe9b0', dark ? 1.3 : 1.75]} />
        <directionalLight castShadow position={[mid[0] - reach * 0.55, reach * 1.2, mid[1] + reach * 0.35]} intensity={dark ? 0.7 : 1.7} color={dark ? '#b9c2ff' : '#fff4dc'}
          target={sunTarget} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.03}
          shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-far={reach * 4} />
        <primitive object={sunTarget} position={[mid[0], 0, mid[1]]} />
        <Rig focus={focus} close={close} still={still} top={top} />
        {/* Piano d'appoggio: raccoglie l'ombra della casa. */}
        <mesh rotation-x={-Math.PI / 2} position={[mid[0], -0.125, mid[1]]} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <shadowMaterial opacity={dark ? 0.35 : 0.2} color={dark ? '#0c0820' : '#8a5a00'} />
        </mesh>
        {rooms.map((r) => <RoomFloor key={r.id} room={r} dark={dark} lit={lit.has(r.id)} ghost={scan !== null} onPick={() => onRoom(r.id)} />)}
        {scan && settings && <Scan scan={scan} settings={settings} dark={dark} />}
        {!scan && walls.map((w) => {
          const len = w.to - w.from + 0.1
          const h = w.low ? 0.4 : WALL
          const at = (w.from + w.to) / 2
          return (
            <mesh key={`${w.axis}${w.at}${w.from}`} castShadow receiveShadow material={material(dark ? '#8f89b8' : '#ffffff')} raycast={() => null}
              position={w.axis === 'x' ? [at, h / 2, w.at] : [w.at, h / 2, at]}>
              <boxGeometry args={w.axis === 'x' ? [len, h, 0.1] : [0.1, h, len]} />
            </mesh>
          )
        })}
        {!scan && fixtures.map((f) => <Furniture key={f.id} item={f} onPick={(e) => (e.stopPropagation(), e.delta < 8 && onFixture(f))} />)}
        {lamps.map((l) => <Lamp key={l.device.id} device={l.device} reading={l.reading} dark={dark} bare={scan !== null} />)}
        <Projector pins={pins} nodes={nodes.current} />
      </Canvas>
      {pins.map((p) => (
        <div key={p.key} ref={(el) => void (el ? nodes.current.set(p.key, el) : nodes.current.delete(p.key))} style={{ position: 'absolute', left: 0, top: 0, visibility: 'hidden' }}>
          {p.content}
        </div>
      ))}
    </>
  )
}
