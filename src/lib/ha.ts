import {
  callService, createConnection, createLongLivedTokenAuth, ERR_CANNOT_CONNECT, ERR_INVALID_AUTH, getAuth, getEntityStatesStore,
  type AuthData, type Connection,
} from 'home-assistant-js-websocket'
import { useSyncExternalStore } from 'react'
import { db } from './db'
import type { Device, DeviceKind } from './types'

/** Lo stato che ci serve di un'entità di Home Assistant. */
export interface HaEntity {
  entity_id: string
  state: string
  attributes: Record<string, unknown>
}

interface HaState {
  status: 'spento' | 'collegamento' | 'collegato' | 'errore'
  error?: string
  url?: string
  entities: Record<string, HaEntity>
  /** Nome dell'area di Home Assistant per ogni entità. */
  areas: Record<string, string>
}

let state: HaState = { status: 'spento', entities: {}, areas: {} }
let connection: Connection | null = null
const listeners = new Set<() => void>()
const set = (next: Partial<HaState>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
export const useHa = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state)

const explain = (err: unknown, url: string) => {
  if (err === ERR_INVALID_AUTH) return 'Home Assistant ha rifiutato l’accesso: rifai il login o crea un nuovo token.'
  if (location.protocol === 'https:' && url.startsWith('http:'))
    return 'Questa app è su https e Home Assistant su http: il browser blocca il collegamento. Serve un indirizzo https per Home Assistant.'
  if (err === ERR_CANNOT_CONNECT) return 'Home Assistant non risponde a questo indirizzo.'
  return 'Collegamento non riuscito.'
}

const loadAreas = async (conn: Connection) => {
  try {
    const [areas, devices, entities] = await Promise.all([
      conn.sendMessagePromise<{ area_id: string; name: string }[]>({ type: 'config/area_registry/list' }),
      conn.sendMessagePromise<{ id: string; area_id: string | null }[]>({ type: 'config/device_registry/list' }),
      conn.sendMessagePromise<{ entity_id: string; area_id: string | null; device_id: string | null }[]>({ type: 'config/entity_registry/list' }),
    ])
    const names = new Map(areas.map((a) => [a.area_id, a.name]))
    const ofDevice = new Map(devices.map((d) => [d.id, d.area_id]))
    const out: Record<string, string> = {}
    for (const e of entities) {
      const name = names.get(e.area_id ?? ofDevice.get(e.device_id ?? '') ?? '')
      if (name) out[e.entity_id] = name
    }
    set({ areas: out })
  } catch {
    // Senza le aree si sceglie la stanza a mano: non è un errore bloccante.
  }
}

const open = async (makeAuth: () => Promise<Parameters<typeof createConnection>[0]>, url: string) => {
  closeHa()
  set({ status: 'collegamento', url, error: undefined })
  try {
    const conn = await createConnection(await makeAuth())
    connection = conn
    conn.addEventListener('disconnected', () => set({ status: 'collegamento' }))
    conn.addEventListener('ready', () => set({ status: 'collegato' }))
    conn.addEventListener('reconnect-error', () => set({ status: 'errore', error: 'Accesso scaduto: collega di nuovo Home Assistant.' }))
    getEntityStatesStore(conn, { batchUpdates: true }).subscribe((states) =>
      set({ entities: Object.fromEntries(states) as unknown as Record<string, HaEntity> }),
    )
    set({ status: 'collegato' })
    void loadAreas(conn)
    return true
  } catch (err) {
    set({ status: 'errore', error: explain(err, url) })
    return false
  }
}

export const closeHa = () => {
  connection?.close()
  connection = null
  set({ status: 'spento', entities: {}, areas: {}, error: undefined })
}

export const cleanUrl = (url: string) => {
  const t = url.trim().replace(/\/+$/, '')
  return /^https?:\/\//.test(t) ? t : `http://${t}`
}

export const connectWithToken = async (rawUrl: string, token: string) => {
  const url = cleanUrl(rawUrl)
  const ok = await open(async () => ({ auth: createLongLivedTokenAuth(url, token.trim()), setupRetry: 0 }), url)
  if (ok) await db.secrets.put({ id: 'ha', mode: 'token', url, token: token.trim() })
  return ok
}

const oauth = (url: string) => async () => ({
  auth: await getAuth({
    hassUrl: url,
    redirectUrl: `${location.origin}${location.pathname}`,
    saveTokens: (data) => void (data ? db.secrets.put({ id: 'ha', mode: 'oauth', url, oauth: data }) : db.secrets.delete('ha')),
    loadTokens: async () => ((await db.secrets.get('ha'))?.oauth as AuthData | undefined) ?? null,
  }),
  setupRetry: 0,
})

/** Porta alla pagina di login di Home Assistant; si torna qui con ?auth_callback=1. */
export const loginWithHa = async (rawUrl: string) => {
  const url = cleanUrl(rawUrl)
  await db.secrets.delete('ha')
  await open(oauth(url), url)
}

