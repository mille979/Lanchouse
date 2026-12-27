import { Minus, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { moneyInput, parseMoney } from '../lib/money'

// ---- Navigazione su hash: funziona anche da una semplice cartella statica --------
const subscribeHash = (l: () => void) => {
  addEventListener('hashchange', l)
  return () => removeEventListener('hashchange', l)
}
export const useRoute = () => {
  const hash = useSyncExternalStore(subscribeHash, () => location.hash)
  return (hash.replace(/^#\/?/, '') || 'casa').split('/').map(decodeURIComponent)
}
export const go = (path: string) => {
  location.hash = `/${path}`
}

export const useMedia = (query: string) =>
  useSyncExternalStore(
    (l) => {
      const m = matchMedia(query)
      m.addEventListener('change', l)
      return () => m.removeEventListener('change', l)
    },
    () => matchMedia(query).matches,
  )

// ---- Messaggi brevi ---------------------------------------------------------------
let toastText = ''
let timer = 0
const toastListeners = new Set<() => void>()
export const toast = (text: string) => {
  toastText = text
  toastListeners.forEach((l) => l())
  clearTimeout(timer)
  if (text) timer = window.setTimeout(() => toast(''), 3500)
}
export const Toast = () => {
  const text = useSyncExternalStore((l) => (toastListeners.add(l), () => toastListeners.delete(l)), () => toastText)
  return <div role="status">{text && <div className="toast">{text}</div>}</div>
}
/** Esegue un'azione e mostra l'errore invece di perderlo. */
export const attempt = async (work: () => Promise<unknown>, ok?: string) => {
  try {
    await work()
    if (ok) toast(ok)
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Qualcosa non ha funzionato. Riprova.')
  }
}

// ---- Impaginazione ------------------------------------------------------------------
export const Page = ({ title, action, tabs, children }: { title: string; action?: ReactNode; tabs?: { path: string; label: string }[]; children: ReactNode }) => {
  const path = useRoute().slice(0, 2).join('/')
  return (
    <div className="page">
      <header className="head">
        <div>
          <div className="head-row">
            <h1>{title}</h1>
            {action}
          </div>
          {tabs && (
            <nav className="seg" aria-label={title}>
              {tabs.map((t) => (
                <a key={t.path} href={`#/${t.path}`} aria-current={path === t.path ? 'page' : undefined}>{t.label}</a>
              ))}
            </nav>
          )}
        </div>
      </header>
      <main className="body">{children}</main>
    </div>
  )
}

export const Section = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section>
    <div className="sec-head"><h2>{title}</h2>{action}</div>
    {children}
  </section>
)

export const Empty = ({ text, children }: { text: string; children?: ReactNode }) => (
  <div className="empty"><p>{text}</p>{children}</div>
)

export const Stepper = ({ label, value, min, max, step = 1, format, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; format?: (n: number) => string; onChange: (n: number) => void
}) => {
  const move = (dir: number) => onChange(Math.round(Math.min(max, Math.max(min, value + dir * step)) * 100) / 100)
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label}: meno`} disabled={value <= min} onClick={() => move(-1)}><Minus size={18} /></button>
      <output>{format ? format(value) : value}</output>
      <button type="button" aria-label={`${label}: più`} disabled={value >= max} onClick={() => move(1)}><Plus size={18} /></button>
    </div>
  )
}

// ---- Finestre --------------------------------------------------------------------------
export const Sheet = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sheet">
        <div className="sec-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Chiudi" onClick={onClose}><X size={22} /></button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

type Draft = Record<string, string | boolean>
export interface FieldDef {
  k: string
  label: string
  type: 'text' | 'area' | 'money' | 'number' | 'date' | 'select' | 'check'
  options?: readonly (readonly [value: string, label: string])[]
  show?: (d: Draft) => boolean
  hint?: string
  optional?: boolean
  suggest?: string[]
  /** Il valore scelto nel menu a tendina è un numero. */
  numeric?: boolean
}

const toDraft = (fields: FieldDef[], value: object): Draft =>
  Object.fromEntries(
    fields.map((f) => {
      const v = (value as Record<string, unknown>)[f.k]
      if (f.type === 'check') return [f.k, v === true]
      if (v === undefined || v === null) return [f.k, '']
      if (f.type === 'money') return [f.k, v === 0 ? '' : moneyInput(Number(v))]
      return [f.k, f.type === 'number' ? String(v).replace('.', ',') : String(v)]
    }),
  )

/** Modulo generico: legge un record, ne restituisce i valori già convertiti. */
export function EditSheet<T extends object>({ title, value, fields, saveLabel = 'Salva', onSave, onDelete, onClose, children }: {
  title: string
  value: Partial<T>
  fields: FieldDef[]
  saveLabel?: string
  onSave: (v: T) => Promise<unknown>
  onDelete?: () => Promise<unknown>
  onClose: () => void
  children?: (draft: Draft, set: (k: string, v: string | boolean) => void) => ReactNode
}) {
  const [draft, setDraft] = useState(() => toDraft(fields, value))
  const [error, setError] = useState('')
  const [sure, setSure] = useState(false)
  const base = useId()
  const set = (k: string, v: string | boolean) => setDraft((d) => ({ ...d, [k]: v }))
  const visible = fields.filter((f) => !f.show || f.show(draft))

  const submit = async () => {
    const out: Record<string, unknown> = { ...value }
    for (const f of fields) {
      const v = draft[f.k]
      if (!visible.includes(f)) continue
      if (f.type === 'check') out[f.k] = v
      else {
        const text = String(v).trim()
        if (!text && !f.optional) return setError(`Compila «${f.label}».`)
        if (!text) out[f.k] = f.type === 'money' ? 0 : undefined
        else if (f.type === 'money' || f.type === 'number') {
          const n = f.type === 'money' ? parseMoney(text) : Number(text.replace(',', '.'))
          if (n === null || !Number.isFinite(n) || n < 0) return setError(`«${f.label}» deve essere un numero, per esempio 12,50.`)
          out[f.k] = n
        } else out[f.k] = f.numeric ? Number(text) : text
      }
    }
    try {
      await onSave(out as T)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salvataggio non riuscito.')
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
      {children?.(draft, set)}
      {visible.map((f) => {
        const id = `${base}-${f.k}`
        if (f.type === 'check')
          return (
            <label key={f.k} className="check">
              <input type="checkbox" checked={draft[f.k] === true} onChange={(e) => set(f.k, e.target.checked)} />
              <span>{f.label}</span>
            </label>
          )
        const common = { id, value: String(draft[f.k]), onChange: (e: { target: { value: string } }) => set(f.k, e.target.value) }
        return (
          <label key={f.k} className="field" htmlFor={id}>
            <span>{f.label}{f.optional && <small> (facoltativo)</small>}</span>
            {f.type === 'select' ? (
              <select {...common}>{f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            ) : f.type === 'area' ? (
              <textarea {...common} />
            ) : (
              <input {...common} type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'money' || f.type === 'number' ? 'decimal' : undefined}
                list={f.suggest ? `${id}-list` : undefined} autoComplete="off" />
            )}
            {f.suggest && <datalist id={`${id}-list`}>{f.suggest.map((s) => <option key={s} value={s} />)}</datalist>}
            {f.hint && <small>{f.hint}</small>}
          </label>
        )
      })}
      {error && <p className="note bad" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn main grow" onClick={submit}>{saveLabel}</button>
        {onDelete && (
          <button type="button" className="btn danger" onClick={() => (sure ? void attempt(onDelete).then(onClose) : setSure(true))}>
            {sure ? 'Conferma eliminazione' : 'Elimina'}
          </button>
        )}
      </div>
    </Sheet>
  )
}
