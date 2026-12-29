// Solo servidor (service role): arma y envía los correos del arriendo. Todo parte
// del enlace guardado en la base; el destinatario nunca llega desde el navegador.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { linkSecret, makeToken } from './tenant-link'
import { allTenantItems, visibleItems, type PortalCharge, type TenantItem } from './tenant-portal'
import type { ReceiptLike } from './receipts'
import { getNowChile } from './utils'
import {
  againMail, completeMail, missingMail, monthComplete, ownerRentMail, pendingNow, receivedMail,
  remindersFor, rentMail, welcomeMail, type Mail, type MailContext,
} from './tenant-mail'

const SITE_URL = 'https://www.bolsillomagico.com'

/** Falta la clave de Resend en el servidor: no se envía nada. */
export const mailReady = () => !!process.env.RESEND_API_KEY && !!adminClient() && !!linkSecret()

export function adminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null
}

interface LinkRow {
  id: string; user_id: string; property_id: string; lease_id: string; created_at: string
  revoked_at: string | null; emails_enabled_at: string | null; reminders_off_at: string | null
}

type Receipt = ReceiptLike & { link_id: string | null }

export interface Mailbox {
  link: LinkRow; ctx: MailContext; tenantEmail: string; ownerEmail: string | null
  dueDay: number; today: string; all: TenantItem[]; receipts: Receipt[]
}

/** Todo lo necesario para escribirle. null = sin contrato vigente o sin correo. */
export async function openMailbox(db: SupabaseClient, link: LinkRow): Promise<Mailbox | null> {
  const secret = linkSecret()
  if (!secret || link.revoked_at) return null
  const [lease, property, profile, owner, charges, receipts] = await Promise.all([
    db.from('lease_contracts').select('tenant_name, tenant_email, rent_due_day, is_active')
      .eq('id', link.lease_id).eq('user_id', link.user_id).maybeSingle(),
    db.from('properties').select('property_type, unit_number').eq('id', link.property_id).eq('user_id', link.user_id).maybeSingle(),
    db.from('profiles').select('display_name').eq('id', link.user_id).maybeSingle(),
    db.auth.admin.getUserById(link.user_id),
    db.from('property_charges')
      .select('id, kind, direction, responsible, due_date, amount, penalty, inflation_adj, paid_date, paid_amount, is_estimate, not_issued_at')
      .eq('user_id', link.user_id).eq('property_id', link.property_id),
    db.from('property_receipts')
      .select('id, charge_id, link_id, amount, paid_on, created_at, rejected_at, reject_reason, needs_review')
      .eq('user_id', link.user_id).eq('property_id', link.property_id),
  ])
  if (charges.error || receipts.error || !lease.data?.is_active || !lease.data.tenant_email?.trim()) return null
  const { dateStr: today } = getNowChile()
  const rows = (charges.data ?? []).map(c => ({ ...c, not_issued: !!c.not_issued_at })) as PortalCharge[]
  const list = (receipts.data ?? []) as Receipt[]
  const unit = property.data?.unit_number
  return {
    link, today, receipts: list,
    all: allTenantItems(rows, list, today, link.created_at),
    tenantEmail: lease.data.tenant_email.trim(),
    ownerEmail: owner.data.user?.email ?? null,
    dueDay: lease.data.rent_due_day,
    ctx: {
      tenant: lease.data.tenant_name.trim().split(/\s+/)[0],
      owner: profile.data?.display_name?.trim() || 'quien te arrienda',
      place: unit ? `${property.data?.property_type === 'departamento' ? 'Depto' : 'Casa'} ${unit}` : 'Tu arriendo',
      url: `${SITE_URL}/depto#${makeToken(link.id, secret)}`,
    },
  }
}

export async function linkById(db: SupabaseClient, id: string): Promise<LinkRow | null> {
  const { data } = await db.from('property_tenant_links').select('*').eq('id', id).is('revoked_at', null).maybeSingle()
  return data as LinkRow | null
}

const refOf = (link: LinkRow, ref: string) => `tenant:${link.id}:${ref}`

/** Anota el correo; false = ya se había enviado (o no se pudo anotar: no se arriesga a repetir). */
async function claim(db: SupabaseClient, link: LinkRow, ref: string): Promise<boolean> {
  const { error } = await db.from('notification_log')
    .insert({ user_id: link.user_id, type: 'tenant_mail', ref_key: refOf(link, ref) })
  if (error && error.code !== '23505') console.error('[tenant-mail] no se pudo anotar', error.message)
  return !error
}

const release = (db: SupabaseClient, link: LinkRow, refs: string[]) =>
  db.from('notification_log').delete().in('ref_key', refs.map(r => refOf(link, r)))

async function deliver(to: string, mail: Mail, replyTo: string | null): Promise<boolean> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Bolsillo Mágico <noreply@bolsillomagico.com>', to, subject: mail.subject, html: mail.html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) console.error('[tenant-mail] Resend respondió', res.status)
    return res.ok
  } catch (e) {
    console.error('[tenant-mail] no salió', (e as Error).message)
    return false
  }
}

/** Una sola vez por `ref`. Si el envío falla se libera para reintentar. */
async function sendOnce(db: SupabaseClient, box: Mailbox, ref: string, to: string, mail: Mail): Promise<boolean> {
  if (!await claim(db, box.link, ref)) return false
  const ok = await deliver(to, mail, to === box.ownerEmail ? null : box.ownerEmail)
  if (!ok) await release(db, box.link, [ref])
  return ok
}

type Outcome = { ok: true } | { ok: false; error: string }
const FAILED = 'El correo no salió. Intenta otra vez.'

