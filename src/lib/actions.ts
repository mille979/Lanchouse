import { keyOf, lookup, placeOf, toBase } from './catalog'
import { today } from './dates'
import { db, patch, remove, rows, save, uid } from './db'
import { nextBill } from './bills'
import { computeNeeds, deductFromPantry, planMenu } from './menu'
import { afterChore, nextJob } from './todo'
import type { Bill, Chore, Job, PersonId, Recipe } from './types'

const menuWithRecipes = async () => {
  const recipes = new Map((await rows(db.recipes)).map((r) => [r.id, r]))
  return (await rows(db.meals))
    .filter((m) => !m.cookedAt)
    .flatMap((m) => {
      const recipe = recipes.get(m.recipeId)
      return recipe ? [{ ...m, recipe }] : []
    })
}

/** Riallinea la parte automatica della lista a menù e dispensa; le voci a mano non si toccano. */
export const syncShopping = async () => {
  const needs = computeNeeds(await menuWithRecipes(), await rows(db.pantry))
  const old = (await db.shopping.toArray()).filter((s) => s.source === 'menu')
  const wanted = new Set<string>()
  for (const { key, ...n } of needs) {
    const id = `menu:${key}`
    wanted.add(id)
    const cur = old.find((s) => s.id === id && !s.deletedAt)
    // Se ora ne serve di più, la voce torna da prendere.
    const done = cur !== undefined && cur.done && cur.qty >= n.qty
    if (cur && cur.qty === n.qty && cur.done === done && cur.check === n.check) continue
    await save(db.shopping, { ...n, id, done, source: 'menu' })
  }
  for (const s of old) if (!s.deletedAt && !wanted.has(s.id)) await remove(db.shopping, s.id)
}

/** Riempie il menù fino al numero scelto, tenendo i piatti bloccati. */
export const generateMenu = async () => {
  const settings = await db.settings.get('main')
  if (!settings) return 0
  const meals = await rows(db.meals)
  const open = meals.filter((m) => !m.cookedAt)
  const keep = open.filter((m) => m.locked)
  const drop = open.filter((m) => !m.locked)
  const cooked = meals.filter((m) => m.cookedAt).sort((a, b) => b.cookedAt!.localeCompare(a.cookedAt!)).slice(0, 5)
  const picked = planMenu({
    recipes: await rows(db.recipes), prefs: settings.prefs, pantry: await rows(db.pantry), now: today(),
    keep: keep.map((m) => m.recipeId), skip: [...drop, ...cooked].map((m) => m.recipeId),
  })
  for (const m of drop) await remove(db.meals, m.id)
  const start = Math.max(0, ...keep.map((m) => m.order + 1))
  for (const [i, r] of picked.entries())
    await save(db.meals, { recipeId: r.id, servings: settings.prefs.servings, locked: false, order: start + i })
  await syncShopping()
  return picked.length
}

/** Cambia un solo piatto con un'alternativa compatibile. */
export const swapMeal = async (mealId: string) => {
  const settings = await db.settings.get('main')
  const open = (await rows(db.meals)).filter((m) => !m.cookedAt)
  const meal = open.find((m) => m.id === mealId)
  if (!settings || !meal) return false
  const others = open.filter((m) => m.id !== mealId).map((m) => m.recipeId)
  const [next] = planMenu({
    recipes: (await rows(db.recipes)).filter((r) => r.id !== meal.recipeId), prefs: { ...settings.prefs, count: others.length + 1 },
    pantry: await rows(db.pantry), now: today(), keep: others,
  })
  if (!next) return false
  await patch(db.meals, mealId, { recipeId: next.id })
  await syncShopping()
  return true
}

export const addMeal = async (recipe: Recipe) => {
  const settings = await db.settings.get('main')
  const open = (await rows(db.meals)).filter((m) => !m.cookedAt)
  await save(db.meals, { recipeId: recipe.id, servings: settings?.prefs.servings ?? 2, locked: true, order: Math.max(0, ...open.map((m) => m.order + 1)) })
  await syncShopping()
}

export const cookMeal = async (mealId: string) => {
  const meal = (await menuWithRecipes()).find((m) => m.id === mealId)
  if (!meal) return
  for (const p of deductFromPantry(meal.recipe, meal.servings, await rows(db.pantry))) {
    // Le confezioni finite spariscono, tranne quelle con scorta minima da ricomprare.
    if (p.qty <= 0 && !p.min) await remove(db.pantry, p.id)
    else await patch(db.pantry, p.id, { qty: p.qty })
  }
  await patch(db.meals, mealId, { cookedAt: today() })
  await syncShopping()
}

/** Le voci prese passano in dispensa; se indicato, lo scontrino finisce nei conti. */
export const putAwayShopping = async (receipt?: { amount: number; by: PersonId }) => {
  const done = (await rows(db.shopping)).filter((s) => s.done)
  const pantry = await rows(db.pantry)
  for (const s of done) {
    const bought = s.unit === 'qb' ? toBase(1, 'pz') : toBase(s.qty, s.unit)
    // Stessa unità e nessuna scadenza: si somma. Altrimenti è una confezione nuova.
    const same = pantry.find((p) => keyOf(p.name) === keyOf(s.name) && toBase(1, p.unit).unit === bought.unit && (!p.expires || p.qty <= 0))
    if (same) await patch(db.pantry, same.id, { qty: same.qty + bought.qty / toBase(1, same.unit).qty, expires: undefined })
    else if (s.aisle !== 'Casa e pulizia') await save(db.pantry, { name: s.name, ...bought, place: placeOf(s.name) })
    await remove(db.shopping, s.id)
  }
  if (receipt) {
    const date = today()
    await save(db.bills, { title: 'Supermercato', category: 'spesa', amount: receipt.amount, due: date, paidAt: date, paidBy: receipt.by, everyMonths: 0, method: 'carta', split: true })
  }
  await syncShopping()
  return done.length
}

export const defaultUnit = (name: string) => lookup(name)?.unit ?? 'pz'

export const payBill = async (bill: Bill, by: PersonId, amount: number) => {
  const paid: Bill = { ...bill, amount, estimated: false, paidAt: today(), paidBy: by }
  const next = nextBill(paid, await rows(db.bills))
  // Id derivato: se entrambi segnano pagata la stessa bolletta, la prossima resta una sola.
  if (next) await save(db.bills, { ...next, id: `${bill.id.split('@')[0]}@${next.due}` })
  await save(db.bills, { ...paid, everyMonths: 0 })
}

export const doChore = async (c: Chore, by: PersonId) => {
  await save(db.choreLog, { choreId: c.id, by, date: today(), minutes: c.minutes })
  await save(db.chores, afterChore(c, by, today()))
}

export const finishJob = async (j: Job, finalCost: number, by: PersonId | null) => {
  const done: Job = { ...j, status: 'fatto', doneAt: today(), finalCost }
  const next = nextJob(done, today())
  if (next) await save(db.jobs, { ...next, id: uid() })
  await save(db.jobs, done)
  if (by && finalCost > 0)
    await save(db.bills, { title: j.title, category: 'manutenzione', amount: finalCost, due: today(), paidAt: today(), paidBy: by, everyMonths: 0, method: 'carta', split: true })
}
