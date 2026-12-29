import { createHash, randomUUID } from 'crypto'
import { createClient } from '@/lib/supabase/server'
import { reply } from '@/lib/tenant-server'
import { detectType, stripMetadata, MAX_FILE_BYTES, MIME } from '@/lib/tenant-file'
import { allTenantItems, uploadError, type PortalCharge, type UploadEntry } from '@/lib/tenant-portal'
import { getNowChile } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// La dueña registra un comprobante que le llegó por fuera (WhatsApp, correo). Con
// su sesión y RLS. No se compara con las cuentas esperadas: lo está mirando ella.
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES + 100_000) return reply({ error: 'El archivo pesa más de 4 MB' }, 413)
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return reply({ error: 'No autenticado' }, 401)
  const form = await request.formData().catch(() => null)
  const propertyId = form?.get('propertyId')
  if (!form || typeof propertyId !== 'string') return reply({ error: 'No se pudo leer el envío' }, 400)

  const { data: charges, error: chargesErr } = await supabase.from('property_charges')
    .select('id, kind, direction, responsible, due_date, amount, penalty, inflation_adj, paid_date, paid_amount, is_estimate')
    .eq('user_id', user.id).eq('property_id', propertyId)
  if (chargesErr) return reply({ error: 'No disponible por ahora. Intenta más tarde.' }, 503)
  const { dateStr: today } = getNowChile()
  const items = allTenantItems((charges ?? []) as PortalCharge[], [], today, '2000-01-01')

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
  if (!type || !clean) return reply({ error: 'Usa una foto (JPG o PNG) o un PDF' }, 415)

  const hash = createHash('sha256').update(clean).digest('hex')
  const { data: same } = await supabase.from('property_receipts').select('id')
    .eq('user_id', user.id).eq('file_hash', hash).is('rejected_at', null).in('charge_id', list.map(e => e.chargeId)).limit(1)
  if (same?.length) return reply({ error: 'Ese archivo ya está registrado en esta cuenta' }, 409)

  const path = `${user.id}/tenant/${randomUUID()}.${type}`
  const { error: upErr } = await supabase.storage.from('property-docs').upload(path, clean, { contentType: MIME[type] })
  if (upErr) return reply({ error: 'No se pudo guardar el archivo. Intenta otra vez.' }, 500)
  const { error } = await supabase.from('property_receipts').insert(list.map(e => ({
    user_id: user.id, property_id: propertyId, charge_id: e.chargeId,
    amount: e.amount, paid_on: paidOn, file_path: path, file_hash: hash,
  })))
  if (error) {
    await supabase.storage.from('property-docs').remove([path])
    return reply({ error: 'No se pudo registrar. Intenta otra vez.' }, 500)
  }
  return reply({ ok: true })
}
