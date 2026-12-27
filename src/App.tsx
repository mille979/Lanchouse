import { CalendarCheck2, ChefHat, House, Lightbulb, Wallet } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { syncShopping } from './lib/actions'
import { diffDays, today } from './lib/dates'
import { db, useRows, useSettings } from './lib/db'
import { resumeHa } from './lib/ha'
import { initHouse } from './lib/seed'
import { attempt, Toast, useRoute } from './ui/bits'
import { Casa } from './views/Casa'

const Cucina = lazy(() => import('./views/Cucina').then((m) => ({ default: m.Cucina })))
const Conti = lazy(() => import('./views/Conti').then((m) => ({ default: m.Conti })))
const DaFare = lazy(() => import('./views/DaFare').then((m) => ({ default: m.DaFare })))
const Dispositivi = lazy(() => import('./views/Dispositivi').then((m) => ({ default: m.Dispositivi })))
const Impostazioni = lazy(() => import('./views/Impostazioni').then((m) => ({ default: m.Impostazioni })))
const PlanEditor = lazy(() => import('./views/PlanEditor').then((m) => ({ default: m.PlanEditor })))

const NAV = [
  { path: 'casa', label: 'Casa', Icon: House }, { path: 'cucina', label: 'Cucina', Icon: ChefHat }, { path: 'conti', label: 'Conti', Icon: Wallet },
  { path: 'dafare', label: 'Da fare', Icon: CalendarCheck2 }, { path: 'dispositivi', label: 'Dispositivi', Icon: Lightbulb },
]
const HOME = { cucina: 'cucina/lista', conti: 'conti/scadenze', dafare: 'dafare/faccende' } as Record<string, string>

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="boundary"><h1>Qualcosa si è inceppato</h1><p>I dati sono al sicuro su questo dispositivo.</p>
        <button className="btn main" onClick={() => { location.hash = '#/casa'; location.reload() }}>Ricarica</button></div>
    )
  }
}

const Welcome = () => {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const start = (demo: boolean) => attempt(async () => {
    await initHouse(a, b, demo)
    await syncShopping()
    // Chiede al browser di non cancellare i dati quando manca spazio.
    await navigator.storage?.persist?.()
  })
  return (
    <div className="welcome">
      <form onSubmit={(e) => (e.preventDefault(), void start(false))}>
        <img src="./icon.svg" alt="" />
        <h1>Lanchouse</h1>
        <p>Spesa, bollette, faccende, lavori e domotica, disposti nella pianta di casa vostra.</p>
        <div className="two">
          <label className="field"><span>Il tuo nome</span><input value={a} onChange={(e) => setA(e.target.value)} autoComplete="given-name" /></label>
          <label className="field"><span>Chi vive con te</span><input value={b} onChange={(e) => setB(e.target.value)} autoComplete="off" /></label>
        </div>
        <button className="btn main">Comincia</button>
        <button type="button" className="btn" onClick={() => void start(true)}>Prova con dati di esempio</button>
      </form>
    </div>
  )
}

/** Numero sull'icona dell'app: scadenze in ritardo e faccende di oggi. */
const useBadge = () => {
  const bills = useRows(db.bills)
  const chores = useRows(db.chores)
  const n = (bills ?? []).filter((b) => !b.paidAt && diffDays(b.due, today()) <= 0).length + (chores ?? []).filter((c) => diffDays(c.nextDue, today()) <= 0).length
  useEffect(() => {
    void navigator.setAppBadge?.(n).catch(() => undefined)
  }, [n])
}

export const App = () => {
  const [view] = useRoute()
  const settings = useSettings()
  useBadge()
  useEffect(() => void resumeHa(), [])
  if (settings === undefined) return null
  if (settings === null) return <><Welcome /><Toast /></>
  const active = view === 'pianta' || view === 'impostazioni' ? 'casa' : view
  return (
    <div className="app">
      <Boundary>
        <Suspense fallback={<div />}>
          {view === 'cucina' ? <Cucina /> : view === 'conti' ? <Conti /> : view === 'dafare' ? <DaFare /> : view === 'dispositivi' ? <Dispositivi /> : view === 'impostazioni' ? <Impostazioni /> : view === 'pianta' ? <PlanEditor /> : <Casa />}
        </Suspense>
      </Boundary>
      <nav className="nav" aria-label="Sezioni">
        {NAV.map(({ path, label, Icon }) => <a key={path} href={`#/${HOME[path] ?? path}`} aria-current={active === path ? 'page' : undefined}><Icon size={23} />{label}</a>)}
      </nav>
      <Toast />
    </div>
  )
}
