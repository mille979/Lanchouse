import { describe, expect, it } from 'vitest'
import { balance, gasForecast, monthlyTotals, nextBill, settlement } from './bills'
import { CATALOG, fitsDiet, formatQty, lookup, normalize, parseIngredient } from './catalog'
import { addMonths, diffDays, relative } from './dates'
import { buildIcs } from './ics'
import { computeNeeds, deductFromPantry, isEligible, planMenu } from './menu'
import { parseMoney } from './money'
import { isIban, parsePagoPa } from './pagopa'
import { buildWalls, overlapping, subtract, union } from './plan'
import { applyFacts, matchBill, parseBillText } from './readBill'
import { SEED_RECIPES } from './recipes'
import { measureScan, turnedBox } from './scanGeometry'
import { DEFAULT_PREFS } from './seed'
import { afterChore, expectedCost, nextJob } from './todo'
import type { Bill, Chore, Job, MenuPrefs, PantryItem, Recipe, Room } from './types'

const rec = { id: 'x', updatedAt: 0 }
const pantry = (name: string, qty: number, unit: PantryItem['unit'], more: Partial<PantryItem> = {}): PantryItem =>
  ({ id: name + (more.expires ?? ''), updatedAt: 0, name, qty, unit, place: 'dispensa', ...more })
const recipe = (title: string): Recipe => SEED_RECIPES.find((r) => r.title === title)!
const bill = (b: Partial<Bill>): Bill =>
  ({ ...rec, title: '', category: 'altro', amount: 100, due: '2026-01-01', everyMonths: 0, method: 'carta', split: true, ...b })

describe('date', () => {
  it('resta nel mese giusto e non slitta dopo febbraio', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2027-02-28', 1, 31)).toBe('2027-03-31')
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15')
  })
  it('conta i giorni attraverso il cambio dell’ora', () => {
    expect(diffDays('2027-03-29', '2027-03-27')).toBe(2)
    expect(relative('2027-03-29', '2027-03-28')).toBe('domani')
  })
})

describe('importi', () => {
  it('legge i formati italiani', () => {
    expect(parseMoney('1.234,50 €')).toBe(123450)
    expect(parseMoney('12,5')).toBe(1250)
    expect(parseMoney('1.200')).toBe(120000)
    expect(parseMoney('12.50')).toBe(1250)
    expect(parseMoney('abc')).toBeNull()
  })
})

describe('ingredienti', () => {
  it('interpreta le righe scritte a mano', () => {
    expect(parseIngredient('200 g di pasta')).toEqual({ name: 'Pasta corta', qty: 200, unit: 'g' })
    expect(parseIngredient('1/2 cipolla')).toEqual({ name: 'Cipolla', qty: 0.5, unit: 'pz' })
    expect(parseIngredient('1,5 l latte')).toEqual({ name: 'Latte', qty: 1.5, unit: 'l' })
    expect(parseIngredient('sale q.b.')).toEqual({ name: 'Sale', qty: 0, unit: 'qb' })
    expect(parseIngredient('2 uova')).toEqual({ name: 'Uova', qty: 2, unit: 'pz' })
    expect(parseIngredient('')).toBeNull()
  })
  it('le ricette di partenza usano solo ingredienti a catalogo, con l’unità del catalogo', () => {
    for (const r of SEED_RECIPES)
      for (const i of r.ingredients) {
        expect(lookup(i.name), `${r.title}: ${i.name}`).toBeDefined()
        expect(i.unit, `${r.title}: ${i.name}`).toBe(lookup(i.name)!.unit)
      }
    expect(new Set(SEED_RECIPES.map((r) => r.id)).size).toBe(SEED_RECIPES.length)
  })
  it('nel catalogo nessun nome è ambiguo', () => {
    const names = CATALOG.flatMap((e) => [e.name, ...e.aliases].map(normalize))
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
  })
  it('formatta le quantità', () => {
    expect(formatQty(1500, 'g')).toBe('1,5 kg')
    expect(formatQty(0.5, 'l')).toBe('500 ml')
  })
})

