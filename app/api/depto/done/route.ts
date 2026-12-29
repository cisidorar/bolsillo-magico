import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'
import { confirmUploads, linkById, mailReady, openMailbox } from '@/lib/tenant-mail-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Terminó de enviar su tanda: sale un solo correo de confirmación. Llamarla de
// más no repite correos; si no se llama, lo hace el cron.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const session = await openTenantSession(body?.token)
  if (typeof session === 'string') return sessionError(session)
  if (!mailReady() || !session.emails) return reply({ emailed: false })
  const link = await linkById(session.db, session.linkId)
  const box = link && await openMailbox(session.db, link)
  return reply({ emailed: !!box && (await confirmUploads(session.db, box)) > 0 })
}
