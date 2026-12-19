import { openTenantSession, reply, sessionError } from '@/lib/tenant-server'

export const dynamic = 'force-dynamic'

// "Aún no me llega esta cuenta". Solo cuentas, nunca el arriendo.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const session = await openTenantSession(body?.token)
  if (typeof session === 'string') return sessionError(session)
  const item = session.items.find(i => i.id === body?.chargeId && i.kind !== 'rent' && i.state === 'falta')
  if (!item) return reply({ error: 'Esa cuenta ya no se puede marcar. Recarga la página.' }, 400)
  const { error } = await session.db.from('property_charges')
    .update({ not_issued_at: new Date().toISOString() })
    .eq('id', item.id).eq('user_id', session.userId).eq('property_id', session.propertyId)
  if (error) return reply({ error: 'No se pudo guardar. Intenta otra vez.' }, 500)
  return reply({ ok: true })
}
