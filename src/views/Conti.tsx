import { Copy, FileText, Plus, QrCode } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { payBill } from '../lib/actions'
import { byCategory, CATEGORIES, estimateAmount, gasForecast, monthlyTotals, settlement } from '../lib/bills'
import { addDays, monthKey, monthLabel, relative, shortDate, today } from '../lib/dates'
import { db, remove, save, useRows } from '../lib/db'
import { money, moneyInput, moneyShort, parseMoney } from '../lib/money'
import { isIban, parsePagoPa, spaced } from '../lib/pagopa'
import type { Bill, BillCategory, Doc, PayMethod, PersonId } from '../lib/types'
import { attempt, EditSheet, Empty, Page, Section, Sheet, toast, useRoute, type FieldDef } from '../ui/bits'
import { BillRow, nameOf, usePeople } from '../ui/rows'
import { AddDocuments, Archivio, DocSheet } from './Archivio'

const Scanner = lazy(() => import('../ui/Scanner'))

const TABS = [{ path: 'conti/scadenze', label: 'Scadenze' }, { path: 'conti/archivio', label: 'Archivio' }, { path: 'conti/riepilogo', label: 'Riepilogo' }, { path: 'conti/bombola', label: 'Bombola' }]
const METHODS: [PayMethod, string][] = [['pagopa', 'Avviso pagoPA'], ['bonifico', 'Bonifico'], ['addebito', 'Addebito automatico'], ['carta', 'Carta'], ['contanti', 'Contanti']]
const EVERY: [string, string][] = [['0', 'Una volta sola'], ['1', 'Ogni mese'], ['2', 'Ogni 2 mesi'], ['3', 'Ogni 3 mesi'], ['4', 'Ogni 4 mesi'], ['6', 'Ogni 6 mesi'], ['12', 'Ogni anno']]
const categories = (Object.entries(CATEGORIES) as [BillCategory, string][]).filter(([k]) => k !== 'conguaglio')

const copy = (text: string, what: string) => void attempt(() => navigator.clipboard.writeText(text), `${what} copiato.`)

export const Conti = () => {
  const tab = useRoute()[1] ?? 'scadenze'
  const bills = useRows(db.bills)
  return (
    <Page title="Conti" tabs={TABS}>
      {bills && (tab === 'archivio' ? <Archivio bills={bills} /> : tab === 'riepilogo' ? <Riepilogo bills={bills} /> : tab === 'bombola' ? <Bombola bills={bills} /> : <Scadenze bills={bills} />)}
    </Page>
  )
}

const billFields = (paid: boolean, names: [string, string][]): FieldDef[] => [
  { k: 'title', label: 'Nome', type: 'text' },
  { k: 'category', label: 'Categoria', type: 'select', options: categories },
  { k: 'amount', label: 'Importo in euro', type: 'money' },
  ...(paid
    ? ([{ k: 'paidAt', label: 'Pagata il', type: 'date' }, { k: 'paidBy', label: 'Chi ha pagato', type: 'select', options: names }] satisfies FieldDef[])
    : ([{ k: 'due', label: 'Scadenza', type: 'date' }, { k: 'everyMonths', label: 'Si ripete', type: 'select', options: EVERY, numeric: true }] satisfies FieldDef[])),
  { k: 'method', label: 'Come si paga', type: 'select', options: METHODS },
  { k: 'noticeCode', label: 'Codice avviso', type: 'text', optional: true, show: (d) => d.method === 'pagopa' },
  { k: 'creditorCf', label: 'Codice fiscale dell’ente', type: 'text', optional: true, show: (d) => d.method === 'pagopa' },
  { k: 'payee', label: 'Beneficiario', type: 'text', optional: true, show: (d) => d.method === 'bonifico' },
  { k: 'iban', label: 'IBAN', type: 'text', optional: true, show: (d) => d.method === 'bonifico' },
  { k: 'split', label: 'Da dividere a metà', type: 'check' },
]

