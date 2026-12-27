import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Worker } from 'tesseract.js'
import { today } from './dates'
import { db, patch, remove, save, uid } from './db'
import { parsePagoPa } from './pagopa'
import { parseBillText, type BillFacts } from './readBill'
import type { Doc } from './types'

// Lettori pesanti: si caricano solo quando serve leggere un documento.
export const openPdf = async (data: ArrayBuffer): Promise<PDFDocumentProxy> => {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  // Il lettore si tiene il buffer: gliene si dà una copia.
  return pdfjs.getDocument({ data: data.slice(0) }).promise
}

export const renderPage = async (pdf: PDFDocumentProxy, n: number, width: number): Promise<HTMLCanvasElement> => {
  const page = await pdf.getPage(n)
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport }).promise
  return canvas
}

const recognize = async (image: HTMLCanvasElement): Promise<string> => {
  const [{ createWorker, OEM }, worker, core, lang] = await Promise.all([
    import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'), import('tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'),
    import('@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz?url'),
  ])
  const abs = (u: string) => new URL(u, location.href).href
  // Tesseract aggiunge «/ita.traineddata.gz» al percorso: dopo un # il server non lo vede e basta l'indirizzo vero.
  const options = { workerPath: abs(worker.default), corePath: abs(core.default), langPath: `${abs(lang.default)}#`, workerBlobURL: false, cacheMethod: 'none' }
  // Se la lingua non si carica, createWorker non risponde mai: l'errore passa solo da errorHandler.
  const w = await new Promise<Worker>((ok, no) => void createWorker('ita', OEM.LSTM_ONLY, { ...options, errorHandler: no }).then(ok, no))
  try {
    return (await w.recognize(image)).data.text
  } finally {
    await w.terminate()
  }
}

const findNotice = async (canvas: HTMLCanvasElement) => {
  const { readCode } = await import('../ui/codes')
  const text = await readCode(canvas, ['qr_code']).catch(() => undefined)
  return text ? (parsePagoPa(text) ?? undefined) : undefined
}

const MAX_SIDE = 2000
const toCanvas = async (blob: Blob) => {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const g = canvas.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}
const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Questa immagine non si apre.'))), 'image/jpeg', 0.85))

/** Prima archivia il file, così non si perde mai; la lettura viene dopo. */
export const storeDocument = async (file: File): Promise<Doc> => {
  const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  let blob: Blob = file
  if (!pdf) {
    try {
      blob = await toJpeg(await toCanvas(file))
    } catch {
      throw new Error(`«${file.name}» non è un PDF né un’immagine leggibile.`)
    }
  } else if (new TextDecoder().decode(await file.slice(0, 1024).arrayBuffer()).indexOf('%PDF-') < 0) throw new Error(`«${file.name}» non è un PDF valido.`)
  const id = uid()
  const doc = { id, name: file.name.replace(/\.[a-z0-9]+$/i, '') || 'Documento', mime: pdf ? 'application/pdf' : 'image/jpeg', size: blob.size, date: today() }
  await db.files.put({ id, mime: doc.mime, data: await blob.arrayBuffer() })
  await save(db.docs, doc)
  return (await db.docs.get(id))!
}

/** Legge importo, scadenza, categoria e QR pagoPA. Se non capisce qualcosa, lo lascia vuoto. */
export const readDocument = async (id: string): Promise<BillFacts> => {
  const file = await db.files.get(id)
  if (!file) return {}
  let text = ''
  let notice: BillFacts['notice']
  if (file.mime === 'application/pdf') {
    const pdf = await openPdf(file.data)
    try {
      for (let n = 1; n <= Math.min(pdf.numPages, 6); n++) {
        const content = await (await pdf.getPage(n)).getTextContent()
        text += `${content.items.map((i) => ('str' in i ? i.str : '')).join(' ')}\n`
        notice ??= await findNotice(await renderPage(pdf, n, 1600))
      }
      // Un PDF scansionato non contiene testo: si riconosce dalla prima pagina.
      if (text.trim().length < 40) text = await recognize(await renderPage(pdf, 1, 1600))
    } finally {
      await pdf.loadingTask.destroy()
    }
  } else {
    const canvas = await toCanvas(new Blob([file.data], { type: file.mime }))
    notice = await findNotice(canvas)
    text = await recognize(canvas)
  }
  const facts = { ...parseBillText(text), notice }
  await patch(db.docs, id, { text: text.replace(/\s+/g, ' ').trim().slice(0, 20_000), ...(facts.category && { category: facts.category }) })
  return facts
}

export const deleteDocument = async (id: string) => {
  await remove(db.docs, id)
  await db.files.delete(id)
}
