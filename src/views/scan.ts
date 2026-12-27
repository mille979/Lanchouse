import * as THREE from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import dracoJs from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { db } from '../lib/db'
import { measureScan } from '../lib/scanGeometry'
import type { ScanSettings } from '../lib/types'

export interface LoadedScan {
  /** Centrata sull'origine, pavimento a quota zero, muri non ancora raddrizzati. */
  object: THREE.Group
  w: number
  d: number
  h: number
  wallAngle: number
  materials: (THREE.MeshBasicMaterial | THREE.MeshLambertMaterial)[]
}

const MAX_TEXTURE = 2048
/** Le scansioni arrivano con texture enormi: ridotte, non esauriscono la memoria del telefono. */
const shrink = (t: THREE.Texture) => {
  const img = t.image as ImageBitmap | undefined
  if (!img?.width || Math.max(img.width, img.height) <= MAX_TEXTURE) return
  const scale = MAX_TEXTURE / Math.max(img.width, img.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close?.()
  t.image = canvas
  t.needsUpdate = true
}

const triangles = (meshes: THREE.Mesh[], limit = 250_000) => {
  const count = (m: THREE.Mesh) => Math.floor((m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3)
  const total = meshes.reduce((s, m) => s + count(m), 0)
  const step = Math.max(1, Math.ceil(total / limit))
  const out: number[] = []
  const v = new THREE.Vector3()
  for (const m of meshes) {
    const { index, attributes } = m.geometry
    for (let t = 0; t < count(m); t += step)
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(attributes.position, index ? index.getX(t * 3 + k) : t * 3 + k).applyMatrix4(m.matrixWorld)
        out.push(v.x, v.y, v.z)
      }
  }
  return new Float32Array(out)
}

export const parseScan = async (data: ArrayBuffer): Promise<LoadedScan> => {
  const draco = new DRACOLoader().setDecoderPath({ js: dracoJs, wasm: dracoWasm })
  try {
    const { scene } = await new GLTFLoader().setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder).parseAsync(data.slice(0), '')
    scene.updateMatrixWorld(true)
    const meshes: THREE.Mesh[] = []
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o)
    })
    if (!meshes.length) throw new Error('Il file non contiene una superficie. Esporta la scansione come mesh, non come nuvola di punti.')
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    if (Math.max(size.x, size.z) > 80 || Math.max(size.x, size.z) < 1)
      throw new Error(`La scansione misura ${size.x.toFixed(1)} × ${size.z.toFixed(1)} metri: non sembra una casa. Esportala in metri.`)
    const { wallAngle, floor } = measureScan(triangles(meshes), box.min.y, box.max.y)

    const materials: LoadedScan['materials'] = []
    for (const m of meshes) {
      const convert = (old: THREE.Material) => {
        const src = old as THREE.MeshStandardMaterial
        if (src.map) shrink(src.map)
        // La luce è già nelle foto della scansione: basta mostrarle. Senza colori serve l'ombreggiatura.
        const vertexColors = Boolean(m.geometry.attributes.color)
        const baked = Boolean(src.map) || vertexColors
        if (!baked && !m.geometry.attributes.normal) m.geometry.computeVertexNormals()
        const next = baked ? new THREE.MeshBasicMaterial({ map: src.map, vertexColors }) : new THREE.MeshLambertMaterial({ color: src.color ?? '#ffffff' })
        old.dispose()
        materials.push(next)
        return next
      }
      m.material = Array.isArray(m.material) ? m.material.map(convert) : convert(m.material)
      // Toccare la casa seleziona la stanza, non uno dei milioni di triangoli.
      m.raycast = () => undefined
    }
    const center = box.getCenter(new THREE.Vector3())
    scene.position.sub(new THREE.Vector3(center.x, floor, center.z))
    const object = new THREE.Group()
    object.add(scene)
    return { object, w: size.x, d: size.z, h: box.max.y - floor, wallAngle, materials }
  } finally {
    draco.dispose()
  }
}

let cache: { data: ArrayBuffer; scan: Promise<LoadedScan> } | null = null
let cachedSize = -1
/** Legge la scansione salvata una volta sola, per la mappa e per l'editor. */
export const loadScan = async (): Promise<LoadedScan | null> => {
  const file = await db.files.get('scan')
  if (!file) return (cache = null)
  if (!cache || cachedSize !== file.data.byteLength) {
    cachedSize = file.data.byteLength
    cache = { data: file.data, scan: parseScan(file.data) }
  }
  return cache.scan
}

export const importScan = async (file: File, middle: { x: number; z: number }): Promise<ScanSettings> => {
  const data = await file.arrayBuffer()
  if (new TextDecoder().decode(data.slice(0, 4)) !== 'glTF') throw new Error('Serve un file .glb. In Polycam scegli Esporta, poi GLTF.')
  const scan = await parseScan(data)
  await db.files.put({ id: 'scan', mime: 'model/gltf-binary', data })
  cache = null
  const settings: ScanSettings = { id: 'scan', name: file.name.replace(/\.glb$/i, ''), ...middle, turn: Math.round(scan.wallAngle * 10) / 10, cut: 1.5, show: true }
  await db.scans.put(settings)
  return settings
}

export const removeScan = async () => {
  cache = null
  await db.files.delete('scan')
  await db.scans.delete('scan')
}

export const clipAt = (scan: LoadedScan, cut: number) => {
  for (const m of scan.materials) m.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cut)]
}

/** Foto dall'alto della scansione, tagliata all'altezza scelta: è la base da ricalcare nell'editor. */
export const topView = (scan: LoadedScan, cut: number): string => {
  const longest = 1100
  const scale = longest / Math.max(scan.w, scan.d)
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  try {
    renderer.setSize(Math.round(scan.w * scale), Math.round(scan.d * scale), false)
    renderer.localClippingEnabled = true
    const camera = new THREE.OrthographicCamera(-scan.w / 2, scan.w / 2, scan.d / 2, -scan.d / 2, 0.1, 100)
    camera.up.set(0, 0, -1)
    camera.position.set(0, 50, 0)
    camera.lookAt(0, 0, 0)
    // La copia condivide geometrie e materiali: l'oggetto nella mappa 3D non si sposta.
    const scene = new THREE.Scene()
    scene.add(scan.object.clone(), new THREE.HemisphereLight('#ffffff', '#cccccc', 3))
    clipAt(scan, cut)
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/png')
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
