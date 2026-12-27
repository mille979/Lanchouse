import { ChevronRight, FileText, FileUp, Image, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { normalize } from '../lib/catalog'
import { CATEGORIES } from '../lib/bills'
import { monthKey, monthLabel, relative, shortDate, today } from '../lib/dates'
import { db, patch, useRows } from '../lib/db'
import { deleteDocument, openPdf, readDocument, renderPage, storeDocument } from '../lib/documents'
import { money } from '../lib/money'
import { applyFacts, matchBill, type BillFacts } from '../lib/readBill'
import type { Bill, BillCategory, Doc } from '../lib/types'
import { attempt, EditSheet, Empty, Section, Sheet, toast } from '../ui/bits'
import { deliver } from '../ui/deliver'
import { BillSheet } from './Conti'

/** Bottone di caricamento. Con un solo file propone subito la scadenza; con molti li archivia tutti. */
export const AddDocuments = ({ bills }: { bills: Bill[] }) => {
  const [busy, setBusy] = useState('')
  const [ready, setReady] = useState<{ doc: Doc; facts: BillFacts } | null>(null)
  const take = async (files: File[]) => {
    try {
      const stored: Doc[] = []
      for (const f of files) {
        setBusy('Archivio…')
        await attempt(async () => stored.push(await storeDocument(f)))
      }
      for (const [i, doc] of stored.entries()) {
        setBusy(stored.length > 1 ? `Leggo ${i + 1} di ${stored.length}…` : 'Leggo la bolletta…')
        const facts = await readDocument(doc.id).catch(() => null)
        if (!facts) toast('Archiviato, ma non riesco a leggerlo: i dati vanno scritti a mano.')
        if (stored.length === 1) setReady({ doc, facts: facts ?? {} })
      }
      if (stored.length > 1) toast(`${stored.length} documenti archiviati.`)
    } finally {
      setBusy('')
    }
  }
  return (
    <>
      <label className="btn main wide file-btn">
        <FileUp size={18} />{busy || 'Carica PDF o screenshot'}
        <input type="file" accept="application/pdf,image/*" multiple disabled={busy !== ''} onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) void take(files)
        }} />
      </label>
      {ready && <LinkSheet doc={ready.doc} facts={ready.facts} bills={bills} onClose={() => setReady(null)} />}
    </>
  )
}

/** Dopo la lettura: aggiorna la scadenza già prevista, ne crea una nuova o lascia solo il documento. */
const LinkSheet = ({ doc, facts, bills, onClose }: { doc: Doc; facts: BillFacts; bills: Bill[]; onClose: () => void }) => {
  const [editing, setEditing] = useState<Partial<Bill> | null>(null)
  const match = matchBill(facts, bills)
  const amount = facts.notice?.amount ?? facts.amount
  const title = facts.category && facts.category !== 'altro' ? `${CATEGORIES[facts.category]}${facts.supplier ? ` ${facts.supplier}` : ''}` : (facts.supplier ?? doc.name)
  if (editing)
    return (
      <BillSheet value={editing} bills={bills} onClose={onClose}
        onSaved={async (id) => { await patch(db.docs, doc.id, { billId: id }); toast('Scadenza salvata, con il documento allegato.') }} />
    )
  const found = [
    facts.category && ['Tipo', CATEGORIES[facts.category]], facts.supplier && ['Fornitore', facts.supplier], amount !== undefined && ['Importo', money(amount)],
    facts.due && ['Scadenza', shortDate(facts.due)], facts.notice && ['Avviso pagoPA', 'QR letto'],
  ].filter((x): x is string[] => Boolean(x))
  return (
    <Sheet title="Documento archiviato" onClose={onClose}>
      {found.length ? (
        <><p>Ecco cosa ho letto. Controlla prima di salvare.</p><ul className="rows">{found.map(([k, v]) => <li key={k} style={{ minHeight: 46 }}><span className="grow muted">{k}</span><strong>{v}</strong></li>)}</ul></>
      ) : <p>Il documento è al sicuro, ma non ho riconosciuto importo o scadenza. Puoi scriverli tu.</p>}
      {match && <button className="btn main" onClick={() => setEditing(applyFacts(facts, match))}>Aggiorna «{match.title}», {match.estimated ? 'circa ' : ''}{money(match.amount)}, {relative(match.due)}</button>}
      <button className={`btn ${match ? '' : 'main'}`} onClick={() => setEditing(applyFacts(facts, { title, category: facts.category ?? 'altro', everyMonths: 0, method: 'pagopa', split: true }))}>Crea una nuova scadenza</button>
      <button className="btn plain" onClick={onClose}>Tieni solo il documento</button>
    </Sheet>
  )
}