export const BillSheet = ({ value, bills, onClose, onSaved }: { value: Partial<Bill>; bills: Bill[]; onClose: () => void; onSaved?: (id: string) => Promise<unknown> }) => {
  const people = usePeople()
  const paid = value.paidAt !== undefined
  return (
    <EditSheet<Bill> title={value.id ? 'Modifica' : paid ? 'Spesa già pagata' : 'Nuova scadenza'} value={value} onClose={onClose} fields={billFields(paid, people.map((p) => [p.id, p.name]))}
      onDelete={value.id ? () => remove(db.bills, value.id!) : undefined}
      onSave={async (v) => {
        if (v.iban && v.method === 'bonifico' && !isIban(v.iban)) throw new Error('Questo IBAN non è valido: controlla le cifre.')
        const changed = v.amount !== value.amount || !value.id
        const id = await save(db.bills, { ...v, due: v.due ?? v.paidAt!, everyMonths: v.everyMonths ?? 0, anchorDay: v.due === value.due ? v.anchorDay : undefined, estimated: changed ? false : v.estimated })
        await onSaved?.(id)
      }}>
      {(draft, set) => {
        const guess = !draft.amount && !paid ? estimateAmount(draft.category as BillCategory, bills) : null
        return guess ? <button type="button" className="chip" onClick={() => set('amount', moneyInput(guess))}>Di solito sono {money(guess)}: usa questo</button> : null
      }}
    </EditSheet>
  )
}

const CopyRow = ({ label, value, raw }: { label: string; value: string; raw?: string }) => (
  <li><div className="grow"><span className="small muted">{label}</span><strong className="num">{value}</strong></div>
    <button className="btn" aria-label={`Copia ${label.toLowerCase()}`} onClick={() => copy(raw ?? value, label)}><Copy size={18} />Copia</button></li>
)

/** L'app prepara il pagamento; i soldi si muovono solo dall'app della banca o da pagoPA. */
const PaySheet = ({ bill, onClose, onEdit }: { bill: Bill; onClose: () => void; onEdit: () => void }) => {
  const people = usePeople()
  const docs = (useRows(db.docs) ?? []).filter((d) => d.billId === bill.id)
  const [open, setOpen] = useState<Doc | null>(null)
  const [amount, setAmount] = useState(moneyInput(bill.amount))
  const pay = (by: PersonId) =>
    attempt(async () => {
      const cents = parseMoney(amount)
      if (!cents) throw new Error('Scrivi l’importo pagato, per esempio 83,90.')
      await payBill(bill, by, cents)
      onClose()
      toast(bill.everyMonths ? 'Pagata. La prossima scadenza è già segnata.' : 'Pagata.')
    })
  const details = bill.method === 'pagopa' ? bill.noticeCode || bill.creditorCf : bill.method === 'bonifico' ? bill.iban : undefined
  return (
    <Sheet title={bill.title} onClose={onClose}>
      <p className="muted">{bill.due < today() ? 'Scaduta' : 'Scade'} {relative(bill.due)}. {METHODS.find(([m]) => m === bill.method)![1]}.</p>
      {details && (
        <ul className="rows">
          {bill.method === 'pagopa' && bill.noticeCode && <CopyRow label="Codice avviso" value={spaced(bill.noticeCode)} raw={bill.noticeCode} />}
          {bill.method === 'pagopa' && bill.creditorCf && <CopyRow label="Codice fiscale ente" value={bill.creditorCf} />}
          {bill.method === 'bonifico' && bill.payee && <CopyRow label="Beneficiario" value={bill.payee} />}
          {bill.method === 'bonifico' && bill.iban && <CopyRow label="IBAN" value={spaced(bill.iban.replace(/\s/g, ''))} raw={bill.iban.replace(/\s/g, '')} />}
          {bill.method === 'bonifico' && <CopyRow label="Causale" value={`${bill.title} ${monthLabel(monthKey(bill.due), 'long')}`} />}
        </ul>
      )}
      {bill.method === 'pagopa' && <p className="note">{details ? 'Con questi dati paghi' : 'Con il codice avviso e il codice fiscale dell’ente, che trovi sull’avviso, paghi'} dalla tua banca, da app IO o su <a href="https://checkout.pagopa.it" target="_blank" rel="noreferrer">checkout.pagopa.it</a>. Poi torna qui e segnala come pagata.</p>}
      {docs.map((d) => <button key={d.id} className="btn" onClick={() => setOpen(d)}><FileText size={18} />{d.name}</button>)}
      {open && <DocSheet doc={open} onClose={() => setOpen(null)} />}
      {!details && (bill.method === 'pagopa' || bill.method === 'bonifico') && <button className="btn" onClick={onEdit}>{bill.method === 'pagopa' ? 'Aggiungi i dati dell’avviso' : 'Aggiungi l’IBAN'}</button>}
      <label className="field"><span>Importo pagato</span><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />{bill.estimated && <small>È una stima dalle bollette passate: correggila con quella vera.</small>}</label>
      <p>Chi ha pagato?</p>
      <div className="two">{people.map((p) => <button key={p.id} className="btn main" onClick={() => void pay(p.id)}>{p.name}</button>)}</div>
      <button className="btn plain" onClick={onEdit}>Modifica i dati</button>
    </Sheet>
  )
}

