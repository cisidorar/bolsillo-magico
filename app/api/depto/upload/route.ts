import { createHash, randomUUID } from 'crypto'
import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'
import { detectType, stripMetadata, MAX_FILE_BYTES, MIME } from '@/lib/tenant-file'
import { checkReceipt, WRONG_MESSAGE } from '@/lib/receipt-check'
import { readReceiptText } from '@/lib/receipt-read'
import { uploadError, DAILY_UPLOAD_LIMIT, type UploadEntry } from '@/lib/tenant-portal'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// La única escritura del arrendatario: agrega un archivo y sus comprobantes.
// No puede tocar cobros de otra propiedad ni borrar nada.
export async function POST(request: Request) {
  // Se corta antes de leer un cuerpo gigante.
  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > MAX_FILE_BYTES + 100_000) return reply({ error: 'El archivo pesa más de 4 MB' }, 413)

  const form = await request.formData().catch(() => null)
  if (!form) return reply({ error: 'No se pudo leer el envío' }, 400)
  const session = await openTenantSession(form.get('token'))
  if (typeof session === 'string') return sessionError(session)
  const { db, linkId, userId, propertyId, today, items } = session

  let entries: unknown
  try { entries = JSON.parse(String(form.get('entries'))) } catch { entries = null }
  const paidOn = form.get('paidOn')
  const invalid = uploadError(entries, paidOn, today, items)
  if (invalid) return reply({ error: invalid }, 400)
  const list = entries as UploadEntry[]

  const file = form.get('file')
  if (!(file instanceof Blob) || file.size === 0) return reply({ error: 'Falta el comprobante' }, 400)
  if (file.size > MAX_FILE_BYTES) return reply({ error: 'El archivo pesa más de 4 MB' }, 413)
  const raw = new Uint8Array(await file.arrayBuffer())
  const type = detectType(raw)
  const clean = type && stripMetadata(raw, type)
  if (!type || !clean) return reply({ error: 'Envía una foto (JPG o PNG) o un PDF' }, 415)

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { data: recent, error: recentErr } = await db.from('property_receipts')
    .select('file_path').eq('link_id', linkId).gte('created_at', since)
  if (recentErr) return reply({ error: 'No disponible por ahora. Intenta más tarde.' }, 503)
  if (new Set(recent.map(r => r.file_path)).size >= DAILY_UPLOAD_LIMIT) {
    return reply({ error: 'Llegaste al máximo de envíos por hoy' }, 429)
  }

  const hash = createHash('sha256').update(clean).digest('hex')
  const { data: same } = await db.from('property_receipts').select('id')
    .eq('user_id', userId).eq('file_hash', hash).in('charge_id', list.map(e => e.chargeId)).limit(1)
  if (same?.length) return reply({ error: 'Ya recibimos ese archivo para esta cuenta' }, 409)

  // El archivo tiene que ser de cada cuenta que dice cubrir.
  const text = await readReceiptText(clean, type)
  const accounts = {
    rent: process.env.TENANT_RENT_ACCOUNT ?? '',
    building: process.env.TENANT_BUILDING_ACCOUNT ?? '',
  }
  const checks = list.map(e => {
    const kind = items.find(i => i.id === e.chargeId)!.kind
    return { ...e, kind, result: checkReceipt(kind, text, accounts) }
  })
  const wrong = checks.find(c => c.result === 'wrong')
  if (wrong) return reply({ error: WRONG_MESSAGE[wrong.kind] ?? 'Ese comprobante no corresponde a esa cuenta' }, 422)

  const path = `${userId}/tenant/${randomUUID()}.${type}`
  const { error: upErr } = await db.storage.from('property-docs').upload(path, clean, { contentType: MIME[type] })
  if (upErr) return reply({ error: 'No se pudo guardar el archivo. Intenta otra vez.' }, 500)

  const { error } = await db.from('property_receipts').insert(checks.map(e => ({
    user_id: userId, property_id: propertyId, charge_id: e.chargeId, link_id: linkId,
    amount: e.amount, paid_on: paidOn, file_path: path, file_hash: hash,
    needs_review: e.result === 'unreadable',
  })))
  if (error) {
    await db.storage.from('property-docs').remove([path])
    return reply({ error: 'No se pudo registrar. Intenta otra vez.' }, 500)
  }
  return reply({ ok: true })
}