/** Bienvenida: es lo que activa todos los demás correos. */
export async function sendWelcome(db: SupabaseClient, box: Mailbox): Promise<Outcome> {
  if (!await deliver(box.tenantEmail, welcomeMail(box.ctx, box.dueDay), box.ownerEmail)) return { ok: false, error: FAILED }
  const { error } = await db.from('property_tenant_links')
    .update({ emails_enabled_at: new Date().toISOString() }).eq('id', box.link.id)
  if (error) return { ok: false, error: 'El correo salió, pero no se pudieron activar los siguientes.' }
  await claim(db, box.link, 'welcome')
  return { ok: true }
}

/** Recordatorio que la dueña manda a mano: uno por día. */
export async function sendManualReminder(db: SupabaseClient, box: Mailbox): Promise<Outcome> {
  const visible = visibleItems(box.all, box.today)
  const missing = pendingNow(visible, box.today)
  if (!missing.length) return { ok: false, error: 'No falta ningún comprobante.' }
  if (box.link.reminders_off_at) return { ok: false, error: 'Pidió no recibir recordatorios. Escríbele directamente.' }
  const ref = `manual:${box.today}`
  const only = missing.length === 1 && missing[0].kind === 'rent' && missing[0].dueDate >= box.today
  const received = box.all.filter(i => i.month === missing[0].month && !missing.includes(i) && i.state !== 'no_emitida' && i.state !== 'incompleto')
  const mail = only ? rentMail(box.ctx, missing[0], box.today) : missingMail(box.ctx, missing, received, box.today)
  if (!await claim(db, box.link, ref)) return { ok: false, error: 'Ya le enviaste un recordatorio hoy.' }
  if (await deliver(box.tenantEmail, mail, box.ownerEmail)) return { ok: true }
  await release(db, box.link, [ref])
  return { ok: false, error: FAILED }
}

/** Aviso de que un comprobante se rechazó, con su motivo. */
export async function sendAgain(db: SupabaseClient, box: Mailbox, receiptId: string): Promise<boolean> {
  const r = box.receipts.find(x => x.id === receiptId && x.rejected_at && x.reject_reason)
  const item = r && box.all.find(i => i.id === r.charge_id)
  if (!r || !item || !box.link.emails_enabled_at) return false
  return sendOnce(db, box, `again:${r.id}`, box.tenantEmail, againMail(box.ctx, item, r.reject_reason!))
}

/**
 * Confirma lo que él acaba de enviar: un solo correo por tanda, o el de mes
 * completo si con eso terminó. A la dueña le avisa si venía el arriendo. Cada
 * comprobante se anota aparte, así que llamarlo dos veces no repite nada.
 */
export async function confirmUploads(db: SupabaseClient, box: Mailbox): Promise<number> {
  if (!box.link.emails_enabled_at) return 0
  const since = Date.now() - 36 * 3_600_000
  const recent = box.receipts.filter(r => r.link_id === box.link.id && !r.rejected_at && Date.parse(r.created_at) >= since
    && Date.parse(r.created_at) >= Date.parse(box.link.emails_enabled_at!))
  const fresh: Receipt[] = []
  for (const r of recent) if (await claim(db, box.link, `receipt:${r.id}`)) fresh.push(r)
  const lines = fresh.flatMap(r => {
    const item = box.all.find(i => i.id === r.charge_id)
    return item ? [{ item, receipt: r }] : []
  })
  if (!lines.length) return 0

  let sent = 0
  const months = Array.from(new Set(lines.map(l => l.item.month)))
  const complete = months.length === 1 ? monthComplete(box.all, months[0]) : null
  const amounts: Record<string, number> = {}
  for (const r of box.receipts) if (!r.rejected_at) amounts[r.charge_id] = (amounts[r.charge_id] ?? 0) + r.amount
  const asComplete = !!complete && await claim(db, box.link, `complete:${months[0]}`)
  const mail = asComplete
    ? completeMail(box.ctx, months[0], complete!, amounts)
    : receivedMail(box.ctx, lines.map(({ item, receipt }) => ({ ...item, amount: receipt.amount, paidOn: receipt.paid_on })))
  if (await deliver(box.tenantEmail, mail, box.ownerEmail)) sent++
  else await release(db, box.link, [...fresh.map(r => `receipt:${r.id}`), ...(asComplete ? [`complete:${months[0]}`] : [])])

  const rents = lines.filter(l => l.item.kind === 'rent')
  if (box.ownerEmail) for (const { item, receipt } of rents) {
    const mail = ownerRentMail(box.ctx, item, amounts[item.id] ?? receipt.amount, receipt.paid_on, SITE_URL)
    if (await sendOnce(db, box, `owner-rent:${receipt.id}`, box.ownerEmail, mail)) sent++
  }
  return sent
}

/** Lo del día para todos los enlaces con correos activos. La llama el cron. */
export async function sendDaily(db: SupabaseClient): Promise<{ sent: number; errors: string[] }> {
  const { data, error } = await db.from('property_tenant_links').select('*')
    .is('revoked_at', null).not('emails_enabled_at', 'is', null)
  if (error) return { sent: 0, errors: [error.message] }
  let sent = 0
  const errors: string[] = []
  for (const link of (data ?? []) as LinkRow[]) {
    try {
      const box = await openMailbox(db, link)
      if (!box) continue
      // Por si cerró la página antes de que saliera la confirmación.
      sent += await confirmUploads(db, box)
      if (link.reminders_off_at) continue
      for (const r of remindersFor(box.all, box.today)) {
        const mail = r.type === 'bills' ? missingMail(box.ctx, r.missing, r.received, box.today) : rentMail(box.ctx, r.rent, box.today)
        if (await sendOnce(db, box, r.ref, box.tenantEmail, mail)) sent++
      }
    } catch (e) { errors.push(`${link.id}: ${(e as Error).message}`) }
  }
  return { sent, errors }
}
