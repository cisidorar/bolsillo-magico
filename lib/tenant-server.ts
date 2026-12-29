// Solo servidor (service role, sin RLS): todo se filtra por el dueño y la
// propiedad del enlace, que salen de la base y nunca del navegador.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { linkSecret, readToken } from './tenant-link'
import { allTenantItems, visibleItems, type PortalCharge, type TenantItem } from './tenant-portal'
import type { ReceiptLike } from './receipts'
import { getNowChile } from './utils'

export interface TenantSession {
  db:         SupabaseClient
  linkId:     string
  userId:     string
  propertyId: string
  today:      string
  items:      TenantItem[]
  /** También los meses anteriores ya completos. */
  all:        TenantItem[]
  /** null = la dueña no ha activado los correos. */
  emails:     { remindersOff: boolean } | null
}

/** 'invalid' = clave mala, anulada o contrato terminado (no se distinguen). */
export async function openTenantSession(token: unknown): Promise<TenantSession | 'invalid' | 'unavailable'> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const secret = linkSecret()
  if (!url || !key || !secret) return 'unavailable'
  const linkId = readToken(token, secret)
  if (!linkId) return 'invalid'
  const db = createClient(url, key, { auth: { persistSession: false } })

  const { data: link, error } = await db.from('property_tenant_links')
    .select('*').eq('id', linkId).maybeSingle()
  if (error) return 'unavailable'
  if (!link || link.revoked_at) return 'invalid'
  const { data: lease } = await db.from('lease_contracts')
    .select('is_active').eq('id', link.lease_id).eq('user_id', link.user_id).maybeSingle()
  if (!lease?.is_active) return 'invalid'

  const [charges, receipts] = await Promise.all([
    db.from('property_charges')
      .select('id, kind, direction, responsible, due_date, amount, penalty, inflation_adj, paid_date, paid_amount, is_estimate, not_issued_at')
      .eq('user_id', link.user_id).eq('property_id', link.property_id),
    db.from('property_receipts')
      .select('id, charge_id, amount, paid_on, created_at, rejected_at, reject_reason')
      .eq('user_id', link.user_id).eq('property_id', link.property_id),
  ])
  if (charges.error || receipts.error) return 'unavailable'

  const { dateStr: today } = getNowChile()
  const rows = (charges.data ?? []).map(c => ({ ...c, not_issued: !!c.not_issued_at })) as PortalCharge[]
  const all = allTenantItems(rows, (receipts.data ?? []) as ReceiptLike[], today, link.created_at)
  return {
    db, linkId, userId: link.user_id, propertyId: link.property_id, today,
    items: visibleItems(all, today), all,
    emails: link.emails_enabled_at ? { remindersOff: !!link.reminders_off_at } : null,
  }
}

const NO_STORE = { 'Cache-Control': 'no-store' }

export const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE })

export const sessionError = (s: 'invalid' | 'unavailable') => s === 'invalid'
  ? reply({ error: 'Este enlace ya no funciona. Pide uno nuevo a quien te arrienda.' }, 404)
  : reply({ error: 'No disponible por ahora. Intenta más tarde.' }, 503)
