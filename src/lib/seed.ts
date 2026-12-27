import { addDays, addMonths, today } from './dates'
import { db, SHARED } from './db'
import { SEED_RECIPES } from './recipes'
import type {
  Bill, Checklist, Chore, Device, Fixture, FixtureKind, Job, MenuPrefs, PantryItem, Rec, Room, RoomKind,
} from './types'

export const DEFAULT_PREFS: MenuPrefs = { count: 5, servings: 2, maxSteps: 5, maxMinutes: 45, diet: [], avoid: [], likes: [] }

// Gli id fissi e updatedAt = 0 evitano doppioni quando si uniscono due telefoni.
const room = (id: string, name: string, kind: RoomKind, x: number, z: number, w: number, d: number): Room => ({
  id: `stanza-${id}`, updatedAt: 0, name, kind, x, z, w, d,
})
const fixture = (kind: FixtureKind, x: number, z: number, rot: Fixture['rot'] = 0): Fixture => ({
  id: `oggetto-${kind}`, updatedAt: 0, kind, x, z, rot,
})

const ROOMS: Room[] = [
  room('balcone', 'Balcone', 'esterno', 0, -1.5, 3.5, 1.5),
  room('cucina', 'Cucina', 'cucina', 0, 0, 3.5, 4),
  room('soggiorno', 'Soggiorno', 'soggiorno', 3.5, 0, 5, 4),
  room('ingresso', 'Ingresso', 'corridoio', 0, 4, 8.5, 1.5),
  room('camera', 'Camera', 'camera', 0, 5.5, 3.75, 3.75),
  room('bagno', 'Bagno', 'bagno', 3.75, 5.5, 2, 3.75),
  room('studio', 'Studio', 'studio', 5.75, 5.5, 2.75, 3.75),
]

const FIXTURES: Fixture[] = [
  fixture('bombola', 0.5, -0.75),
  fixture('pianta', 3, -0.75),
  fixture('fornelli', 0.4, 1, 1),
  fixture('frigo', 0.4, 2.5, 1),
  fixture('borsa', 2.9, 3.4),
  fixture('tavolo', 4.7, 2.7),
  fixture('divano', 7.9, 2, 3),
  fixture('lavagna', 7.4, 4.12),
  fixture('contatore', 0.15, 4.75, 1),
  fixture('letto', 1.2, 7.6, 1),
  fixture('armadio', 2.5, 8.95, 2),
  fixture('lavatrice', 4.1, 8.8, 1),
  fixture('wc', 5.4, 7.2, 3),
  fixture('doccia', 5.2, 8.7, 2),
  fixture('scrivania', 7.9, 6.4, 3),
  fixture('attrezzi', 6.6, 8.85, 2),
  fixture('hub', 6.1, 6, 1),
]

const chore = (id: string, title: string, roomId: string, everyDays: number, inDays: number, assignee: 'a' | 'b', minutes: number): Chore => ({
  id: `faccenda-${id}`, updatedAt: 0, title, roomId: `stanza-${roomId}`, everyDays, nextDue: addDays(today(), inDays), assignee, rotate: true, minutes,
})

const list = (id: string, title: string, items: string[]): Checklist => ({
  id: `lista-${id}`, updatedAt: 0, title, items: items.map((text, i) => ({ id: String(i), text, done: false })),
})

const starters = () => ({
  rooms: ROOMS,
  fixtures: FIXTURES,
  recipes: SEED_RECIPES,
  chores: [
    chore('bucato', 'Fare il bucato', 'bagno', 4, 0, 'a', 20),
    chore('cucina', 'Pulire piano cottura e lavello', 'cucina', 3, 0, 'b', 15),
    chore('aspirapolvere', 'Passare l’aspirapolvere', 'soggiorno', 4, 1, 'a', 25),
    chore('bagno', 'Pulire il bagno', 'bagno', 7, 2, 'b', 35),
    chore('lenzuola', 'Cambiare le lenzuola', 'camera', 14, 5, 'a', 15),
    chore('frigo', 'Svuotare e pulire il frigorifero', 'cucina', 30, 9, 'b', 30),
    chore('piante', 'Bagnare le piante', 'balcone', 3, 1, 'a', 5),
    chore('vetri', 'Lavare i vetri', 'soggiorno', 60, 20, 'b', 60),
  ],
  checklists: [
    list('partenza', 'Prima di partire', [
      'Chiudere la bombola del gas', 'Chiudere l’acqua', 'Svuotare il frigorifero', 'Portare fuori la spazzatura', 'Staccare le prese non necessarie', 'Abbassare le tapparelle', 'Lasciare le chiavi a una persona di fiducia',
    ]),
    list('ospiti', 'Arrivano ospiti', ['Asciugamani puliti', 'Lenzuola pulite', 'Carta igienica di scorta', 'Colazione per tutti', 'Password del Wi-Fi a portata di mano']),
    list('emergenza', 'Kit di casa', ['Torcia e pile', 'Cassetta di primo soccorso', 'Estintore controllato', 'Rilevatore di gas funzionante', 'Copia dei documenti']),
  ],
})

