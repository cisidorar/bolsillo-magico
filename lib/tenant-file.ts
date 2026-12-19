// ── Archivos que sube el arrendatario ───────────────────────────────────────
// El tipo se decide por el contenido, nunca por el nombre. A las imágenes se les
// quitan los metadatos (ubicación, equipo) antes de guardarlas; la página además
// las vuelve a generar en el celular, que es lo que conserva la orientación.

export const MAX_FILE_BYTES = 4 * 1024 * 1024

export type FileType = 'pdf' | 'jpg' | 'png'
export const MIME: Record<FileType, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

export function detectType(b: Uint8Array): FileType | null {
  if (b.length < 8) return null
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'pdf'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (PNG_SIGNATURE.every((v, i) => b[i] === v)) return 'png'
  return null
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

/** Quita APP1–APP15 y comentarios. null si la estructura no se entiende. */
function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 2)]
  let i = 2
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null
    const marker = b[i + 1]
    if (marker === 0xda) { parts.push(b.subarray(i)); return join(parts) } // datos de imagen
    const size = (b[i + 2] << 8) | b[i + 3]
    if (size < 2 || i + 2 + size > b.length) return null
    const metadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe
    if (!metadata) parts.push(b.subarray(i, i + 2 + size))
    i += 2 + size
  }
  return null
}

const PNG_METADATA = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

function stripPng(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 8)]
  let i = 8
  while (i + 12 <= b.length) {
    const size = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0
    const end = i + 12 + size
    if (end > b.length) return null
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7])
    if (!PNG_METADATA.has(type)) parts.push(b.subarray(i, end))
    if (type === 'IEND') return join(parts) // lo que venga después se descarta
    i = end
  }
  return null
}

/** Los PDF se guardan tal cual. null = imagen dañada. */
export function stripMetadata(b: Uint8Array, type: FileType): Uint8Array | null {
  return type === 'jpg' ? stripJpeg(b) : type === 'png' ? stripPng(b) : b
}