export const Archivio = ({ bills }: { bills: Bill[] }) => {
  const docs = useRows(db.docs)
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  if (!docs) return null
  const q = normalize(query)
  const list = docs
    .filter((d) => !q || normalize(`${d.name} ${d.category ? CATEGORIES[d.category] : ''} ${bills.find((b) => b.id === d.billId)?.title ?? ''} ${d.text ?? ''}`).includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)
  const months = [...new Set(list.map((d) => monthKey(d.date)))]
  const open = docs.find((d) => d.id === openId)
  return (
    <>
      <AddDocuments bills={bills} />
      {docs.length > 0 && <input type="search" aria-label="Cerca nei documenti" placeholder="Cerca per nome o parola nel testo" value={query} onChange={(e) => setQuery(e.target.value)} />}
      {docs.length === 0 && <Empty text="Qui restano tutte le bollette. Carica un PDF, uno screenshot o una foto: l’app legge importo, scadenza e QR pagoPA e prepara la scadenza da pagare." />}
      {docs.length > 0 && list.length === 0 && <p className="muted">Nessun documento contiene «{query}».</p>}
      {months.map((m) => (
        <Section key={m} title={monthLabel(m, 'long').replace(/^./, (c) => c.toUpperCase())}>
          <ul className="rows">
            {list.filter((d) => monthKey(d.date) === m).map((d) => {
              const bill = bills.find((b) => b.id === d.billId)
              return (
                <li key={d.id}>
                  <span className="ico">{d.mime === 'application/pdf' ? <FileText size={20} /> : <Image size={20} />}</span>
                  <button className="grow" onClick={() => setOpenId(d.id)}>
                    <strong>{d.name}</strong>
                    <span className="small muted">{[d.category && CATEGORIES[d.category], bill && `${money(bill.amount)}, ${bill.paidAt ? 'pagata' : `${bill.due < today() ? 'scaduta' : 'scade'} ${relative(bill.due)}`}`].filter(Boolean).join(', ') || shortDate(d.date)}</span>
                  </button>
                  <ChevronRight size={20} className="muted" />
                </li>
              )
            })}
          </ul>
        </Section>
      ))}
      {open && <DocSheet doc={open} bills={bills} onClose={() => setOpenId(null)} />}
    </>
  )
}

const Preview = ({ doc }: { doc: Doc }) => {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    let url = ''
    const show = async () => {
      const file = await db.files.get(doc.id)
      if (!file) return setError('Il contenuto non è su questo telefono. Unisci un’esportazione fatta dall’altro.')
      if (file.mime !== 'application/pdf') {
        url = URL.createObjectURL(new Blob([file.data], { type: file.mime }))
        const img = document.createElement('img')
        img.src = url
        img.alt = doc.name
        if (alive) box.current?.replaceChildren(img)
        return
      }
      const pdf = await openPdf(file.data)
      box.current?.replaceChildren()
      for (let n = 1; alive && n <= Math.min(pdf.numPages, 12); n++) {
        const canvas = await renderPage(pdf, n, 1100)
        if (alive) box.current?.append(canvas)
      }
      await pdf.loadingTask.destroy()
    }
    show().catch(() => alive && setError('Non riesco a mostrare questo documento. Puoi condividerlo e aprirlo con un’altra app.'))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc.id, doc.name])
  return error ? <p className="note bad">{error}</p> : <div className="doc-view" ref={box}><p className="muted">Apro il documento…</p></div>
}

export const DocSheet = ({ doc, bills, onClose }: { doc: Doc; bills?: Bill[]; onClose: () => void }) => {
  const [editing, setEditing] = useState(false)
  const [linking, setLinking] = useState<BillFacts | null>(null)
  const share = () =>
    attempt(async () => {
      const file = await db.files.get(doc.id)
      if (!file) throw new Error('Il contenuto non è su questo telefono.')
      await deliver(`${doc.name}.${file.mime === 'application/pdf' ? 'pdf' : 'jpg'}`, file.mime, file.data)
    })
  if (linking && bills) return <LinkSheet doc={doc} facts={linking} bills={bills} onClose={onClose} />
  if (editing)
    return (
      <EditSheet<Doc> title="Modifica documento" value={doc} onClose={() => setEditing(false)} onSave={(v) => patch(db.docs, doc.id, { name: v.name, date: v.date, category: v.category || undefined })}
        onDelete={async () => { await deleteDocument(doc.id); onClose() }}
        fields={[
          { k: 'name', label: 'Nome', type: 'text' }, { k: 'date', label: 'Data', type: 'date' },
          { k: 'category', label: 'Categoria', type: 'select', optional: true, options: [['', 'Nessuna'], ...(Object.entries(CATEGORIES) as [BillCategory, string][]).filter(([k]) => k !== 'conguaglio')] },
        ]} />
    )
  return (
    <Sheet title={doc.name} onClose={onClose}>
      <Preview doc={doc} />
      <div className="actions">
        <button className="btn main grow" onClick={() => void share()}><Share2 size={18} />Condividi</button>
        <button className="btn" onClick={() => setEditing(true)}>Modifica</button>
      </div>
      {bills && !doc.billId && <button className="btn" onClick={() => void attempt(async () => setLinking(await readDocument(doc.id)))}>Crea o aggiorna una scadenza</button>}
    </Sheet>
  )
}
