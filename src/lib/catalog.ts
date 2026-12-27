import type { Aisle, Diet, Ingredient, Place, Unit } from './types'

/** Contenuti rilevanti per la dieta: carne, pesce, latticini, uova, glutine, miele. */
type Flag = 'c' | 'p' | 'l' | 'u' | 'g' | 'm'
interface Entry {
  name: string
  aisle: Aisle
  unit: Unit
  flags: string
  aliases: string[]
}

const rows: Record<string, [name: string, unit: Unit, flags?: string, ...aliases: string[]][]> = {
  Ortofrutta: [
    ['Aglio', 'pz', '', 'spicchio di aglio', 'spicchi di aglio'], ['Cipolla', 'pz', '', 'cipolle'], ['Cipolla rossa', 'pz'],
    ['Carote', 'pz', '', 'carota'], ['Sedano', 'pz', '', 'costa di sedano'], ['Patate', 'g', '', 'patata'],
    ['Zucchine', 'pz', '', 'zucchina'], ['Melanzane', 'pz', '', 'melanzana'], ['Peperoni', 'pz', '', 'peperone'],
    ['Pomodorini', 'g', '', 'pomodorino'], ['Pomodori', 'pz', '', 'pomodoro'], ['Insalata', 'pz', '', 'lattuga'], ['Rucola', 'g'],
    ['Spinaci', 'g'], ['Broccoli', 'g', '', 'broccolo'], ['Cavolfiore', 'g'], ['Zucca', 'g'], ['Funghi', 'g', '', 'champignon'],
    ['Limoni', 'pz', '', 'limone'], ['Avocado', 'pz'], ['Cetrioli', 'pz', '', 'cetriolo'], ['Basilico', 'qb'],
    ['Prezzemolo', 'qb'], ['Rosmarino', 'qb'], ['Zenzero', 'qb'], ['Mele', 'pz', '', 'mela'], ['Banane', 'pz', '', 'banana'],
    ['Fagiolini', 'g'], ['Cime di rapa', 'g'], ['Radicchio', 'pz'],
  ],
  'Carne e pesce': [
    ['Petto di pollo', 'g', 'c', 'pollo'], ['Macinato di manzo', 'g', 'c', 'macinato', 'carne macinata'], ['Guanciale', 'g', 'c'],
    ['Pancetta', 'g', 'c'], ['Salsiccia', 'g', 'c', 'salsicce'], ['Prosciutto cotto', 'g', 'c'], ['Fettine di vitello', 'g', 'c'],
    ['Filetti di salmone', 'g', 'p', 'salmone'], ['Filetti di orata', 'g', 'p', 'orata'], ['Vongole', 'g', 'p'],
    ['Gamberi', 'g', 'p'],
  ],
  'Latticini e uova': [
    ['Uova', 'pz', 'u', 'uovo'], ['Latte', 'ml', 'l'], ['Burro', 'g', 'l'], ['Parmigiano', 'g', 'l', 'parmigiano reggiano', 'grana'],
    ['Pecorino', 'g', 'l', 'pecorino romano'], ['Mozzarella', 'g', 'l'], ['Ricotta', 'g', 'l'], ['Feta', 'g', 'l'],
    ['Yogurt greco', 'g', 'l', 'yogurt'], ['Panna', 'ml', 'l', 'panna fresca'], ['Gorgonzola', 'g', 'l'], ['Scamorza', 'g', 'l'],
  ],
  Panetteria: [
    ['Pane', 'g', 'g'], ['Piadine', 'pz', 'g', 'piadina'], ['Pane per hamburger', 'pz', 'g'], ['Pangrattato', 'g', 'g'],
    ['Pasta sfoglia', 'pz', 'g'], ['Pasta per pizza', 'g', 'g'],
  ],
  Dispensa: [
    ['Spaghetti', 'g', 'g'], ['Pasta corta', 'g', 'g', 'pasta', 'penne', 'fusilli', 'rigatoni'], ['Orecchiette', 'g', 'g'], ['Gnocchi', 'g', 'g'],
    ['Riso', 'g', '', 'riso carnaroli', 'riso arborio'], ['Riso basmati', 'g'], ['Cous cous', 'g', 'g'], ['Farro', 'g', 'g'],
    ['Farina', 'g', 'g', 'farina 00'], ['Lenticchie', 'g'], ['Ceci in scatola', 'g', '', 'ceci'],
    ['Fagioli in scatola', 'g', '', 'fagioli', 'fagioli cannellini'], ['Passata di pomodoro', 'g', '', 'passata'],
    ['Pomodori pelati', 'g', '', 'pelati'], ['Tonno in scatola', 'g', 'p', 'tonno'], ['Acciughe', 'g', 'p', 'alici sottolio'],
    ['Olive nere', 'g', '', 'olive'], ['Capperi', 'g'], ['Pesto', 'g', 'l'], ['Pinoli', 'g'], ['Noci', 'g'],
    ['Olio di oliva', 'qb', '', 'olio', 'olio evo', 'olio extravergine'], ['Sale', 'qb'], ['Pepe', 'qb', '', 'pepe nero'], ['Aceto', 'qb'],
    ['Zucchero', 'g'], ['Curry', 'qb'], ['Peperoncino', 'qb'], ['Origano', 'qb'], ['Brodo vegetale', 'ml', '', 'brodo'],
    ['Latte di cocco', 'ml'], ['Salsa di soia', 'ml', 'g'], ['Miele', 'g', 'm'], ['Caffè', 'g'], ['Biscotti', 'g', 'gl'],
    ['Lievito', 'pz'], ['Zafferano', 'pz', '', 'bustina di zafferano'],
  ],
  Surgelati: [['Piselli surgelati', 'g', '', 'piselli'], ['Gelato', 'g', 'l'], ['Bastoncini di pesce', 'pz', 'pg']],
  Bevande: [['Vino bianco', 'ml'], ['Acqua', 'l'], ['Birra', 'pz', 'g']],
  'Casa e pulizia': [
    ['Detersivo lavatrice', 'pz'], ['Detersivo piatti', 'pz'], ['Carta igienica', 'pz'], ['Carta da cucina', 'pz', '', 'scottex'],
    ['Sacchi spazzatura', 'pz'], ['Spugne', 'pz', '', 'spugna'], ['Candeggina', 'pz'],
  ],
}

