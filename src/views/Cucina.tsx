import { Heart, Lock, LockOpen, Plus, RefreshCw, ScanBarcode, Share2, SlidersHorizontal, Trash2 } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { addMeal, cookMeal, defaultUnit, generateMenu, putAwayShopping, swapMeal, syncShopping } from '../lib/actions'
import { AISLES, aisleOf, CATALOG, displayName, fitsDiet, formatQty, ingredientLine, normalize, parseIngredient, placeOf } from '../lib/catalog'
import { diffDays, today } from '../lib/dates'
import { db, patch, remove, save, uid, useRows, useSettings } from '../lib/db'
import { isEligible, pantryCoverage } from '../lib/menu'
import { parseMoney } from '../lib/money'
import { fetchProduct } from '../lib/off'
import type { Diet, Ingredient, MenuPrefs, PantryItem, PersonId, Place, Recipe, ShoppingItem, Unit } from '../lib/types'
import { attempt, EditSheet, Empty, Page, Section, Sheet, Stepper, toast, useRoute } from '../ui/bits'
import { Due, ShoppingRow, usePeople } from '../ui/rows'

const Scanner = lazy(() => import('../ui/Scanner'))

const TABS = [
  { path: 'cucina/lista', label: 'Lista' }, { path: 'cucina/menu', label: 'Menù' }, { path: 'cucina/ricette', label: 'Ricette' }, { path: 'cucina/dispensa', label: 'Dispensa' },
]
const DIETS: Diet[] = ['vegetariano', 'vegano', 'senza glutine', 'senza lattosio']
const UNITS = ['pz', 'g', 'kg', 'ml', 'l'].map((u) => [u, u] as const)
const NAMES = CATALOG.map((e) => e.name)

export const Cucina = () => {
  const tab = useRoute()[1] ?? 'lista'
  return (
    <Page title="Cucina" tabs={TABS}>
      {tab === 'menu' ? <Menu /> : tab === 'ricette' ? <Ricette /> : tab === 'dispensa' ? <Dispensa /> : <Lista />}
    </Page>
  )
}

// ---- Lista ---------------------------------------------------------------------------
const Lista = () => {
  const items = useRows(db.shopping)
  const people = usePeople()
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<ShoppingItem | null>(null)
  const [closing, setClosing] = useState(false)
  const [receipt, setReceipt] = useState('')
  if (!items) return null
  const done = items.filter((i) => i.done)
  const missing = items.filter((i) => !i.done)

  const add = async () => {
    const parsed = parseIngredient(text)
    if (!parsed) return
    const plain = parsed.unit === 'qb'
    await save(db.shopping, {
      name: parsed.name, qty: plain ? 1 : parsed.qty, unit: plain ? 'pz' : parsed.unit, aisle: aisleOf(parsed.name), done: false, source: 'manuale',
    })
    setText('')
  }
  const share = async () => {
    const body = AISLES.flatMap((a) => {
      const list = missing.filter((i) => i.aisle === a)
      return list.length ? [`${a}:`, ...list.map((i) => `- ${i.name}, ${formatQty(i.qty, i.unit)}`), ''] : []
    }).join('\n')
    if (navigator.share) await navigator.share({ title: 'Lista della spesa', text: body }).catch(() => undefined)
    else await attempt(() => navigator.clipboard.writeText(body), 'Lista copiata.')
  }
  const finish = async (by?: PersonId) => {
    const amount = parseMoney(receipt)
    if (by && !amount) return toast('Scrivi il totale dello scontrino, per esempio 42,30.')
    const n = await putAwayShopping(by && amount ? { amount, by } : undefined)
    setClosing(false)
    setReceipt('')
    toast(`${n === 1 ? 'Un prodotto messo' : `${n} prodotti messi`} in dispensa.`)
  }

  return (
    <>
      <form className="inline-form" onSubmit={(e) => (e.preventDefault(), void attempt(add))}>
        <input aria-label="Aggiungi alla lista" placeholder="Aggiungi, per esempio 2 l latte" value={text} onChange={(e) => setText(e.target.value)} list="prodotti" enterKeyHint="done" />
        <button className="btn main" aria-label="Aggiungi"><Plus size={20} /></button>
        <datalist id="prodotti">{NAMES.map((n) => <option key={n} value={n} />)}</datalist>
      </form>
      {done.length > 0 && <button className="btn main wide" onClick={() => setClosing(true)}>Spesa fatta: metti via {done.length === 1 ? 'un prodotto' : `${done.length} prodotti`}</button>}
      {items.length === 0 && (
        <Empty text="La lista è vuota. Prepara il menù e gli ingredienti che mancano arrivano qui da soli."><a className="btn main" href="#/cucina/menu">Prepara il menù</a></Empty>
      )}
      {AISLES.map((aisle) => {
        const list = items.filter((i) => i.aisle === aisle).sort((a, b) => Number(a.done) - Number(b.done) || a.name.localeCompare(b.name))
        return list.length ? (
          <section key={aisle}><h2>{aisle}</h2><ul className="rows">{list.map((i) => <ShoppingRow key={i.id} item={i} onOpen={i.source === 'manuale' ? () => setEditing(i) : undefined} />)}</ul></section>
        ) : null
      })}
      {missing.length > 0 && <button className="btn wide" onClick={() => void share()}><Share2 size={18} />Condividi la lista</button>}

      {editing && (
        <EditSheet<ShoppingItem> title={editing.name} value={editing} onClose={() => setEditing(null)} onDelete={() => remove(db.shopping, editing.id)}
          onSave={(v) => save(db.shopping, { ...v, name: displayName(v.name) })}
          fields={[
            { k: 'name', label: 'Prodotto', type: 'text', suggest: NAMES }, { k: 'qty', label: 'Quantità', type: 'number' }, { k: 'unit', label: 'Unità', type: 'select', options: UNITS },
            { k: 'aisle', label: 'Reparto', type: 'select', options: AISLES.map((a) => [a, a]) },
          ]} />
      )}
      {closing && (
        <Sheet title="Spesa fatta" onClose={() => setClosing(false)}>
          <label className="field"><span>Totale dello scontrino</span><input inputMode="decimal" value={receipt} onChange={(e) => setReceipt(e.target.value)} placeholder="42,30" /><small>Finisce nei conti, diviso a metà.</small></label>
          <p>Chi ha pagato?</p>
          <div className="two">{people.map((p) => <button key={p.id} className="btn main" onClick={() => void attempt(() => finish(p.id))}>{p.name}</button>)}</div>
          <button className="btn plain" onClick={() => void attempt(() => finish())}>Metti via senza segnare la spesa</button>
        </Sheet>
      )}
    </>
  )
}