const Scadenze = ({ bills }: { bills: Bill[] }) => {
  const [paying, setPaying] = useState<Bill | null>(null)
  const [editing, setEditing] = useState<Partial<Bill> | null>(null)
  const [scanning, setScanning] = useState(false)
  const open = bills.filter((b) => !b.paidAt).sort((a, b) => a.due.localeCompare(b.due))
  const soon = open.filter((b) => b.due <= addDays(today(), 30))
  const later = open.filter((b) => !soon.includes(b))
  const total = soon.reduce((s, b) => s + b.amount, 0)
  const blank: Partial<Bill> = { category: 'luce', due: today(), everyMonths: 0, method: 'pagopa', split: true }

  const fromQr = (text: string) => {
    const notice = parsePagoPa(text)
    if (!notice) return 'Questo QR non è di un avviso pagoPA.'
    setScanning(false)
    setEditing({ ...blank, ...notice })
    return null
  }
  return (
    <>
      <div className="actions">
        <AddDocuments bills={bills} />
        <button className="btn grow" onClick={() => setScanning(true)}><QrCode size={18} />Inquadra il QR</button>
        <button className="btn grow" onClick={() => setEditing(blank)}><Plus size={18} />A mano</button>
      </div>
      {open.length === 0 && <Empty text="Nessuna scadenza. Carica il PDF o lo screenshot di una bolletta, inquadra il QR di un avviso pagoPA, oppure scrivi affitto, bollette e abbonamenti: quelli ricorrenti si ripropongono da soli." />}
      {soon.length > 0 && (
        <Section title="Prossimi 30 giorni" action={<strong className="num">{money(total)}</strong>}>
          <ul className="rows">{soon.map((b) => <BillRow key={b.id} bill={b} onOpen={() => setPaying(b)} action={<button className="btn" onClick={() => setPaying(b)} aria-label={`Paga ${b.title}`}>Paga</button>} />)}</ul>
        </Section>
      )}
      {later.length > 0 && <Section title="Più avanti"><ul className="rows">{later.map((b) => <BillRow key={b.id} bill={b} onOpen={() => setPaying(b)} />)}</ul></Section>}
      {paying && <PaySheet bill={paying} onClose={() => setPaying(null)} onEdit={() => (setEditing(paying), setPaying(null))} />}
      {editing && <BillSheet value={editing} bills={bills} onClose={() => setEditing(null)} />}
      {scanning && (
        <Suspense fallback={null}><Scanner title="Avviso pagoPA" formats={['qr_code']} hint="Inquadra il QR sull’avviso: codice, ente e importo si compilano da soli." onCode={fromQr} onClose={() => setScanning(false)} /></Suspense>
      )}
    </>
  )
}

