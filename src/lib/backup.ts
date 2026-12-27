import { db, SHARED } from './db'
import type { Rec } from './types'

interface Backup {
  app: 'lanchouse'
  version: 1
  exportedAt: string
  tables: Record<string, Rec[]>
  /** Contenuto dei documenti archiviati, in base64. */
  files?: Record<string, { mime: string; data: string }>
}

export const toBase64 = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer)
  let out = ''
  // A blocchi: fromCharCode non accetta milioni di argomenti insieme.
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(out)
}
export const fromBase64 = (text: string): ArrayBuffer => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer

/** Vince la versione più recente di ogni record. Restituisce solo ciò che va scritto. */
export const mergeRecords = (local: Rec[], incoming: Rec[]): Rec[] => {
  const mine = new Map(local.map((r) => [r.id, r]))
  return incoming.filter((r) => {
    const cur = mine.get(r.id)
    return !cur || r.updatedAt > cur.updatedAt
  })
}

export const exportBackup = async (): Promise<string> => {
  const tables: Record<string, Rec[]> = {}
  for (const name of SHARED) tables[name] = await db.table(name).toArray()
  const files: Backup['files'] = {}
  for (const doc of tables.docs) {
    const f = doc.deletedAt ? undefined : await db.files.get(doc.id)
    if (f) files[doc.id] = { mime: f.mime, data: toBase64(f.data) }
  }
  return JSON.stringify({ app: 'lanchouse', version: 1, exportedAt: new Date().toISOString(), tables, files } satisfies Backup)
}

export const parseBackup = (text: string): Backup => {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Il file non è leggibile: non è un JSON valido.')
  }
  const b = data as Partial<Backup> | null
  if (b?.app !== 'lanchouse' || typeof b.tables !== 'object' || b.tables === null) throw new Error('Questo file non è un backup di Lanchouse.')
  if (b.version !== 1) throw new Error('Il backup viene da una versione più recente: aggiorna prima l’app.')
  for (const name of SHARED) {
    const t = b.tables[name] ?? []
    if (!Array.isArray(t) || t.some((r) => typeof r?.id !== 'string' || typeof r.updatedAt !== 'number'))
      throw new Error(`Il backup è danneggiato (sezione «${name}»).`)
  }
  return b as Backup
}

/** Unisce il file ai dati presenti. Restituisce quanti record sono cambiati. */
export const importBackup = async (text: string): Promise<number> => {
  const { tables, files = {} } = parseBackup(text)
  let changed = 0
  await db.transaction('rw', [...SHARED.map((n) => db.table(n)), db.files], async () => {
    for (const name of SHARED) {
      const t = db.table<Rec, string>(name)
      const fresh = mergeRecords(await t.toArray(), tables[name] ?? [])
      await t.bulkPut(fresh)
      changed += fresh.length
    }
    for (const doc of await db.docs.toArray()) {
      const f = files[doc.id]
      if (doc.deletedAt) await db.files.delete(doc.id)
      else if (f && !(await db.files.get(doc.id))) await db.files.put({ id: doc.id, mime: f.mime, data: fromBase64(f.data) })
    }
  })
  return changed
}
