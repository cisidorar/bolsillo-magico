import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'
import { tenantHistory } from '@/lib/tenant-portal'

export const dynamic = 'force-dynamic'

// El estado para la página del arrendatario. Por POST para que la clave no quede
// en la URL ni en los registros.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const session = await openTenantSession(body?.token)
  if (typeof session === 'string') return sessionError(session)
  return reply({
    today: session.today, items: session.items,
    history: tenantHistory(session.all, session.today), emails: session.emails,
  })
}
