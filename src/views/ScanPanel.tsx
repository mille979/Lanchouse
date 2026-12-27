import { RotateCw, ScanLine } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '../lib/db'
import type { ScanSettings } from '../lib/types'
import { attempt, Section } from '../ui/bits'

const wrap = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180

export interface Underlay {
  url: string
  w: number
  d: number
}

/** Immagine dall'alto della scansione, rifatta quando cambia l'altezza di taglio. */
export const useUnderlay = (scan: ScanSettings | undefined): { view: Underlay | null; error: string } => {
  const [view, setView] = useState<Underlay | null>(null)
  const [error, setError] = useState('')
  const present = scan !== undefined
  const cut = scan?.cut
  useEffect(() => {
    if (!present || cut === undefined) return setView(null)
    let alive = true
    const timer = setTimeout(async () => {
      try {
        const m = await import('./scan')
        const s = await m.loadScan()
        if (alive && s) setView({ url: m.topView(s, cut), w: s.w, d: s.d })
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'La scansione non si apre.')
      }
    }, 150)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [present, cut])
  return { view, error }
}

export const ScanPanel = ({ scan, middle, moving, onMoving }: { scan: ScanSettings | undefined; middle: { x: number; z: number }; moving: boolean; onMoving: (on: boolean) => void }) => {
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const set = (p: Partial<ScanSettings>) => void db.scans.update('scan', p)
  const load = async (file: File) => {
    setBusy(true)
    await attempt(async () => {
      const { importScan } = await import('./scan')
      await importScan(file, middle)
      onMoving(true)
    }, 'Scansione caricata e raddrizzata. Ora mettila in posizione.')
    setBusy(false)
  }
  const upload = (label: string, main: boolean) => (
    <label className={`btn file-btn ${main ? 'main' : ''}`}><ScanLine size={18} />{busy ? 'Leggo la scansione…' : label}
      {/* Senza accept: iOS non riconosce sempre i .glb e li mostrerebbe non selezionabili. */}
      <input type="file" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f) }} />
    </label>
  )
  if (!scan)
    return (
      <Section title="Scansione LiDAR">
        <p>Scansiona casa con un iPhone Pro, per esempio con Polycam, ed esporta in GLTF (file .glb). La scansione diventa la mappa 3D e fa da base per ricalcare qui le stanze con le misure vere.</p>
        {upload('Carica la scansione', true)}
      </Section>
    )
  return (
    <Section title="Scansione LiDAR">
      <label className="check"><input type="checkbox" checked={scan.show} onChange={(e) => set({ show: e.target.checked })} />Usala nella mappa 3D al posto dei mobili disegnati</label>
      <label className="check"><input type="checkbox" checked={moving} onChange={(e) => onMoving(e.target.checked)} />Trascina la scansione, non le stanze</label>
      <div style={{ display: 'flex', alignItems: 'end', gap: 10 }}>
        <label className="field grow"><span>Rotazione: {scan.turn.toLocaleString('it-IT')}°</span><input type="range" min={-180} max={180} step={0.5} value={scan.turn} onChange={(e) => set({ turn: Number(e.target.value) })} /></label>
        <button className="btn" onClick={() => set({ turn: wrap(scan.turn + 90) })}><RotateCw size={18} />90°</button>
      </div>
      <label className="field"><span>Taglio a {scan.cut.toLocaleString('it-IT')} m dal pavimento</span><input type="range" min={0.4} max={3} step={0.1} value={scan.cut} onChange={(e) => set({ cut: Number(e.target.value) })} /></label>
      <div className="actions">
        {upload('Sostituisci', false)}
        <button className="btn danger" onClick={() => (sure ? void attempt(async () => { const { removeScan } = await import('./scan'); await removeScan(); setSure(false) }, 'Scansione tolta.') : setSure(true))}>{sure ? 'Conferma: togli la scansione' : 'Togli'}</button>
      </div>
      <p className="muted small">Resta solo su questo telefono: l’altro deve caricare lo stesso file.</p>
    </Section>
  )
}
