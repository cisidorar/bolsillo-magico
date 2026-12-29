import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'

export const dynamic = 'force-dynamic'

// Apagar o volver a encender los recordatorios por correo.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const session = await openTenantSession(body?.token)
  if (typeof session === 'string') return sessionError(session)
  if (typeof body?.off !== 'boolean') return reply({ error: 'No se pudo guardar' }, 400)
  const { error } = await session.db.from('property_tenant_links')
    .update({ reminders_off_at: body.off ? new Date().toISOString() : null }).eq('id', session.linkId)
  if (error) return reply({ error: 'No se pudo guardar. Intenta otra vez.' }, 500)
  return reply({ ok: true })
}
