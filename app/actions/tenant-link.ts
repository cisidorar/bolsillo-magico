'use server'

import { createClient } from '@/lib/supabase/server'
import { linkSecret, makeToken } from '@/lib/tenant-link'

// Activar, ver y anular el enlace del arrendatario. La clave solo sale hacia la
// dueña de la propiedad.

export type TenantLinkState =
  | { status: 'unavailable' | 'no_lease' | 'off' }
  | { status: 'on'; token: string; since: string }

type Result = { ok: true; link: TenantLinkState } | { ok: false; error: string }

async function currentUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, user }
}

export async function getTenantLink(propertyId: string): Promise<TenantLinkState> {
  const { supabase, user } = await currentUser()
  const secret = linkSecret()
  if (!user || !secret) return { status: 'unavailable' }
  const [{ data: lease }, { data: link, error }] = await Promise.all([
    supabase.from('lease_contracts').select('id')
      .eq('user_id', user.id).eq('property_id', propertyId).eq('is_active', true).maybeSingle(),
    supabase.from('property_tenant_links').select('id, lease_id, created_at')
      .eq('user_id', user.id).eq('property_id', propertyId).is('revoked_at', null).maybeSingle(),
  ])
  if (error) return { status: 'unavailable' }
  if (!lease) return { status: 'no_lease' }
  return link && link.lease_id === lease.id
    ? { status: 'on', token: makeToken(link.id, secret), since: link.created_at }
    : { status: 'off' }
}

async function revokeAll(propertyId: string) {
  const { supabase, user } = await currentUser()
  if (!user) return 'No autenticado'
  const { error } = await supabase.from('property_tenant_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('user_id', user.id).eq('property_id', propertyId).is('revoked_at', null)
  return error?.message ?? null
}

export async function createTenantLink(propertyId: string): Promise<Result> {
  const { supabase, user } = await currentUser()
  if (!user) return { ok: false, error: 'No autenticado' }
  if (!linkSecret()) return { ok: false, error: 'Falta configurar el servidor' }
  const { data: lease } = await supabase.from('lease_contracts').select('id')
    .eq('user_id', user.id).eq('property_id', propertyId).eq('is_active', true).maybeSingle()
  if (!lease) return { ok: false, error: 'Primero registra el contrato de arriendo' }
  // Por si quedó uno de un contrato anterior.
  const revokeError = await revokeAll(propertyId)
  if (revokeError) return { ok: false, error: revokeError }
  const { error } = await supabase.from('property_tenant_links')
    .insert({ user_id: user.id, property_id: propertyId, lease_id: lease.id })
  if (error) return { ok: false, error: error.message }
  return { ok: true, link: await getTenantLink(propertyId) }
}

export async function revokeTenantLink(propertyId: string): Promise<Result> {
  const error = await revokeAll(propertyId)
  if (error) return { ok: false, error }
  return { ok: true, link: await getTenantLink(propertyId) }
}
