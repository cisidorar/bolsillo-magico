import { getServerSession } from '@/lib/supabase/server'
import { reply } from '@/lib/tenant-server'
import { detectType, MAX_FILE_BYTES } from '@/lib/tenant-file'
import { detectKind } from '@/lib/receipt-check'
import { readReceipt } from '@/lib/receipt-read'
import { getNowChile } from '@/lib/utils'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Lo mismo que /api/depto/classify, para los comprobantes que registra la dueña.
export async function POST(request: Request) {
  if (!await getServerSession()) return reply({ error: 'No autenticado' }, 401)
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES + 100_000) return reply({ error: 'El archivo pesa más de 4 MB' }, 413)
  const file = (await request.formData().catch(() => null))?.get('file')
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_FILE_BYTES) return reply({ error: 'Falta el comprobante' }, 400)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectType(bytes)
  if (!type) return reply({ error: 'Usa una foto (JPG o PNG) o un PDF' }, 415)
  const { text, amount, paidOn } = await readReceipt(bytes, type, getNowChile().dateStr)
  return reply({
    amount, paidOn,
    kind: detectKind(text, { rent: process.env.TENANT_RENT_ACCOUNT ?? '', building: process.env.TENANT_BUILDING_ACCOUNT ?? '' }),
  })
}