const demoBills = (): Bill[] => {
  const now = today()
  const first = `${now.slice(0, 7)}-01`
  const out: Bill[] = []
  let n = 0
  const add = (b: Partial<Bill> & Pick<Bill, 'title' | 'category' | 'amount' | 'due'>) =>
    // Nel mese in corso valgono solo i pagamenti con una data già passata.
    (b.paidAt ?? '') <= now && out.push({ id: `demo-conto-${n++}`, updatedAt: 1, demo: true, everyMonths: 0, method: 'carta', split: true, ...b })

  for (let m = 5; m >= 0; m--) {
    const month = addMonths(first, -m)
    const on = (d: number) => addDays(month, d - 1)
    add({ title: 'Affitto', category: 'affitto', amount: 72000, due: on(5), paidAt: on(4), paidBy: 'a', method: 'bonifico' })
    add({ title: 'Fibra', category: 'internet', amount: 2690, due: on(12), paidAt: on(12), paidBy: 'b', method: 'addebito' })
    for (const [d, amount, by] of [[3, 6240, 'b'], [10, 4815, 'a'], [17, 7130, 'b'], [24, 5390, 'b']] as const)
      add({ title: 'Supermercato', category: 'spesa', amount: amount + m * 137, due: on(d), paidAt: on(d), paidBy: by })
    if (m % 2) add({ title: 'Bolletta della luce', category: 'luce', amount: 7850 + m * 310, due: on(20), paidAt: on(18), paidBy: 'b', method: 'pagopa' })
    if (m === 4) add({ title: 'Bolletta dell’acqua', category: 'acqua', amount: 6420, due: on(22), paidAt: on(21), paidBy: 'a', method: 'pagopa' })
  }
  for (const ago of [128, 83, 37]) {
    const d = addDays(now, -ago)
    add({ title: 'Bombola 15 kg', category: 'bombola', amount: 3900, due: d, paidAt: d, paidBy: 'a', method: 'contanti' })
  }
  add({ title: 'Affitto', category: 'affitto', amount: 72000, due: addDays(now, 6), everyMonths: 1, method: 'bonifico', payee: 'Proprietario di casa' })
  add({ title: 'Bolletta della luce', category: 'luce', amount: 8390, estimated: true, due: addDays(now, 3), everyMonths: 2, method: 'pagopa' })
  add({ title: 'Bolletta dell’acqua', category: 'acqua', amount: 6420, estimated: true, due: addDays(now, 24), everyMonths: 3, method: 'pagopa' })
  add({ title: 'Fibra', category: 'internet', amount: 2690, due: addDays(now, 12), everyMonths: 1, method: 'addebito' })
  add({ title: 'TARI, seconda rata', category: 'rifiuti', amount: 9800, due: addDays(now, -2), method: 'pagopa' })
  return out
}

const demoPantry = (): PantryItem[] => {
  const inDays = (n: number) => addDays(today(), n)
  const rows: [string, number, PantryItem['unit'], PantryItem['place'], number?, number?][] = [
    ['Uova', 6, 'pz', 'frigo', 9, 4], ['Latte', 1, 'l', 'frigo', 4, 1], ['Parmigiano', 250, 'g', 'frigo', 40], ['Zucchine', 3, 'pz', 'frigo', 3],
    ['Mozzarella', 250, 'g', 'frigo', 2], ['Burro', 125, 'g', 'frigo', 30], ['Spinaci', 300, 'g', 'frigo', 1], ['Limoni', 2, 'pz', 'frigo'],
    ['Pasta corta', 1, 'kg', 'dispensa', undefined, 0.5], ['Spaghetti', 500, 'g', 'dispensa'], ['Riso', 800, 'g', 'dispensa'],
    ['Passata di pomodoro', 700, 'g', 'dispensa'], ['Ceci in scatola', 480, 'g', 'dispensa'], ['Tonno in scatola', 240, 'g', 'dispensa'],
    ['Cipolla', 3, 'pz', 'dispensa'], ['Aglio', 4, 'pz', 'dispensa'], ['Caffè', 150, 'g', 'dispensa', undefined, 250],
    ['Olio di oliva', 1, 'l', 'dispensa'], ['Sale', 1, 'kg', 'dispensa'], ['Pepe', 1, 'pz', 'dispensa'], ['Farina', 1, 'kg', 'dispensa'],
    ['Piselli surgelati', 450, 'g', 'freezer'], ['Bastoncini di pesce', 12, 'pz', 'freezer'],
  ]
  return rows.map(([name, qty, unit, place, exp, min], i) => ({
    id: `demo-dispensa-${i}`, updatedAt: 1, demo: true, name, qty, unit, place, ...(exp !== undefined && { expires: inDays(exp) }), ...(min !== undefined && { min }),
  }))
}