/** All'avvio: completa un login in corso o riapre il collegamento salvato. */
export const resumeHa = async () => {
  const query = new URLSearchParams(location.search)
  if (query.has('auth_callback')) {
    // L'indirizzo viaggia nel parametro state creato da getAuth.
    let url = ''
    try {
      url = (JSON.parse(atob(query.get('state') ?? '')) as { hassUrl?: string }).hassUrl ?? ''
    } catch {
      // Stato illeggibile: se ne occupa getAuth.
    }
    await open(oauth(url), url)
    history.replaceState(null, '', `${location.pathname}#/dispositivi`)
    dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  const saved = await db.secrets.get('ha')
  if (!saved) return
  await open(saved.mode === 'token' ? async () => ({ auth: createLongLivedTokenAuth(saved.url, saved.token ?? ''), setupRetry: 0 }) : oauth(saved.url), saved.url)
}

export const forgetHa = async () => {
  closeHa()
  await db.secrets.delete('ha')
}

// ---- Dispositivi: un'unica vista per quelli reali e quelli di esempio -------------
const DOMAINS: Record<string, DeviceKind> = {
  light: 'luce', switch: 'presa', climate: 'clima', cover: 'tapparella', lock: 'serratura', sensor: 'sensore',
  binary_sensor: 'sensore', media_player: 'media', vacuum: 'robot',
}
export const kindOf = (entityId: string): DeviceKind | undefined => DOMAINS[entityId.split('.')[0]]

export interface Reading {
  available: boolean
  /** Acceso, aperto, sbloccato, in funzione. */
  on: boolean
  text: string
  level?: number
  target?: number
  current?: number
}

const words: Record<DeviceKind, [on: string, off: string]> = {
  luce: ['Accesa', 'Spenta'], presa: ['Accesa', 'Spenta'], clima: ['Acceso', 'Spento'], tapparella: ['Aperta', 'Chiusa'],
  serratura: ['Aperta', 'Chiusa a chiave'], sensore: ['Attivo', 'A riposo'], media: ['In riproduzione', 'Fermo'], robot: ['Sta pulendo', 'Alla base'],
}
const numeric = (v: unknown) => (typeof v === 'number' ? v : undefined)
const degrees = (n?: number) => (n === undefined ? '' : `${n.toLocaleString('it-IT', { maximumFractionDigits: 1 })}°`)

export const readDevice = (d: Device, entities: Record<string, HaEntity>): Reading => {
  if (d.source === 'demo') {
    const s = d.sim ?? { on: false }
    const text = d.kind === 'sensore' ? (s.text ?? '') : d.kind === 'clima' && s.on ? `${degrees(s.current)}, obiettivo ${degrees(s.target)}` : words[d.kind][s.on ? 0 : 1]
    return { available: true, ...s, text }
  }
  const e = d.entityId ? entities[d.entityId] : undefined
  if (!e || e.state === 'unavailable' || e.state === 'unknown') return { available: false, on: false, text: 'Non raggiungibile' }
  const a = e.attributes
  switch (d.kind) {
    case 'luce': {
      const on = e.state === 'on'
      const b = numeric(a.brightness)
      return { available: true, on, text: words.luce[on ? 0 : 1], ...(b !== undefined && { level: Math.round((b / 255) * 100) }) }
    }
    case 'clima': {
      const on = e.state !== 'off'
      const current = numeric(a.current_temperature)
      const target = numeric(a.temperature)
      return { available: true, on, current, target, text: on ? [degrees(current), target !== undefined && `obiettivo ${degrees(target)}`].filter(Boolean).join(', ') : `Spento${current === undefined ? '' : `, ${degrees(current)}`}` }
    }
    case 'sensore': {
      const binary = e.entity_id.startsWith('binary_sensor.')
      const unit = typeof a.unit_of_measurement === 'string' ? ` ${a.unit_of_measurement}` : ''
      return { available: true, on: e.state === 'on', text: binary ? words.sensore[e.state === 'on' ? 0 : 1] : `${e.state.replace('.', ',')}${unit}` }
    }
    default: {
      const on = { presa: ['on'], tapparella: ['open', 'opening'], serratura: ['unlocked', 'unlocking', 'open'], media: ['playing'], robot: ['cleaning', 'returning'] }[d.kind].includes(e.state)
      return { available: true, on, text: words[d.kind][on ? 0 : 1] }
    }
  }
}

export type Command = { type: 'power'; on: boolean } | { type: 'level'; value: number } | { type: 'target'; value: number }

const services: Record<Exclude<DeviceKind, 'sensore'>, [domain: string, on: string, off: string]> = {
  luce: ['light', 'turn_on', 'turn_off'], presa: ['switch', 'turn_on', 'turn_off'], clima: ['climate', 'turn_on', 'turn_off'],
  tapparella: ['cover', 'open_cover', 'close_cover'], serratura: ['lock', 'unlock', 'lock'],
  media: ['media_player', 'media_play', 'media_pause'], robot: ['vacuum', 'start', 'return_to_base'],
}

export const command = async (d: Device, c: Command) => {
  if (d.kind === 'sensore') return
  if (d.source === 'demo') {
    const sim = { ...(d.sim ?? { on: false }) }
    if (c.type === 'power') sim.on = c.on
    if (c.type === 'level') Object.assign(sim, { level: c.value, on: c.value > 0 })
    if (c.type === 'target') sim.target = c.value
    await db.devices.update(d.id, { sim, updatedAt: Date.now() })
    return
  }
  if (!connection || !d.entityId) throw new Error('Home Assistant non è collegato.')
  const target = { entity_id: d.entityId }
  if (c.type === 'level') await callService(connection, 'light', 'turn_on', { brightness_pct: c.value }, target)
  else if (c.type === 'target') await callService(connection, 'climate', 'set_temperature', { temperature: c.value }, target)
  else {
    const [domain, on, off] = services[d.kind]
    await callService(connection, domain, c.on ? on : off, {}, target)
  }
}
