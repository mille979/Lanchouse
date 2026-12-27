import { Plus } from 'lucide-react'
import { useState } from 'react'
import { normalize } from '../lib/catalog'
import { db, remove, save, useRows } from '../lib/db'
import { command, connectWithToken, forgetHa, kindOf, loginWithHa, readDevice, useHa, type HaEntity } from '../lib/ha'
import { inRoom, roomAt } from '../lib/plan'
import type { Device, DeviceKind, Room } from '../lib/types'
import { attempt, EditSheet, Empty, Page, Section, Sheet } from '../ui/bits'
import { DeviceCard } from '../ui/rows'
import { DEVICE_KINDS } from './meta'

type DeviceForm = { name: string; kind: DeviceKind; roomId: string }
const labelOf = (e: HaEntity) => (typeof e.attributes.friendly_name === 'string' ? e.attributes.friendly_name : e.entity_id)

/** Un punto libero nella stanza, a griglia, per non impilare i dispositivi. */
const spot = (room: Room, taken: number) => ({
  x: Math.round((room.x + room.w * (0.25 + 0.25 * (taken % 3))) * 100) / 100,
  z: Math.round((room.z + room.d * (0.3 + 0.2 * (Math.floor(taken / 3) % 3))) * 100) / 100,
})

export const Dispositivi = () => {
  const devices = useRows(db.devices)
  const rooms = useRows(db.rooms)
  const ha = useHa()
  const [editing, setEditing] = useState<Device | null>(null)
  const [linking, setLinking] = useState(false)
  const [importing, setImporting] = useState(false)
  if (!devices || !rooms) return <Page title="Dispositivi">{null}</Page>
  const on = devices.filter((d) => (d.kind === 'luce' || d.kind === 'presa') && readDevice(d, ha.entities).on)
  const outside = devices.filter((d) => !roomAt(rooms, d.x, d.z))
  const card = (d: Device) => <DeviceCard key={d.id} device={d} onOpen={() => setEditing(d)} />

  return (
    <Page title="Dispositivi">
      <section className={`note ${ha.status === 'errore' ? 'bad' : ''}`}>
        <div className="sec-head">
          <div><h3>Home Assistant</h3><p>{{ spento: 'Non collegato. È il ponte verso luci IKEA, Roborock e Matter; Google Home continua a funzionare com’è.', collegamento: 'Collegamento in corso…', collegato: `Collegato, ${Object.keys(ha.entities).length} entità disponibili.`, errore: ha.error }[ha.status]}</p></div>
          {ha.status !== 'collegato' && <button className="btn main" onClick={() => setLinking(true)}>Collega</button>}
        </div>
        {ha.status === 'collegato' && <div className="actions"><button className="btn main" onClick={() => setImporting(true)}><Plus size={18} />Aggiungi dispositivi</button><button className="btn plain" onClick={() => void attempt(forgetHa, 'Home Assistant scollegato.')}>Scollega</button></div>}
      </section>
      {on.length > 0 && <button className="btn wide" onClick={() => void attempt(() => Promise.all(on.filter((d) => d.kind === 'luce').map((d) => command(d, { type: 'power', on: false }))), 'Luci spente.')}>Spegni tutte le luci</button>}
      {devices.length === 0 && <Empty text="Ancora nessun dispositivo. Collega Home Assistant e scegli quali portare nella mappa: ogni luce accesa si vedrà nella sua stanza." />}
      {rooms.map((r) => { const here = inRoom(devices, r, rooms); return here.length ? <Section key={r.id} title={r.name}><div className="devices">{here.map(card)}</div></Section> : null })}
      {outside.length > 0 && <Section title="Senza stanza"><div className="devices">{outside.map(card)}</div></Section>}

      {editing && (
        <EditSheet<DeviceForm> title={editing.name} value={{ name: editing.name, kind: editing.kind, roomId: roomAt(rooms, editing.x, editing.z)?.id }} onClose={() => setEditing(null)} onDelete={() => remove(db.devices, editing.id)}
          onSave={(v) => {
            const room = rooms.find((r) => r.id === v.roomId)
            const moved = room && roomAt(rooms, editing.x, editing.z)?.id !== room.id ? spot(room, inRoom(devices, room, rooms).length) : {}
            return save(db.devices, { ...editing, name: v.name, kind: v.kind, ...moved })
          }}
          fields={[
            { k: 'name', label: 'Nome', type: 'text' }, { k: 'kind', label: 'Tipo', type: 'select', options: (Object.keys(DEVICE_KINDS) as DeviceKind[]).map((k) => [k, DEVICE_KINDS[k].label]) },
            { k: 'roomId', label: 'Stanza', type: 'select', options: rooms.map((r) => [r.id, r.name]), hint: 'Il punto preciso si sceglie trascinandolo nella pianta.' },
          ]} />
      )}
      {linking && <LinkSheet onClose={() => setLinking(false)} />}
      {importing && <ImportSheet devices={devices} rooms={rooms} onClose={() => setImporting(false)} />}
    </Page>
  )
}

