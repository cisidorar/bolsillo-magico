// Solo servidor: saca el texto de un comprobante. Todo ocurre aquí mismo, con
// los datos de idioma instalados; la imagen no sale a ningún servicio.

import path from 'path'
import type { FileType } from './tenant-file'
import { findAmount, findDate } from './receipt-check'

const TIMEOUT_MS = 30_000

export interface Reading { text: string; amount: number | null; paidOn: string | null }

/** `today` = leer además monto y fecha (el envío solo necesita el texto). */
async function readImage(bytes: Uint8Array, today?: string): Promise<Reading> {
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
    const { data } = await worker.recognize(image, {}, { text: true, blocks: !!today })
    if (!today) return { text: data.text, amount: null, paidOn: null }
    let amount = findAmount(data.text)
    let paidOn = findDate(data.text, today)
    // En los pagos de cuentas de Banco Falabella el monto, en grande, va montado
    // sobre la fecha y la lectura de la página entera se salta ambos. Se releen
    // sus franjas sobre «Comercio», dos veces cada una, y valen si coinciden.
    const blocks = data.blocks ?? []
    const label = blocks.flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words)))
      .find(w => /^comercio$/i.test(w.text))?.bbox
    if (label && (amount === null || paidOn === null)) {
      const height = label.y1 - label.y0
      const width = Math.max(...blocks.map(b => b.bbox.x1))
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
      // [desde x, hasta x] en proporción del ancho; [desde, hasta] en líneas sobre «Comercio».
      const twice = async <T,>(bands: number[][], parse: (text: string) => T | null): Promise<T | null> => {
        const reads: (T | null)[] = []
        for (const [left, right, from, to] of bands) {
          const rectangle = {
            left: Math.round(width * left), top: Math.max(0, Math.round(label.y0 - from * height)),
            width: Math.round(width * (right - left)), height: Math.round((from - to) * height),
          }
          reads.push(parse((await worker.recognize(image, { rectangle })).data.text))
        }
        return reads[0] === reads[1] ? reads[0] : null
      }
      amount ??= await twice([[0.25, 0.78, 4.6, 1.2], [0.25, 0.78, 4, 1.5]], findAmount)
      paidOn ??= await twice([[0.66, 1, 2.1, 0.8], [0.66, 1, 1.9, 0.6]], t => findDate(t, today))
    }
    return { text: data.text, amount, paidOn }
  } finally { await worker.terminate() }
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  // Copia: pdf.js se queda con el buffer que recibe.
  const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: true })
  return text
}

/** Texto '' = no se pudo leer (archivo raro, PDF escaneado, demoró demasiado). */
export async function readReceipt(bytes: Uint8Array, type: FileType, today?: string): Promise<Reading> {
  const empty: Reading = { text: '', amount: null, paidOn: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      type === 'pdf'
        ? readPdf(bytes).then(text => ({ text, amount: findAmount(text), paidOn: today ? findDate(text, today) : null }))
        : readImage(bytes, today),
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
  return (await readReceipt(bytes, type)).text
}
