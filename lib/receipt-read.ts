// Solo servidor: saca el texto de un comprobante. Todo ocurre aquí mismo, con
// los datos de idioma instalados; la imagen no sale a ningún servicio.

import path from 'path'
import type { FileType } from './tenant-file'

const TIMEOUT_MS = 30_000

async function readImage(bytes: Uint8Array): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('spa', 1, {
    langPath: path.join(process.cwd(), 'node_modules/@tesseract.js-data/spa/4.0.0_best_int'),
    cachePath: '/tmp',
    errorHandler: e => console.error('tesseract', e),
  })
  try { return (await worker.recognize(Buffer.from(bytes))).data.text }
  finally { await worker.terminate() }
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  // Copia: pdf.js se queda con el buffer que recibe.
  const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: true })
  return text
}

/** '' = no se pudo leer (archivo raro, PDF escaneado, demoró demasiado). */
export async function readReceiptText(bytes: Uint8Array, type: FileType): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      type === 'pdf' ? readPdf(bytes) : readImage(bytes),
      new Promise<string>(resolve => { timer = setTimeout(() => resolve(''), TIMEOUT_MS) }),
    ])
  } catch (e) {
    console.error('readReceiptText', e)
    return ''
  } finally {
    clearTimeout(timer)
  }
}
