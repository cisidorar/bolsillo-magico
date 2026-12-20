// Solo servidor: saca el texto de un comprobante. Todo ocurre aquí mismo, con
// los datos de idioma instalados; la imagen no sale a ningún servicio.

import path from 'path'
import type { FileType } from './tenant-file'
import { findAmount } from './receipt-check'

const TIMEOUT_MS = 30_000

export interface Reading { text: string; amount: number | null }

async function readImage(bytes: Uint8Array, wantAmount: boolean): Promise<Reading> {
  const { createWorker, PSM } = await import('tesseract.js')
  const worker = await createWorker('spa', 1, {
    langPath: path.join(process.cwd(), 'node_modules/@tesseract.js-data/spa/4.0.0_best_int'),
    cachePath: '/tmp',
    errorHandler: e => console.error('tesseract', e),
  })
  try {
    const image = Buffer.from(bytes)
    // El modo por defecto trata la página como un solo bloque y se salta el monto grande.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    const { data } = await worker.recognize(image, {}, { text: true, blocks: wantAmount })
    let amount = wantAmount ? findAmount(data.text) : null
    // En los pagos de cuentas de Banco Falabella el monto, en grande, va montado
    // sobre la fecha y la lectura de la página entera se lo salta. Se relee solo
    // la franja sobre «Comercio», dos veces, y vale si ambas coinciden.
    const blocks = data.blocks ?? []
    const label = blocks.flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words)))
      .find(w => /^comercio$/i.test(w.text))?.bbox
    if (wantAmount && amount === null && label) {
      const height = label.y1 - label.y0
      const width = Math.max(...blocks.map(b => b.bbox.x1))
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      const reads: (number | null)[] = []
      for (const [from, to] of [[4.6, 1.2], [4, 1.5]]) {
        const rectangle = {
          left: Math.round(width * 0.25), top: Math.max(0, Math.round(label.y0 - from * height)),
          width: Math.round(width * 0.53), height: Math.round((from - to) * height),
        }
        reads.push(findAmount((await worker.recognize(image, { rectangle })).data.text))
      }
      if (reads[0] === reads[1]) amount = reads[0]
    }
    return { text: data.text, amount }
  } finally { await worker.terminate() }
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  // Copia: pdf.js se queda con el buffer que recibe.
  const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: true })
  return text
}

/** Texto '' = no se pudo leer (archivo raro, PDF escaneado, demoró demasiado). */
export async function readReceipt(bytes: Uint8Array, type: FileType, wantAmount = true): Promise<Reading> {
  const empty: Reading = { text: '', amount: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      type === 'pdf'
        ? readPdf(bytes).then(text => ({ text, amount: findAmount(text) }))
        : readImage(bytes, wantAmount),
      new Promise<Reading>(resolve => { timer = setTimeout(() => resolve(empty), TIMEOUT_MS) }),
    ])
  } catch (e) {
    console.error('readReceipt', e)
    return empty
  } finally {
    clearTimeout(timer)
  }
}

export async function readReceiptText(bytes: Uint8Array, type: FileType): Promise<string> {
  return (await readReceipt(bytes, type, false)).text
}