describe('menù', () => {
  const prefs: MenuPrefs = { ...DEFAULT_PREFS }
  it('rispetta passi, tempo, dieta e ingredienti sgraditi', () => {
    expect(isEligible(recipe('Parmigiana di melanzane'), { ...prefs, maxMinutes: 90, maxSteps: 5 })).toBe(false)
    expect(isEligible(recipe('Parmigiana di melanzane'), { ...prefs, maxMinutes: 90, maxSteps: 6 })).toBe(true)
    expect(isEligible(recipe('Risotto ai funghi'), { ...prefs, avoid: ['funghi'] })).toBe(false)
    expect(fitsDiet(recipe('Spaghetti alla carbonara').ingredients, 'vegetariano')).toBe(false)
    expect(fitsDiet(recipe('Vellutata di zucca').ingredients, 'vegano')).toBe(true)
    expect(fitsDiet(recipe('Vellutata di zucca').ingredients, 'senza glutine')).toBe(false)
  })
  it('un ingrediente sconosciuto non passa mai un filtro di dieta', () => {
    expect(fitsDiet([{ name: 'Salsa misteriosa', qty: 1, unit: 'pz' }], 'senza glutine')).toBe(false)
  })
  it('sceglie il numero richiesto variando i gruppi e tiene i bloccati', () => {
    const picked = planMenu({ recipes: SEED_RECIPES, prefs, pantry: [], now: '2026-12-27', keep: [recipe('Pasta al pomodoro e basilico').id], random: () => 0.5 })
    expect(picked).toHaveLength(4)
    expect(new Set(picked.map((r) => r.group)).size).toBe(4)
    expect(picked.some((r) => r.group === 'pasta')).toBe(false)
  })
  it('preferisce ciò che sta per scadere', () => {
    const [first] = planMenu({ recipes: SEED_RECIPES, prefs: { ...prefs, count: 1 }, pantry: [pantry('Zucca', 700, 'g', { expires: '2026-12-28' })], now: '2026-12-27', random: () => 0 })
    expect(first.title).toBe('Vellutata di zucca')
  })
})

describe('lista della spesa', () => {
  const meals = [{ recipe: recipe('Spaghetti alla carbonara'), servings: 2 }, { recipe: recipe('Frittata di zucchine'), servings: 2 }]
  const need = (list: ReturnType<typeof computeNeeds>, name: string) => list.find((n) => n.name === name)
  it('somma le ricette e toglie quello che c’è', () => {
    const list = computeNeeds(meals, [pantry('uova', 3, 'pz'), pantry('Spaghetti', 1, 'kg'), pantry('Sale', 1, 'kg')])
    expect(need(list, 'Uova')?.qty).toBe(5)
    expect(need(list, 'Spaghetti')).toBeUndefined()
    expect(need(list, 'Sale')).toBeUndefined()
    expect(need(list, 'Pepe')?.unit).toBe('qb')
  })
  it('scala le dosi per persona', () => {
    expect(need(computeNeeds([{ ...meals[0], servings: 4 }], []), 'Spaghetti')?.qty).toBe(360)
  })
  it('segnala le unità non confrontabili', () => {
    expect(need(computeNeeds(meals, [pantry('Guanciale', 1, 'pz')]), 'Guanciale')).toMatchObject({ qty: 80, check: true })
  })
  it('aggiunge le scorte minime, sul totale delle confezioni', () => {
    expect(need(computeNeeds([], [pantry('Caffè', 150, 'g', { min: 250 })]), 'Caffè')?.qty).toBe(100)
    expect(computeNeeds([], [pantry('Latte', 0.5, 'l', { min: 1 }), pantry('Latte', 1, 'l', { expires: '2027-01-02', min: 1 })])).toEqual([])
  })
  it('cucinando consuma prima quello che scade prima', () => {
    const out = deductFromPantry(meals[1].recipe, 2, [pantry('Uova', 6, 'pz', { expires: '2027-01-10' }), pantry('Uova', 2, 'pz', { expires: '2027-01-01' })])
    expect(out.map((p) => [p.expires, p.qty])).toEqual([['2027-01-01', 0], ['2027-01-10', 3]])
  })
})

