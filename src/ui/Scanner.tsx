import { Camera, ImageUp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Sheet } from './bits'
import { readCode } from './codes'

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
  const wanted = useRef(formats)

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer = 0
    let stopped = false
    const loop = async () => {
      if (stopped) return
      const v = video.current
      if (v && v.readyState >= 2) {
        const found = await readCode(v, wanted.current).catch(() => undefined)
        if (stopped) return
        if (found) {
          const problem = handler.current(found)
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
      const found = await readCode(await createImageBitmap(file), wanted.current)
      const problem = found ? handler.current(found) : 'Nella foto non trovo nessun codice. Prova più da vicino e con più luce.'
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
