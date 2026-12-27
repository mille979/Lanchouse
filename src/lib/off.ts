import { CATALOG, displayName, normalize } from './catalog'
import type { Unit } from './types'

export interface Product {
  name: string
  qty: number
  unit: Unit
}

/** "500 g", "1 L", "6 x 1,5 l" -> quantità e unità. */
export const parsePack = (text: string): { qty: number; unit: Unit } | null => {
  const m = text.toLowerCase().match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|l)\b/)
  if (!m) return null
  const n = Number(m[2].replace(',', '.')) * Number(m[1] ?? 1)
  if (m[3] === 'cl') return { qty: n * 10, unit: 'ml' }
  return { qty: n, unit: m[3] === 'gr' ? 'g' : (m[3] as Unit) }
}

/** Riconduce "Passata di pomodoro Bio 700g" alla voce di catalogo, così lista e ricette la trovano. */
export const matchCatalog = (text: string): string | null => {
  const t = ` ${normalize(text)} `
  let best = ''
  let name: string | null = null
  for (const e of CATALOG) for (const n of [e.name, ...e.aliases].map(normalize)) if (t.includes(` ${n} `) && n.length > best.length) [best, name] = [n, e.name]
  return name
}

/** Cerca un codice a barre su Open Food Facts. null = prodotto non trovato. */
export const fetchProduct = async (ean: string): Promise<Product | null> => {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(ean)}.json?fields=product_name_it,product_name,quantity`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error('Open Food Facts non risponde. Puoi scrivere il prodotto a mano.')
  const data = (await res.json()) as { product?: { product_name_it?: string; product_name?: string; quantity?: string } }
  const title = data.product?.product_name_it || data.product?.product_name
  if (!title) return null
  return { name: matchCatalog(title) ?? displayName(title), ...(parsePack(data.product?.quantity ?? '') ?? { qty: 1, unit: 'pz' as const }) }
}