describe('conti', () => {
  it('crea la scadenza successiva stimando le bollette variabili', () => {
    const old = bill({ id: 'o', category: 'luce', amount: 8000, paidAt: '2026-10-01' })
    const next = nextBill(bill({ id: 'n', category: 'luce', amount: 10000, due: '2026-12-20', everyMonths: 2, paidAt: '2026-12-18', noticeCode: '1' }), [old])
    expect(next).toMatchObject({ due: '2027-02-20', amount: 9000, estimated: true })
    expect(next).not.toHaveProperty('paidAt')
    expect(next).not.toHaveProperty('noticeCode')
    expect(nextBill(bill({}), [])).toBeNull()
  })
  it('calcola chi deve quanto e il conguaglio azzera', () => {
    const list = [bill({ amount: 10000, paidBy: 'a', paidAt: '2026-12-01' }), bill({ amount: 4000, paidBy: 'b', paidAt: '2026-12-02' }), bill({ amount: 999, paidBy: 'b', paidAt: '2026-12-02', split: false }), bill({ amount: 5000 })]
    expect(settlement(list)).toEqual({ from: 'b', to: 'a', amount: 3000 })
    expect(balance([...list, bill({ category: 'conguaglio', amount: 3000, paidBy: 'b', paidAt: '2026-12-03', split: false })])).toBe(0)
  })
  it('i conguagli non sono spese', () => {
    expect(monthlyTotals([bill({ category: 'conguaglio', paidAt: '2026-12-03' }), bill({ paidAt: '2026-12-03' })], '2026-12-27', 2)).toEqual([{ month: '2026-11', total: 0 }, { month: '2026-12', total: 100 }])
  })
  it('prevede la fine della bombola', () => {
    const g = (d: string) => bill({ category: 'bombola', paidAt: d })
    expect(gasForecast([g('2026-10-01'), g('2026-11-10'), g('2026-12-20')], '2026-12-30')).toMatchObject({ avgDays: 40, emptyOn: '2027-01-29', left: 0.75 })
    expect(gasForecast([g('2026-10-01')], '2026-12-30')?.avgDays).toBeNull()
  })
})

describe('pagoPA e IBAN', () => {
  it('legge il QR senza perdere gli zeri iniziali', () => {
    expect(parsePagoPa('PAGOPA|002|001234567890123456|01234567890|8390')).toEqual({ noticeCode: '001234567890123456', creditorCf: '01234567890', amount: 8390 })
    expect(parsePagoPa('PAGOPA|002|123|01234567890|8390')).toBeNull()
    expect(parsePagoPa('https://example.com')).toBeNull()
  })
  it('valida gli IBAN', () => {
    expect(isIban('IT60 X054 2811 1010 0000 0123 456')).toBe(true)
    expect(isIban('IT60 X054 2811 1010 0000 0123 457')).toBe(false)
  })
})

describe('da fare', () => {
  it('ruota il turno e ricalcola la data da quando è stata fatta', () => {
    const c: Chore = { ...rec, title: '', everyDays: 7, nextDue: '2026-12-20', assignee: 'a', rotate: true, minutes: 1 }
    expect(afterChore(c, 'a', '2026-12-27')).toMatchObject({ nextDue: '2027-01-03', assignee: 'b' })
    expect(afterChore({ ...c, rotate: false }, 'b', '2026-12-27').assignee).toBe('a')
  })
  it('usa il preventivo accettato e ripropone i controlli periodici', () => {
    const j: Job = { ...rec, title: '', priority: 'alta', status: 'programmato', everyMonths: 12, budget: 9000, quotes: [{ id: '1', supplier: '', amount: 7000, accepted: false }, { id: '2', supplier: '', amount: 8500, accepted: true }] }
    expect(expectedCost(j)).toBe(8500)
    expect(nextJob({ ...j, status: 'fatto', finalCost: 8800 }, '2026-12-27')).toMatchObject({ due: '2027-12-27', budget: 8800, quotes: [], status: 'da fare' })
  })
})

describe('pianta', () => {
  const room = (id: string, kind: Room['kind'], x: number, z: number, w: number, d: number): Room => ({ id, updatedAt: 0, name: id, kind, x, z, w, d })
  it('unisce e sottrae intervalli', () => {
    expect(union([[3, 5], [0, 2], [2, 3]])).toEqual([[0, 5]])
    expect(subtract([[0, 10]], [[2, 3], [9, 12]])).toEqual([[0, 2], [3, 9]])
  })
  it('due stanze confinanti hanno un solo muro, con un varco se serve', () => {
    const shared = (b: Room['kind']) => buildWalls([room('1', 'camera', 0, 0, 3, 3), room('2', b, 3, 0, 3, 3)]).filter((w) => w.axis === 'z' && w.at === 3)
    expect(shared('camera')).toHaveLength(1)
    expect(shared('corridoio')).toHaveLength(2)
  })
  it('trova le stanze sovrapposte ma non quelle solo affiancate', () => {
    expect(overlapping([room('1', 'camera', 0, 0, 3, 3), room('2', 'bagno', 3, 0, 3, 3)]).size).toBe(0)
    expect(overlapping([room('1', 'camera', 0, 0, 3, 3), room('2', 'bagno', 2, 0, 3, 3)]).size).toBe(2)
  })
})

