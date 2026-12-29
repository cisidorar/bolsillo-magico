'use server'

import { createClient } from '@/lib/supabase/server'
import { getNowChile } from '@/lib/utils'
import { linkSecret, makeToken } from '@/lib/tenant-link'
import {
  adminClient, linkById, mailReady, openMailbox, sendManualReminder, sendWelcome,
} from '@/lib/tenant-mail-server'
import { welcomeMail } from '@/lib/tenant-mail'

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

// ── Correos ─────────────────────────────────────────────────────────────────

export type TenantMailState =
  | { status: 'hidden' }                           // sin contrato o sin enlace
  | { status: 'no_email' | 'not_configured' }
  | { status: 'off'; email: string }
  | { status: 'on'; email: string; remindersOff: boolean; remindedToday: boolean }

/** Enlace vigente de la propiedad, comprobando que sea de quien pregunta. */
async function ownLink(propertyId: string) {
  const { supabase, user } = await currentUser()
  if (!user) return null
  const { data } = await supabase.from('property_tenant_links').select('*')
    .eq('user_id', user.id).eq('property_id', propertyId).is('revoked_at', null).maybeSingle()
  return data ? { supabase, user, link: data } : null
}

export async function getTenantMail(propertyId: string): Promise<TenantMailState> {
  const own = await ownLink(propertyId)
  if (!own) return { status: 'hidden' }
  const { data: lease } = await own.supabase.from('lease_contracts').select('tenant_email')
    .eq('id', own.link.lease_id).eq('user_id', own.user.id).eq('is_active', true).maybeSingle()
  if (!lease) return { status: 'hidden' }
  const email = lease.tenant_email?.trim()
  if (!email) return { status: 'no_email' }
  // Sin la migración la columna no existe y tampoco se puede activar.
  if (!mailReady() || own.link.emails_enabled_at === undefined) return { status: 'not_configured' }
  if (!own.link.emails_enabled_at) return { status: 'off', email }
  // El registro de correos solo lo lee el servidor; el enlace ya se comprobó que es suyo.
  const { data: today } = await adminClient()!.from('notification_log').select('id')
    .eq('ref_key', `tenant:${own.link.id}:manual:${getNowChile().dateStr}`).maybeSingle()
  return { status: 'on', email, remindersOff: !!own.link.reminders_off_at, remindedToday: !!today }
}

async function ownMailbox(propertyId: string) {
  const own = await ownLink(propertyId)
  const db = own && mailReady() ? adminClient() : null
  const link = db && await linkById(db, own!.link.id)
  const box = link && await openMailbox(db!, link)
  return box ? { db: db!, box } : null
}

const NO_BOX = { ok: false as const, error: 'No se pudo preparar el correo. Revisa el contrato y su correo.' }

/** El correo de bienvenida tal como le va a llegar. */
export async function previewWelcome(propertyId: string): Promise<{ ok: true; to: string; subject: string; html: string } | { ok: false; error: string }> {
  const own = await ownMailbox(propertyId)
  return own ? { ok: true, to: own.box.tenantEmail, ...welcomeMail(own.box.ctx, own.box.dueDay) } : NO_BOX
}

export async function sendTenantWelcome(propertyId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const own = await ownMailbox(propertyId)
  if (!own) return NO_BOX
  if (own.box.link.emails_enabled_at) return { ok: false, error: 'Los correos ya están activos.' }
  return sendWelcome(own.db, own.box)
}

export async function remindTenant(propertyId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const own = await ownMailbox(propertyId)
  if (!own) return NO_BOX
  if (!own.box.link.emails_enabled_at) return { ok: false, error: 'Primero envía la bienvenida.' }
  return sendManualReminder(own.db, own.box)
}

/** Apaga todos los correos. Para volver a encenderlos se envía la bienvenida otra vez. */
export async function stopTenantMail(propertyId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const own = await ownLink(propertyId)
  if (!own) return NO_BOX
  const { error } = await own.supabase.from('property_tenant_links')
    .update({ emails_enabled_at: null }).eq('id', own.link.id).eq('user_id', own.user.id)
  return error ? { ok: false, error: error.message } : { ok: true }
}
