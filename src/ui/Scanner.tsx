import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill'
import { Camera, ImageUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { Sheet } from './bits'

// Il lettore gira nel telefono: il modulo viene dall'app stessa, non da un sito esterno.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })

/** Legge codici dalla fotocamera o da una foto. `onCode` restituisce un errore se il codice non va bene. */
export default function Scanner({ title, formats, hint, onCode, onClose }: {
  title: string
  formats: ('qr_code' | 'ean_13' | 'ean_8')[]
  hint: string
  onCode: (text: string) => string | null
  onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [message, setMessage] = useState('')
  const [live, setLive] = useState(false)
  const handler = useRef(onCode)
  handler.current = onCode
  const detector = useRef<BarcodeDetector | null>(null)
  detector.current ??= new BarcodeDetector({ formats })

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer = 0
    let stopped = false
    const loop = async () => {
      if (stopped) return
      const v = video.current
      if (v && v.readyState >= 2) {
        const [found] = await detector.current!.detect(v).catch(() => [])
        if (stopped) return
        if (found) {
          const problem = handler.current(found.rawValue)
          if (problem === null) return
          setMessage(problem)
        }
      }
      timer = window.setTimeout(loop, 200)
    }
    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
        if (stopped) return stream.getTracks().forEach((t) => t.stop())
        const v = video.current
        if (!v) return
        v.srcObject = stream
        await v.play()
        setLive(true)
        void loop()
      } catch {
        if (!stopped) setMessage('La fotocamera non è disponibile. Puoi scegliere una foto del codice.')
      }
    }
    void start()
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  const fromFile = async (file?: File) => {
    if (!file) return
    try {
      const [found] = await detector.current!.detect(await createImageBitmap(file))
      const problem = found ? handler.current(found.rawValue) : 'Nella foto non trovo nessun codice. Prova più da vicino e con più luce.'
      if (problem !== null) setMessage(problem)
    } catch {
      setMessage('Questa immagine non si apre.')
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="muted">{hint}</p>
      <div className="scan-view" hidden={!live}><video ref={video} playsInline muted /></div>
      {!live && !message && <p><Camera size={18} /> Apro la fotocamera…</p>}
      {message && <p className="note" role="alert">{message}</p>}
      <label className="btn wide" style={{ position: 'relative' }}>
        <ImageUp size={18} />Scegli una foto
        <input type="file" accept="image/*" style={{ position: 'absolute', inset: 0, opacity: 0 }} onChange={(e) => void fromFile(e.target.files?.[0])} />
      </label>
    </Sheet>
  )
}
