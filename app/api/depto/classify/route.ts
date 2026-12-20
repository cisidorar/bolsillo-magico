import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'
import { detectType, MAX_FILE_BYTES } from '@/lib/tenant-file'
import { detectKind } from '@/lib/receipt-check'
import { readReceipt } from '@/lib/receipt-read'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Lee un archivo recién elegido para marcar de qué cuenta es, cuánto se pagó y cuándo.
// No guarda nada y solo responde eso: ni el texto ni las cuentas salen de aquí.
export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_FILE_BYTES + 100_000) return reply({ error: 'El archivo pesa más de 4 MB' }, 413)
  const form = await request.formData().catch(() => null)
  if (!form) return reply({ error: 'No se pudo leer el envío' }, 400)
  const session = await openTenantSession(form.get('token'))
  if (typeof session === 'string') return sessionError(session)

  const file = form.get('file')
  if (!(file instanceof Blob) || file.size === 0 || file.size > MAX_FILE_BYTES) return reply({ error: 'Falta el comprobante' }, 400)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const type = detectType(bytes)
  if (!type) return reply({ error: 'Envía una foto (JPG o PNG) o un PDF' }, 415)

  const { text, amount, paidOn } = await readReceipt(bytes, type, session.today)
  return reply({
    amount,
    paidOn,
    kind: detectKind(text, {
      rent: process.env.TENANT_RENT_ACCOUNT ?? '',
      building: process.env.TENANT_BUILDING_ACCOUNT ?? '',
    }),
  })
}
