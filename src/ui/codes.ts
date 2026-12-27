import { BarcodeDetector, prepareZXingModule, type BarcodeFormat } from 'barcode-detector/ponyfill'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

// Il lettore gira nel telefono: il modulo viene dall'app stessa, non da un sito esterno.
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })

const detectors = new Map<string, BarcodeDetector>()

/** Il primo codice trovato nell'immagine, oppure undefined. */
export const readCode = async (source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap, formats: BarcodeFormat[]): Promise<string | undefined> => {
  const key = formats.join()
  let d = detectors.get(key)
  if (!d) detectors.set(key, (d = new BarcodeDetector({ formats })))
  return (await d.detect(source))[0]?.rawValue
}
