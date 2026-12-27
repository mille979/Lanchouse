import Dexie, { type Table } from 'dexie'
import { useLiveQuery } from 'dexie-react-hooks'
import type {
  Bill, Checklist, Chore, ChoreLog, Device, Doc, Fixture, Job, LocalSecret, Meal, PantryItem, Rec, Recipe, Room, ScanSettings, Settings, ShoppingItem, StoredFile,
} from './types'

class HouseDb extends Dexie {
  settings!: Table<Settings, string>
  rooms!: Table<Room, string>
  fixtures!: Table<Fixture, string>
  devices!: Table<Device, string>
  recipes!: Table<Recipe, string>
  pantry!: Table<PantryItem, string>
  meals!: Table<Meal, string>
  shopping!: Table<ShoppingItem, string>
  bills!: Table<Bill, string>
  chores!: Table<Chore, string>
  choreLog!: Table<ChoreLog, string>
  jobs!: Table<Job, string>
  checklists!: Table<Checklist, string>
  docs!: Table<Doc, string>
  secrets!: Table<LocalSecret, string>
  files!: Table<StoredFile, string>
  scans!: Table<ScanSettings, string>

  constructor() {
    super('lanchouse')
    this.version(1).stores({
      settings: 'id', rooms: 'id', fixtures: 'id', devices: 'id', recipes: 'id', pantry: 'id', meals: 'id', shopping: 'id',
      bills: 'id', chores: 'id', choreLog: 'id', jobs: 'id', checklists: 'id', docs: 'id', secrets: 'id', files: 'id', scans: 'id',
    })
  }
}

export const db = new HouseDb()

/** Tabelle condivise fra i due telefoni. `secrets` e la scansione restano fuori di proposito. */
export const SHARED = [
  'settings', 'rooms', 'fixtures', 'devices', 'recipes', 'pantry', 'meals', 'shopping', 'bills', 'chores', 'choreLog', 'jobs', 'checklists', 'docs',
] as const
export type SharedTable = (typeof SHARED)[number]

/** randomUUID esiste solo su https: su un indirizzo http di casa serve il ripiego. */
export const uid = (): string =>
  crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

export const save = async <T extends Rec>(t: Table<T, string>, rec: Omit<T, 'id' | 'updatedAt'> & { id?: string }): Promise<string> => {
  const id = rec.id ?? uid()
  await t.put({ ...rec, id, updatedAt: Date.now() } as unknown as T)
  return id
}

export const patch = async <T extends Rec>(t: Table<T, string>, id: string, changes: Partial<T>) => {
  const cur = await t.get(id)
  if (cur) await t.put({ ...cur, ...changes, id, updatedAt: Date.now() })
}

/** Cancellazione segnata, non fisica: così si propaga anche all'altro telefono. */
export const remove = <T extends Rec>(t: Table<T, string>, id: string) => patch(t, id, { deletedAt: Date.now() } as Partial<T>)

export const rows = async <T extends Rec>(t: Table<T, string>): Promise<T[]> => t.filter((r) => !r.deletedAt).toArray()

export const useRows = <T extends Rec>(t: Table<T, string>): T[] | undefined => useLiveQuery(() => rows(t), [t.name])

export const useSettings = () => useLiveQuery(async () => (await db.settings.get('main')) ?? null)