const LinkSheet = ({ onClose }: { onClose: () => void }) => {
  const [url, setUrl] = useState('http://homeassistant.local:8123')
  const [token, setToken] = useState('')
  const [byToken, setByToken] = useState(false)
  const [busy, setBusy] = useState(false)
  const { error } = useHa()
  const blocked = location.protocol === 'https:' && url.trim().startsWith('http:')
  const go = async () => {
    setBusy(true)
    const ok = byToken ? await connectWithToken(url, token) : await loginWithHa(url)
    setBusy(false)
    if (ok) onClose()
  }
  return (
    <Sheet title="Collega Home Assistant" onClose={onClose}>
      <label className="field"><span>Indirizzo</span><input type="url" value={url} onChange={(e) => setUrl(e.target.value)} autoCapitalize="none" /></label>
      {blocked && <p className="note bad">Questa app è su https, quindi il browser blocca gli indirizzi http. Usa l’indirizzo https di Home Assistant.</p>}
      {byToken && <label className="field"><span>Token di accesso a lunga durata</span><input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" /><small>Si crea nel tuo profilo di Home Assistant, sezione Sicurezza. Resta solo su questo dispositivo e non entra nel backup.</small></label>}
      {error && !busy && <p className="note bad" role="alert">{error}</p>}
      <button className="btn main" disabled={busy || !url.trim() || (byToken && !token.trim())} onClick={() => void go()}>{busy ? 'Collegamento…' : byToken ? 'Collega con il token' : 'Accedi con Home Assistant'}</button>
      <button className="btn plain" onClick={() => setByToken(!byToken)}>{byToken ? 'Accedi con nome e password' : 'Ho un token di accesso'}</button>
    </Sheet>
  )
}

const ImportSheet = ({ devices, rooms, onClose }: { devices: Device[]; rooms: Room[]; onClose: () => void }) => {
  const { entities, areas } = useHa()
  const [query, setQuery] = useState('')
  const known = new Set(devices.map((d) => d.entityId))
  const q = normalize(query)
  const list = Object.values(entities)
    .filter((e) => kindOf(e.entity_id) && !known.has(e.entity_id) && (!q || normalize(`${labelOf(e)} ${e.entity_id} ${areas[e.entity_id] ?? ''}`).includes(q)))
    .sort((a, b) => (areas[a.entity_id] ?? '~').localeCompare(areas[b.entity_id] ?? '~') || labelOf(a).localeCompare(labelOf(b)))
  const add = (e: HaEntity) =>
    attempt(async () => {
      // La stanza si indovina dall'area di Home Assistant con lo stesso nome.
      const area = normalize(areas[e.entity_id] ?? '')
      const room = rooms.find((r) => normalize(r.name) === area) ?? rooms.find((r) => area && (area.includes(normalize(r.name)) || normalize(r.name).includes(area))) ?? rooms[0]
      if (!room) throw new Error('Aggiungi prima una stanza alla pianta.')
      await save(db.devices, { id: `ha-${e.entity_id}`, name: labelOf(e), kind: kindOf(e.entity_id)!, source: 'ha', entityId: e.entity_id, ...spot(room, inRoom(devices, room, rooms).length) })
    })
  return (
    <Sheet title="Aggiungi dispositivi" onClose={onClose}>
      <input type="search" aria-label="Cerca un dispositivo" placeholder="Cerca" value={query} onChange={(e) => setQuery(e.target.value)} />
      {list.length === 0 && <p className="muted">Nessun altro dispositivo da aggiungere.</p>}
      <ul className="rows">
        {list.slice(0, 80).map((e) => <li key={e.entity_id}><div className="grow"><strong>{labelOf(e)}</strong><span className="small muted">{DEVICE_KINDS[kindOf(e.entity_id)!].label}{areas[e.entity_id] && `, ${areas[e.entity_id]}`}</span></div><button className="btn" aria-label={`Aggiungi ${labelOf(e)}`} onClick={() => void add(e)}>Aggiungi</button></li>)}
      </ul>
      {list.length > 80 && <p className="muted">Ce ne sono altri {list.length - 80}: cerca per nome.</p>}
    </Sheet>
  )
}