describe('calendario', () => {
  it('produce righe valide e testo protetto', () => {
    const ics = buildIcs([{ uid: '1', date: '2026-12-31', title: 'Luce, gas; acqua', note: 'à'.repeat(80) }], new Date('2026-12-27T10:00:00Z'))
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(ics).toContain('SUMMARY:Luce\\, gas\\; acqua')
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  })
})

describe('lettura delle bollette', () => {
  const luce = 'Enel Energia S.p.A. Mercato libero dell’energia Fornitura di energia elettrica POD IT001E12345678 Consumo 312 kWh Periodo 01/10/2026 - 30/11/2026 Totale da pagare entro il 15/01/2027 € 1.083,97 IVA 10,00 %'
  it('riconosce tipo, fornitore, importo e scadenza', () => {
    expect(parseBillText(luce)).toEqual({ amount: 108397, due: '2027-01-15', category: 'luce', supplier: 'Enel Energia' })
  })
  it('legge le date scritte a parole e gli importi prima del simbolo', () => {
    expect(parseBillText('Servizio idrico integrato Importo da pagare: 64,20 € Scadenza: 5 febbraio 2027')).toMatchObject({ amount: 6420, due: '2027-02-05', category: 'acqua' })
  })
  it('non inventa: senza indizi lascia vuoto', () => {
    expect(parseBillText('Ciao, ci vediamo sabato alle 20,30?')).toEqual({ amount: undefined, due: undefined, category: undefined, supplier: undefined })
    expect(parseBillText('scadenza 45/13/2026').due).toBeUndefined()
  })
  it('non scambia parole comuni per fornitori', () => {
    expect(parseBillText('ultima data utile, il cliente ama la timidezza').supplier).toBeUndefined()
  })
  it('trova la scadenza stimata da aggiornare e conserva la ricorrenza', () => {
    const open = [bill({ id: '1', category: 'acqua', due: '2027-01-01' }), bill({ id: '2', category: 'luce', due: '2027-01-10', estimated: true, everyMonths: 2, amount: 8000 }), bill({ id: '3', category: 'luce', paidAt: '2026-11-01' })]
    const facts = parseBillText(luce)
    const match = matchBill(facts, open)!
    expect(match.id).toBe('2')
    expect(applyFacts(facts, match)).toMatchObject({ id: '2', amount: 108397, due: '2027-01-15', estimated: false, everyMonths: 2 })
    expect(matchBill({}, open)).toBeUndefined()
  })
  it('se c’è il QR, importo e codici vengono da lì', () => {
    const notice = parsePagoPa('PAGOPA|002|001234567890123456|01234567890|8390')!
    expect(applyFacts({ amount: 100, notice }, {})).toMatchObject({ amount: 8390, method: 'pagopa', noticeCode: '001234567890123456' })
  })
})

describe('scansione LiDAR', () => {
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d]
  it('trova l’inclinazione dei muri e la quota del pavimento', () => {
    const t = (20 * Math.PI) / 180
    const at = (x: number, y: number, z: number) => [x * Math.cos(t) - z * Math.sin(t), y, x * Math.sin(t) + z * Math.cos(t)]
    const wall = (x0: number, z0: number, x1: number, z1: number) => quad(at(x0, -1.2, z0), at(x1, -1.2, z1), at(x1, 1.5, z1), at(x0, 1.5, z0))
    const floor = quad(at(0, -1.2, 0), at(0, -1.2, 5), at(8, -1.2, 5), at(8, -1.2, 0))
    const table = quad(at(1, -0.45, 1), at(1, -0.45, 2), at(2, -0.45, 2), at(2, -0.45, 1))
    // Un frammento sotto il pavimento, come capita nelle scansioni vere.
    const noise = quad([0, -2, 0], [0, -2, 0.2], [0.2, -2, 0.2], [0.2, -2, 0])
    const m = measureScan(new Float32Array([...wall(0, 0, 8, 0), ...wall(8, 0, 8, 5), ...wall(0, 0, 0, 5), ...floor, ...table, ...noise]), -2, 1.5)
    expect(m.wallAngle).toBeCloseTo(20, 1)
    expect(m.floor).toBeCloseTo(-1.2, 5)
  })
  it('calcola l’ingombro ruotato', () => {
    expect(turnedBox(4, 2, 90).w).toBeCloseTo(2)
    expect(turnedBox(4, 2, 0).d).toBeCloseTo(2)
  })
})
