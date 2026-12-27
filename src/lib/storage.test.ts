import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cookMeal, addMeal, doChore, generateMenu, payBill, putAwayShopping, swapMeal } from './actions'
import { exportBackup, importBackup, mergeRecords, parseBackup } from './backup'
import { db, remove, rows, save } from './db'
import { clearDemo, initHouse } from './seed'

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await initHouse('Ada', 'Ugo', true)
})

describe('menù e spesa sul database', () => {
  it('genera menù e lista, tiene i bloccati e le voci a mano', async () => {
    await save(db.shopping, { name: 'Spugne', qty: 2, unit: 'pz', aisle: 'Casa e pulizia', done: false, source: 'manuale' })
    await generateMenu()
    const first = await rows(db.meals)
    expect(first).toHaveLength(5)
    await db.meals.update(first[0].id, { locked: true })
    await generateMenu()
    const second = await rows(db.meals)
    expect(second).toHaveLength(5)
    expect(second.map((m) => m.recipeId)).toContain(first[0].recipeId)
    const list = await rows(db.shopping)
    expect(list.some((s) => s.name === 'Spugne')).toBe(true)
    expect(list.some((s) => s.source === 'menu')).toBe(true)
  })
  it('cambia un piatto senza creare doppioni', async () => {
    await generateMenu()
    const before = await rows(db.meals)
    expect(await swapMeal(before[2].id)).toBe(true)
    const ids = (await rows(db.meals)).map((m) => m.recipeId)
    expect(ids).not.toContain(before[2].recipeId)
    expect(new Set(ids).size).toBe(5)
  })
  it('giro completo: menù, spesa in dispensa, piatto cucinato', async () => {
    await clearDemo()
    const recipe = (await rows(db.recipes)).find((r) => r.title === 'Spaghetti alla carbonara')!
    await addMeal(recipe)
    const eggs = async () => (await rows(db.shopping)).find((s) => s.name === 'Uova')
    expect((await eggs())?.qty).toBe(3)
    for (const s of await rows(db.shopping)) await db.shopping.update(s.id, { done: true })
    expect(await putAwayShopping({ amount: 1850, by: 'b' })).toBeGreaterThan(4)
    expect(await rows(db.shopping)).toEqual([])
    expect((await rows(db.pantry)).find((p) => p.name === 'Uova')?.qty).toBe(3)
    expect((await rows(db.bills)).map((b) => [b.category, b.amount, b.paidBy])).toEqual([['spesa', 1850, 'b']])
    await cookMeal((await rows(db.meals))[0].id)
    const left = await rows(db.pantry)
    expect(left.find((p) => p.name === 'Uova')).toBeUndefined()
    expect(left.find((p) => p.name === 'Sale')).toBeDefined()
    expect(await rows(db.shopping)).toEqual([])
  })
})

describe('conti e faccende sul database', () => {
  it('pagare una spesa ricorrente crea una sola scadenza successiva', async () => {
    const rent = (await rows(db.bills)).find((b) => b.category === 'affitto' && !b.paidAt)!
    await payBill(rent, 'a', rent.amount)
    await payBill(rent, 'a', rent.amount)
    const open = (await rows(db.bills)).filter((b) => b.category === 'affitto' && !b.paidAt)
    expect(open).toHaveLength(1)
    expect(open[0].due > rent.due).toBe(true)
  })
  it('una faccenda fatta passa all’altra persona e resta nel registro', async () => {
    const c = (await rows(db.chores)).find((x) => x.assignee === 'a')!
    await doChore(c, 'a')
    expect((await db.chores.get(c.id))?.assignee).toBe('b')
    expect(await rows(db.choreLog)).toHaveLength(1)
  })
})

describe('backup', () => {
  it('vince la versione più recente', () => {
    const r = (id: string, updatedAt: number) => ({ id, updatedAt })
    expect(mergeRecords([r('a', 5), r('b', 5)], [r('a', 4), r('b', 6), r('c', 1)])).toEqual([r('b', 6), r('c', 1)])
  })
  it('porta anche le cancellazioni e mai i segreti', async () => {
    await db.secrets.put({ id: 'ha', mode: 'token', url: 'http://casa', token: 'SEGRETO' })
    const chore = (await rows(db.chores))[0]
    const before = await exportBackup()
    await new Promise((r) => setTimeout(r, 2))
    await remove(db.chores, chore.id)
    const after = await exportBackup()
    expect(after).not.toContain('SEGRETO')
    await db.chores.clear()
    await importBackup(before)
    expect((await rows(db.chores)).some((c) => c.id === chore.id)).toBe(true)
    await importBackup(after)
    expect((await rows(db.chores)).some((c) => c.id === chore.id)).toBe(false)
    expect(await importBackup(after)).toBe(0)
  })
  it('porta con sé i documenti archiviati, byte per byte', async () => {
    const data = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256).buffer
    const id = await save(db.docs, { name: 'Luce', mime: 'application/pdf', size: 70_000, date: '2026-12-27' })
    await db.files.put({ id, mime: 'application/pdf', data })
    await db.files.put({ id: 'scan', mime: 'model/gltf-binary', data: new ArrayBuffer(8) })
    const file = await exportBackup()
    expect(Object.keys(JSON.parse(file).files)).toEqual([id])
    await Promise.all([db.docs.clear(), db.files.clear()])
    await importBackup(file)
    expect(new Uint8Array((await db.files.get(id))!.data)).toEqual(new Uint8Array(data))
  })
  it('rifiuta file estranei o danneggiati', () => {
    expect(() => parseBackup('ciao')).toThrow('JSON')
    expect(() => parseBackup('{"a":1}')).toThrow('non è un backup')
    expect(() => parseBackup('{"app":"lanchouse","version":1,"tables":{"bills":[{"id":1}]}}')).toThrow('danneggiato')
  })
  it('i dati di esempio si tolgono in blocco, il resto rimane', async () => {
    await clearDemo()
    expect(await rows(db.bills)).toEqual([])
    expect((await rows(db.rooms)).length).toBe(7)
  })
})
