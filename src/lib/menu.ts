import { aisleOf, displayName, fitsDiet, keyOf, normalize, toBase, type BaseUnit } from './catalog'
import { diffDays } from './dates'
import type { Aisle, ISODate, MenuPrefs, PantryItem, Recipe } from './types'

export const isEligible = (r: Recipe, p: MenuPrefs) =>
  r.steps.length <= p.maxSteps &&
  r.minutes <= p.maxMinutes &&
  p.diet.every((d) => fitsDiet(r.ingredients, d)) &&
  !p.avoid.some((a) => {
    const n = normalize(a)
    return n !== '' && r.ingredients.some((i) => normalize(i.name).includes(n) || keyOf(i.name) === keyOf(a))
  })

/** Quanta parte degli ingredienti veri (non q.b.) è già in casa: 0..1. */
export const pantryCoverage = (r: Recipe, pantry: PantryItem[]) => {
  const have = new Set(pantry.filter((p) => p.qty > 0).map((p) => keyOf(p.name)))
  const real = r.ingredients.filter((i) => i.unit !== 'qb')
  return real.length ? real.filter((i) => have.has(keyOf(i.name))).length / real.length : 0
}

const expiringUsed = (r: Recipe, pantry: PantryItem[], now: ISODate) => {
  const keys = new Set(r.ingredients.map((i) => keyOf(i.name)))
  return pantry.filter((p) => p.expires && diffDays(p.expires, now) <= 4 && keys.has(keyOf(p.name))).length
}

interface PlanInput {
  recipes: Recipe[]
  prefs: MenuPrefs
  pantry: PantryItem[]
  now: ISODate
  /** Ricette già nel menù da tenere: contano per la varietà. */
  keep?: string[]
  /** Ricette da non riproporre (appena scartate o cucinate di recente). */
  skip?: string[]
  random?: () => number
}

/** Sceglie le ricette una alla volta, penalizzando i gruppi già presenti. */
export const planMenu = ({ recipes, prefs, pantry, now, keep = [], skip = [], random = Math.random }: PlanInput): Recipe[] => {
  const kept = recipes.filter((r) => keep.includes(r.id))
  const groups = new Map<string, number>()
  for (const r of kept) groups.set(r.group, (groups.get(r.group) ?? 0) + 1)

  const pool = recipes
    .filter((r) => !keep.includes(r.id) && isEligible(r, prefs))
    .map((r) => ({
      r,
      base:
        pantryCoverage(r, pantry) * 3 +
        expiringUsed(r, pantry, now) * 2 +
        (prefs.likes.includes(r.group) ? 2 : 0) +
        (r.favorite ? 1.5 : 0) -
        (skip.includes(r.id) ? 6 : 0) +
        random() * 2,
    }))

  const chosen: Recipe[] = []
  while (chosen.length < prefs.count - kept.length && pool.length) {
    pool.sort((a, b) => b.base - (groups.get(b.r.group) ?? 0) * 3 - (a.base - (groups.get(a.r.group) ?? 0) * 3))
    const { r } = pool.shift()!
    chosen.push(r)
    groups.set(r.group, (groups.get(r.group) ?? 0) + 1)
  }
  return chosen
}

export interface Need {
  key: string
  name: string
  aisle: Aisle
  qty: number
  unit: BaseUnit
  check?: boolean
}

/** Ingredienti del menù + scorte minime, meno quello che c'è già in casa. */
export const computeNeeds = (meals: { recipe: Recipe; servings: number }[], pantry: PantryItem[]): Need[] => {
  const wanted = new Map<string, Need>()
  const add = (name: string, qty: number, unit: BaseUnit) => {
    const key = `${keyOf(name)}|${unit}`
    const cur = wanted.get(key)
    if (cur) cur.qty += qty
    else wanted.set(key, { key, name: displayName(name), aisle: aisleOf(name), qty, unit })
  }
  for (const { recipe, servings } of meals)
    for (const i of recipe.ingredients) {
      const b = toBase(i.qty, i.unit)
      add(i.name, (b.qty * servings) / recipe.servings, b.unit)
    }

  // La soglia vale sul totale di quel prodotto, non sulla singola confezione.
  const minimums = new Map<string, { name: string; qty: number; unit: BaseUnit }>()
  for (const p of pantry) {
    if (!p.min) continue
    const b = toBase(p.min, p.unit)
    const key = `${keyOf(p.name)}|${b.unit}`
    if (b.qty > (minimums.get(key)?.qty ?? 0)) minimums.set(key, { name: p.name, ...b })
  }
  for (const m of minimums.values()) add(m.name, m.qty, m.unit)

  const needs: Need[] = []
  for (const n of wanted.values()) {
    const stock = pantry.filter((p) => p.qty > 0 && keyOf(p.name) === keyOf(n.name))
    if (n.unit === 'qb') {
      if (!stock.length) needs.push(n)
      continue
    }
    const same = stock.map((p) => toBase(p.qty, p.unit)).filter((b) => b.unit === n.unit)
    const missing = n.qty - same.reduce((s, b) => s + b.qty, 0)
    if (missing <= 0.001) continue
    const qty = n.unit === 'pz' ? Math.ceil(missing - 0.001) : Math.ceil(missing)
    needs.push({ ...n, qty, ...(stock.length > same.length && { check: true }) })
  }
  return needs
}

/** Scala dalla dispensa una ricetta cucinata, partendo da ciò che scade prima. */
export const deductFromPantry = (recipe: Recipe, servings: number, pantry: PantryItem[]): PantryItem[] => {
  const changed = new Map<string, PantryItem>()
  for (const i of recipe.ingredients) {
    if (i.unit === 'qb') continue
    const want = toBase(i.qty, i.unit)
    let left = (want.qty * servings) / recipe.servings
    const stock = pantry
      .map((p) => changed.get(p.id) ?? p)
      .filter((p) => keyOf(p.name) === keyOf(i.name) && toBase(1, p.unit).unit === want.unit && p.qty > 0)
      .sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999'))
    for (const p of stock) {
      if (left <= 0) break
      const factor = toBase(1, p.unit).qty
      const used = Math.min(p.qty * factor, left)
      left -= used
      changed.set(p.id, { ...p, qty: Math.round((p.qty - used / factor) * 1000) / 1000 })
    }
  }
  return [...changed.values()]
}