// ---- Menù -----------------------------------------------------------------------------
const Menu = () => {
  const settings = useSettings()
  const meals = useRows(db.meals)
  const recipes = useRows(db.recipes)
  const pantry = useRows(db.pantry)
  const [open, setOpen] = useState<{ recipe: Recipe; servings: number } | null>(null)
  const [tuning, setTuning] = useState(false)
  const [avoid, setAvoid] = useState('')
  if (!settings || !meals || !recipes || !pantry) return null
  const { prefs } = settings
  const set = (p: Partial<MenuPrefs>) => void patch(db.settings, 'main', { prefs: { ...prefs, ...p } })
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const eligible = recipes.filter((r) => isEligible(r, prefs)).length
  const list = meals.filter((m) => !m.cookedAt).sort((a, b) => a.order - b.order)
  const groups = [...new Set(recipes.map((r) => r.group))].sort()

  const generate = () =>
    attempt(async () => {
      const n = await generateMenu()
      const have = list.filter((m) => m.locked).length + n
      toast(have < prefs.count ? `Con questi filtri trovo solo ${have} ricette. Allarga passi, tempo o gusti.` : 'Menù pronto e lista della spesa aggiornata.')
    })

  return (
    <>
      <section>
        <div className="sec-head"><span>Quante ricette</span><Stepper label="Ricette" value={prefs.count} min={1} max={14} onChange={(count) => set({ count })} /></div>
        <div className="sec-head"><span>Passi al massimo per ricetta</span><Stepper label="Passi" value={prefs.maxSteps} min={2} max={10} onChange={(maxSteps) => set({ maxSteps })} /></div>
        <div className="actions">
          <button className="btn main grow" onClick={() => void generate()}><RefreshCw size={18} />{list.length ? 'Rifai il menù' : 'Proponi il menù'}</button>
          <button className="btn" onClick={() => setTuning(true)}><SlidersHorizontal size={18} />Gusti</button>
        </div>
        <p className="small muted">{eligible} ricette su {recipes.length} vanno bene per {prefs.servings === 1 ? 'una persona' : `${prefs.servings} persone`} con i vostri gusti.</p>
      </section>

      {list.length === 0 ? (
        <Empty text="Scegli quante ricette vuoi cucinare. Il menù privilegia quello che avete già in casa e quello che scade prima." />
      ) : (
        <ul className="rows">
          {list.map((m) => {
            const r = recipes.find((x) => x.id === m.recipeId)
            if (!r) return null
            return (
              <li key={m.id} style={{ flexWrap: 'wrap' }}>
                <button className="grow" onClick={() => setOpen({ recipe: r, servings: m.servings })}>
                  <strong>{r.title}</strong>
                  <span className="small muted">{r.minutes} min, {r.steps.length} passi, in casa il {Math.round(pantryCoverage(r, pantry) * 100)}%</span>
                </button>
                <div style={{ display: 'flex' }}>
                  <button className="icon-btn" aria-pressed={m.locked} aria-label={m.locked ? `Sblocca ${r.title}` : `Tieni ${r.title}`} onClick={() => void patch(db.meals, m.id, { locked: !m.locked })}>{m.locked ? <Lock size={20} /> : <LockOpen size={20} />}</button>
                  <button className="icon-btn" aria-label={`Cambia ${r.title}`} onClick={() => void attempt(async () => { if (!(await swapMeal(m.id))) toast('Nessun’altra ricetta rispetta i vostri gusti.') })}><RefreshCw size={20} /></button>
                  <button className="icon-btn" aria-label={`Togli ${r.title}`} onClick={() => void attempt(async () => { await remove(db.meals, m.id); await syncShopping() })}><Trash2 size={20} /></button>
                  <button className="btn" onClick={() => void attempt(() => cookMeal(m.id), 'Buon appetito. Ho scalato gli ingredienti dalla dispensa.')}>Cucinato</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {list.length > 0 && <a className="btn wide" href="#/cucina/lista">Vai alla lista della spesa</a>}

      {open && <RecipeSheet recipe={open.recipe} servings={open.servings} onClose={() => setOpen(null)} />}
      {tuning && (
        <Sheet title="Gusti e limiti" onClose={() => setTuning(false)}>
          <div className="sec-head" style={{ position: 'static', margin: 0, padding: 0 }}><span>Persone</span><Stepper label="Persone" value={prefs.servings} min={1} max={8} onChange={(servings) => set({ servings })} /></div>
          <div className="sec-head" style={{ position: 'static', margin: 0, padding: 0 }}><span>Tempo al massimo</span><Stepper label="Minuti" value={prefs.maxMinutes} min={10} max={120} step={5} format={(n) => `${n}′`} onChange={(maxMinutes) => set({ maxMinutes })} /></div>
          <div className="field"><span>Alimentazione</span>
            <div className="chips">{DIETS.map((d) => <button key={d} className="chip" aria-pressed={prefs.diet.includes(d)} onClick={() => set({ diet: toggle(prefs.diet, d) })}>{d}</button>)}</div>
            <small>Calcolata dagli ingredienti. In caso di allergie controllate sempre le etichette.</small>
          </div>
          <div className="field"><span>Più spesso</span><div className="chips">{groups.map((g) => <button key={g} className="chip" aria-pressed={prefs.likes.includes(g)} onClick={() => set({ likes: toggle(prefs.likes, g) })}>{g}</button>)}</div></div>
          <div className="field"><span>Mai con</span>
            {prefs.avoid.length > 0 && <div className="chips">{prefs.avoid.map((a) => <button key={a} className="chip" aria-label={`Togli ${a}`} onClick={() => set({ avoid: prefs.avoid.filter((x) => x !== a) })}>{a} ×</button>)}</div>}
            <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const v = avoid.trim().toLowerCase(); if (v && !prefs.avoid.includes(v)) set({ avoid: [...prefs.avoid, v] }); setAvoid('') }}>
              <input aria-label="Ingrediente da evitare" placeholder="funghi, acciughe…" value={avoid} onChange={(e) => setAvoid(e.target.value)} /><button className="btn">Aggiungi</button>
            </form>
          </div>
          <button className="btn main" onClick={() => (setTuning(false), void generate())}>Rifai il menù</button>
        </Sheet>
      )}
    </>
  )
}

const RecipeSheet = ({ recipe, servings, onClose, onEdit }: { recipe: Recipe; servings: number; onClose: () => void; onEdit?: () => void }) => {
  const [n, setN] = useState(servings)
  return (
    <Sheet title={recipe.title} onClose={onClose}>
      <p className="muted">{recipe.minutes} minuti, {recipe.steps.length} passi{DIETS.filter((d) => fitsDiet(recipe.ingredients, d)).map((d) => `, ${d}`)}</p>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><h3>Ingredienti</h3><Stepper label="Persone" value={n} min={1} max={8} format={(v) => `per ${v}`} onChange={setN} /></div>
      <ul className="rows">{recipe.ingredients.map((i, k) => <li key={k} style={{ minHeight: 44 }}><span className="grow">{i.name}</span><span className="muted num">{formatQty((i.qty * n) / recipe.servings, i.unit)}</span></li>)}</ul>
      <h3>Preparazione</h3>
      <ol className="steps">{recipe.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
      {onEdit && (
        <div className="actions">
          <button className="btn main grow" onClick={() => void attempt(async () => { await addMeal(recipe); onClose() }, 'Aggiunta al menù.')}>Aggiungi al menù</button>
          <button className="btn" onClick={onEdit}>Modifica</button>
        </div>
      )}
    </Sheet>
  )
}

// ---- Ricette ---------------------------------------------------------------------------
type RecipeForm = { title: string; group: string; minutes: number; servings: number; ingredients: string; steps: string }

const Ricette = () => {
  const recipes = useRows(db.recipes)
  const settings = useSettings()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Recipe | null>(null)
  const [editing, setEditing] = useState<Partial<Recipe> | null>(null)
  if (!recipes || !settings) return null
  const q = normalize(query)
  const list = recipes
    .filter((r) => !q || normalize(`${r.title} ${r.group} ${r.ingredients.map((i) => i.name).join(' ')}`).includes(q))
    .sort((a, b) => Number(b.favorite ?? false) - Number(a.favorite ?? false) || a.title.localeCompare(b.title))

  const store = async (v: RecipeForm) => {
    const ingredients = v.ingredients.split('\n').map(parseIngredient).filter((i): i is Ingredient => i !== null)
    const steps = v.steps.split('\n').map((s) => s.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean)
    if (!ingredients.length || !steps.length) throw new Error('Servono almeno un ingrediente e un passo.')
    await save(db.recipes, { ...editing, ...v, group: v.group.trim().toLowerCase(), servings: Math.max(1, v.servings), ingredients, steps, custom: true } as Recipe)
    await syncShopping()
  }

  return (
    <>
      <div className="inline-form">
        <input type="search" aria-label="Cerca una ricetta" placeholder="Cerca per nome o ingrediente" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn main" onClick={() => setEditing({ servings: 2, minutes: 30, group: 'pasta' })}><Plus size={18} />Nuova</button>
      </div>
      {list.length === 0 && <Empty text="Nessuna ricetta corrisponde alla ricerca." />}
      <ul className="rows">
        {list.map((r) => (
          <li key={r.id}>
            <button className="grow" onClick={() => setOpen(r)}><strong>{r.title}</strong><span className="small muted">{r.group}, {r.minutes} min, {r.steps.length} passi</span></button>
            <button className="icon-btn" aria-pressed={r.favorite === true} aria-label={`Preferita: ${r.title}`} onClick={() => void patch(db.recipes, r.id, { favorite: !r.favorite })}><Heart size={21} fill={r.favorite ? 'currentColor' : 'none'} className={r.favorite ? 'bad' : ''} /></button>
          </li>
        ))}
      </ul>
      {open && <RecipeSheet recipe={open} servings={settings.prefs.servings} onClose={() => setOpen(null)} onEdit={() => (setEditing(open), setOpen(null))} />}
      {editing && (
        <EditSheet<RecipeForm> title={editing.id ? 'Modifica ricetta' : 'Nuova ricetta'} onClose={() => setEditing(null)} onSave={store}
          onDelete={editing.id ? async () => { await remove(db.recipes, editing.id!); await syncShopping() } : undefined}
          value={{ title: editing.title, group: editing.group, minutes: editing.minutes, servings: editing.servings, ingredients: editing.ingredients?.map(ingredientLine).join('\n'), steps: editing.steps?.join('\n') }}
          fields={[
            { k: 'title', label: 'Nome', type: 'text' }, { k: 'group', label: 'Tipo di piatto', type: 'text', suggest: [...new Set(recipes.map((r) => r.group))] },
            { k: 'servings', label: 'Dosi per quante persone', type: 'number' }, { k: 'minutes', label: 'Minuti', type: 'number' },
            { k: 'ingredients', label: 'Ingredienti, uno per riga', type: 'area', hint: 'Per esempio: 200 g pasta, 2 uova, sale q.b.' }, { k: 'steps', label: 'Passi, uno per riga', type: 'area' },
          ]} />
      )}
    </>
  )
}

// ---- Dispensa ----------------------------------------------------------------------------
const PLACES: [Place, string][] = [['frigo', 'Frigorifero'], ['freezer', 'Freezer'], ['dispensa', 'Dispensa']]

const Dispensa = () => {
  const items = useRows(db.pantry)
  const [editing, setEditing] = useState<Partial<PantryItem> | null>(null)
  const [scanning, setScanning] = useState(false)
  if (!items) return null

  const fromBarcode = (code: string) => {
    if (!/^\d{8}$|^\d{13}$/.test(code)) return 'Questo non è un codice a barre di un prodotto.'
    setScanning(false)
    void attempt(async () => {
      const found = await fetchProduct(code).catch((err: unknown) => {
        toast(err instanceof Error && !(err instanceof TypeError) ? err.message : 'Sei senza rete: scrivi il prodotto a mano.')
        return undefined
      })
      if (found === null) toast('Prodotto non trovato: scrivilo a mano.')
      setEditing(found ? { ...found, place: placeOf(found.name) } : { qty: 1, unit: 'pz', place: 'dispensa' })
    })
    return null
  }

  return (
    <>
      <div className="actions">
        <button className="btn main grow" onClick={() => setEditing({ qty: 1, unit: 'pz', place: 'frigo' })}><Plus size={18} />Aggiungi</button>
        <button className="btn grow" onClick={() => setScanning(true)}><ScanBarcode size={18} />Codice a barre</button>
      </div>
      {items.length === 0 && <Empty text="Segna quello che c’è in frigo e in dispensa: il menù partirà da lì e la lista conterrà solo quello che manca." />}
      {PLACES.map(([place, title]) => {
        const list = items.filter((i) => i.place === place).sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || a.name.localeCompare(b.name))
        return list.length ? (
          <Section key={place} title={title}>
            <ul className="rows">
              {list.map((i) => (
                <li key={i.id}>
                  <button className="grow" onClick={() => setEditing(i)}>
                    <strong>{i.name}</strong>
                    <span className="small">{i.qty <= 0 ? <span className="warn">finito, è in lista</span> : i.expires ? <Due date={i.expires} prefix={diffDays(i.expires, today()) >= 0 ? 'scade ' : ''} /> : i.min ? <span className="muted">scorta minima {formatQty(i.min, i.unit)}</span> : null}</span>
                  </button>
                  <span className="num">{formatQty(i.qty, i.unit)}</span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null
      })}
      {editing && (
        <EditSheet<PantryItem> title={editing.id ? 'Modifica prodotto' : 'Nuovo prodotto'} value={editing} onClose={() => setEditing(null)}
          onSave={async (v) => { await save(db.pantry, { ...v, id: v.id ?? uid(), name: displayName(v.name) }); await syncShopping() }}
          onDelete={editing.id ? async () => { await remove(db.pantry, editing.id!); await syncShopping() } : undefined}
          fields={[
            { k: 'name', label: 'Prodotto', type: 'text', suggest: NAMES }, { k: 'qty', label: 'Quantità', type: 'number' }, { k: 'unit', label: 'Unità', type: 'select', options: UNITS },
            { k: 'place', label: 'Dove', type: 'select', options: PLACES }, { k: 'expires', label: 'Scadenza', type: 'date', optional: true },
            { k: 'min', label: 'Scorta minima', type: 'number', optional: true, hint: 'Sotto questa quantità finisce da solo nella lista della spesa.' },
          ]}>
          {(draft, set) => {
            const unit = defaultUnit(String(draft.name)) as Unit
            return !editing.id && draft.name && unit !== 'qb' && unit !== draft.unit && draft.qty === '1' ? (
              <button className="chip" type="button" onClick={() => set('unit', unit)}>Nelle ricette si misura in {unit}: usa {unit}</button>
            ) : null
          }}
        </EditSheet>
      )}
      {scanning && (
        <Suspense fallback={null}>
          <Scanner title="Codice a barre" formats={['ean_13', 'ean_8']} hint="Inquadra il codice sulla confezione. Nome e quantità arrivano da Open Food Facts." onCode={fromBarcode} onClose={() => setScanning(false)} />
        </Suspense>
      )}
    </>
  )
}