const Riepilogo = ({ bills }: { bills: Bill[] }) => {
  const people = usePeople()
  const months = monthlyTotals(bills, today())
  const [picked, setPicked] = useState(months.at(-1)!.month)
  const [editing, setEditing] = useState<Partial<Bill> | null>(null)
  const max = Math.max(1, ...months.map((m) => m.total))
  const cats = byCategory(bills, picked)
  const total = months.find((m) => m.month === picked)?.total ?? 0
  const s = settlement(bills)
  const paid = bills.filter((b) => b.paidAt && monthKey(b.paidAt) === picked).sort((a, b) => b.paidAt!.localeCompare(a.paidAt!))
  const settle = () =>
    s && attempt(() => save(db.bills, { title: `Conguaglio da ${nameOf(people, s.from)} a ${nameOf(people, s.to)}`, category: 'conguaglio', amount: s.amount, due: today(), paidAt: today(), paidBy: s.from, everyMonths: 0, method: 'bonifico', split: false }), 'Siete pari.')

  return (
    <>
      <section className="note" style={{ gridAutoFlow: 'row' }}>
        {s ? (
          <div className="sec-head"><p><strong>{nameOf(people, s.from)}</strong> deve <strong className="num">{money(s.amount)}</strong> a <strong>{nameOf(people, s.to)}</strong></p><button className="btn main" onClick={() => void settle()}>Saldato</button></div>
        ) : <p>Fra {people[0].name} e {people[1].name} i conti sono pari.</p>}
      </section>

      <Section title={`Speso a ${monthLabel(picked, 'long')}: ${money(total)}`}>
        <div>
          <div className="bars" role="group" aria-label="Spesa per mese">
            {months.map((m) => (
              <button key={m.month} aria-pressed={m.month === picked} aria-label={`${monthLabel(m.month, 'long')}: ${money(m.total)}`} onClick={() => setPicked(m.month)}>
                <i style={{ height: `${(m.total / max) * 100}%` }}><b>{moneyShort(m.total)}</b></i>
              </button>
            ))}
          </div>
          <div className="months" aria-hidden>{months.map((m) => <span key={m.month}>{monthLabel(m.month)}</span>)}</div>
        </div>
        {cats.length > 0 ? (
          <ul style={{ display: 'grid', gap: 14, marginTop: 14 }}>
            {cats.map((c) => <li key={c.category} className="split-bar"><span>{CATEGORIES[c.category]}</span><strong className="num">{money(c.total)}</strong><div className="meter"><i style={{ width: `${(c.total / cats[0].total) * 100}%` }} /></div></li>)}
          </ul>
        ) : <p className="muted">Nessuna spesa registrata in questo mese.</p>}
      </Section>

      <Section title="Movimenti" action={<button className="btn" onClick={() => setEditing({ category: 'spesa', paidAt: today(), paidBy: 'a', method: 'carta', split: true })}><Plus size={18} />Spesa</button>}>
        {paid.length > 0 ? <ul className="rows">{paid.map((b) => <BillRow key={b.id} bill={b} onOpen={() => setEditing(b)} />)}</ul> : <p className="muted">I pagamenti di questo mese compaiono qui.</p>}
      </Section>
      {editing && <BillSheet value={editing} bills={bills} onClose={() => setEditing(null)} />}
    </>
  )
}

const Bombola = ({ bills }: { bills: Bill[] }) => {
  const [editing, setEditing] = useState<Partial<Bill> | null>(null)
  const g = gasForecast(bills, today())
  const fills = bills.filter((b) => b.category === 'bombola' && b.paidAt).sort((a, b) => b.paidAt!.localeCompare(a.paidAt!))
  const last = fills[0]
  return (
    <>
      {g?.left != null ? (
        <section>
          <h2>{g.left > 0 ? `Finirà circa ${relative(g.emptyOn)}` : 'Potrebbe essere finita'}</h2>
          <div className="meter" role="img" aria-label={`Ne resta circa il ${Math.round(g.left * 100)}%`} style={{ height: 26, borderRadius: 13 }}><i style={{ width: `${g.left * 100}%`, borderRadius: 13 }} /></div>
          <p className="muted">Ne resta circa il {Math.round(g.left * 100)}%. Una bombola vi dura in media {g.avgDays} giorni; l’ultima è del {shortDate(g.last)}.</p>
        </section>
      ) : (
        <Empty text="Segna ogni ricarica: dalla seconda in poi l’app calcola quanto vi dura una bombola e quando comprare la prossima." />
      )}
      <button className="btn main wide" onClick={() => setEditing({ title: last?.title ?? 'Bombola', category: 'bombola', amount: last?.amount, paidAt: today(), paidBy: last?.paidBy ?? 'a', method: 'contanti', split: true })}><Plus size={18} />Registra una ricarica</button>
      {fills.length > 0 && <Section title="Ricariche"><ul className="rows">{fills.map((b) => <BillRow key={b.id} bill={b} onOpen={() => setEditing(b)} />)}</ul></Section>}
      <p className="note">Quando la cambi, chiudi il rubinetto, controlla la guarnizione e prova la tenuta con acqua e sapone, mai con una fiamma. Se senti odore di gas: chiudi, arieggia, non toccare interruttori e chiama il 115 da fuori.</p>
      {editing && <BillSheet value={editing} bills={bills} onClose={() => setEditing(null)} />}
    </>
  )
}