const demoJobs = (): Job[] => {
  const base = { updatedAt: 1, demo: true, everyMonths: 0, quotes: [], budget: 0 }
  return [
    { ...base, id: 'demo-lavoro-0', title: 'Revisione della caldaia', roomId: 'stanza-cucina', priority: 'alta', status: 'programmato', due: addDays(today(), 8), everyMonths: 12, budget: 9000, quotes: [{ id: '1', supplier: 'Tecnico di zona', amount: 8500, accepted: true }] },
    { ...base, id: 'demo-lavoro-1', title: 'Rubinetto del bagno che perde', roomId: 'stanza-bagno', priority: 'alta', status: 'preventivo', budget: 12000, quotes: [{ id: '1', supplier: 'Idraulico A', amount: 11000, accepted: false }, { id: '2', supplier: 'Idraulico B', amount: 8000, accepted: false }] },
    { ...base, id: 'demo-lavoro-2', title: 'Ridipingere la camera', roomId: 'stanza-camera', priority: 'bassa', status: 'da fare', budget: 35000, notes: 'Bianco opaco, circa 45 m² di pareti.' },
    { ...base, id: 'demo-lavoro-3', title: 'Tubo del gas: controllare la scadenza', roomId: 'stanza-balcone', priority: 'media', status: 'da fare', due: addDays(today(), 30), everyMonths: 60, budget: 1500 },
  ]
}

const demoDevices = (): Device[] => {
  const d = (id: string, name: string, kind: Device['kind'], x: number, z: number, sim: Device['sim']): Device => ({
    id: `demo-dispositivo-${id}`, updatedAt: 1, demo: true, source: 'demo', name, kind, x, z, sim,
  })
  return [
    d('luce-cucina', 'Luce cucina', 'luce', 2.6, 0.9, { on: true, level: 80 }),
    d('luce-soggiorno', 'Lampada soggiorno', 'luce', 5.3, 0.6, { on: true, level: 60 }),
    d('luce-camera', 'Luce camera', 'luce', 3.2, 6.1, { on: false, level: 40 }),
    d('luce-studio', 'Lampada studio', 'luce', 7.9, 8.6, { on: false, level: 100 }),
    d('clima', 'Termostato', 'clima', 3.8, 0.3, { on: true, target: 20, current: 19.4 }),
    d('tapparella', 'Tapparella camera', 'tapparella', 0.2, 8.9, { on: false }),
    d('serratura', 'Porta di casa', 'serratura', 8.3, 4.75, { on: false }),
    d('presa', 'Presa lavatrice', 'presa', 4.1, 8, { on: true }),
    d('robot', 'Robot aspirapolvere', 'robot', 6.3, 3.5, { on: false }),
    d('umidita', 'Umidità bagno', 'sensore', 4.8, 5.8, { on: true, text: '58 %' }),
  ]
}

/** Primo avvio: pianta, ricette e liste di partenza; i dati di esempio sono a scelta. */
export const initHouse = async (nameA: string, nameB: string, withDemo: boolean) => {
  const data: Record<string, Rec[]> = { ...starters() }
  if (withDemo) Object.assign(data, { bills: demoBills(), pantry: demoPantry(), jobs: demoJobs(), devices: demoDevices() })
  await db.transaction('rw', SHARED.map((n) => db.table(n)), async () => {
    for (const [name, recs] of Object.entries(data)) await db.table(name).bulkPut(recs)
    await db.settings.put({
      id: 'main', updatedAt: Date.now(), prefs: DEFAULT_PREFS,
      people: [{ id: 'a', name: nameA.trim() || 'Persona 1' }, { id: 'b', name: nameB.trim() || 'Persona 2' }],
    })
  })
}

export const clearDemo = () =>
  db.transaction('rw', SHARED.map((n) => db.table(n)), async () => {
    const now = Date.now()
    for (const name of SHARED)
      await db.table<Rec, string>(name).filter((r) => r.demo === true && !r.deletedAt).modify({ deletedAt: now, updatedAt: now })
  })