export const AISLES: Aisle[] = [
  'Ortofrutta', 'Carne e pesce', 'Latticini e uova', 'Panetteria', 'Dispensa', 'Surgelati', 'Bevande', 'Casa e pulizia', 'Altro',
]

export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, ' ').replace(/\s+/g, ' ').trim()

export const CATALOG: Entry[] = Object.entries(rows).flatMap(([aisle, items]) =>
  items.map(([name, unit, flags = '', ...aliases]) => ({ name, unit, flags, aliases, aisle: aisle as Aisle })),
)

const byName = new Map<string, Entry>()
for (const e of CATALOG) for (const n of [e.name, ...e.aliases]) byName.set(normalize(n), e)

export const lookup = (name: string) => byName.get(normalize(name))
/** Chiave con cui ingredienti, dispensa e lista si riconoscono fra loro. */
export const keyOf = (name: string) => normalize(lookup(name)?.name ?? name)
export const displayName = (name: string) => lookup(name)?.name ?? name.trim().replace(/^./, (c) => c.toUpperCase())
export const aisleOf = (name: string): Aisle => lookup(name)?.aisle ?? 'Altro'
export const placeOf = (name: string): Place => {
  const aisle = aisleOf(name)
  if (aisle === 'Surgelati') return 'freezer'
  return aisle === 'Ortofrutta' || aisle === 'Carne e pesce' || aisle === 'Latticini e uova' ? 'frigo' : 'dispensa'
}

const banned: Record<Diet, Flag[]> = {
  vegetariano: ['c', 'p'],
  vegano: ['c', 'p', 'l', 'u', 'm'],
  'senza glutine': ['g'],
  'senza lattosio': ['l'],
}

/** Un ingrediente fuori catalogo non si può garantire: la ricetta non passa il filtro. */
export const fitsDiet = (ingredients: Ingredient[], diet: Diet) =>
  ingredients.every((i) => {
    const e = lookup(i.name)
    return e !== undefined && !banned[diet].some((f) => e.flags.includes(f))
  })

// ---- Quantità ---------------------------------------------------------------
export type BaseUnit = 'g' | 'ml' | 'pz' | 'qb'
export const toBase = (qty: number, unit: Unit): { qty: number; unit: BaseUnit } => {
  if (unit === 'kg') return { qty: qty * 1000, unit: 'g' }
  if (unit === 'l') return { qty: qty * 1000, unit: 'ml' }
  return { qty, unit }
}

const num = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 })
export const formatQty = (qty: number, unit: Unit): string => {
  if (unit === 'qb') return 'q.b.'
  const b = toBase(qty, unit)
  if (b.unit === 'g') return b.qty >= 1000 ? `${num.format(b.qty / 1000)} kg` : `${num.format(b.qty)} g`
  if (b.unit === 'ml') return b.qty >= 1000 ? `${num.format(b.qty / 1000)} l` : `${num.format(b.qty)} ml`
  return `${num.format(b.qty)} pz`
}

const unitWords: Record<string, Unit> = {
  g: 'g', gr: 'g', grammi: 'g', kg: 'kg', ml: 'ml', l: 'l', lt: 'l', litri: 'l', litro: 'l', pz: 'pz', pezzi: 'pz', pezzo: 'pz',
}

/** "200 g pasta", "1/2 cipolla", "2 uova", "sale q.b." -> ingrediente. */
export const parseIngredient = (line: string): Ingredient | null => {
  const text = line.trim().replace(/^[-•*]\s*/, '')
  if (!text) return null
  const m = text.match(/^(\d+(?:[.,]\d+)?)(?:\/(\d+))?\s*(.*)$/)
  if (!m) {
    const name = text.replace(/[\s,]*(q\.?\s?b\.?|quanto basta)$/i, '')
    return name ? { name: displayName(name), qty: 0, unit: 'qb' } : null
  }
  const qty = Number(m[1].replace(',', '.')) / (Number(m[2]) || 1)
  const [first, ...others] = m[3].split(/\s+/)
  const unit = unitWords[(first ?? '').toLowerCase().replace('.', '')]
  const name = (unit && others.length ? others.join(' ') : m[3]).replace(/^(di |d['’])/i, '').trim()
  return name ? { name: displayName(name), qty, unit: unit && others.length ? unit : 'pz' } : null
}

export const ingredientLine = (i: Ingredient) =>
  i.unit === 'qb' ? `${i.name} q.b.` : `${num.format(i.qty)} ${i.unit === 'pz' ? '' : `${i.unit} `}${i.name}`
