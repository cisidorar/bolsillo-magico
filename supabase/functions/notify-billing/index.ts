/**
 * notify-billing — Edge Function
 *
 * Corre diariamente (pg_cron). Detecta usuarios con tarjeta de crédito
 * cuyo billing_day cierra mañana o pasado mañana.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { dayMonth } from '../_shared/email.ts'
import { billingMail, sample } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

Deno.serve(async (req: Request) => {
  const url  = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const force = url.searchParams.get('force') === 'true' || body?.force === true

  const now = new Date()

  // MODO TEST: enviar correo de muestra sin DB
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(testEmail, billingMail(sample(SITE_URL)))
    return new Response(JSON.stringify({ test: true, ok }), { headers: { 'Content-Type': 'application/json' } })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  // Todas las tarjetas de crédito con día de corte: el filtro por días de
  // anticipación es POR USUARIO (profiles.billing_alert_days, default 2).
  const { data: methods, error: mErr } = await supabase
    .from('payment_methods')
    .select('id, name, billing_day, user_id')
    .eq('card_type', 'credit')
    .not('billing_day', 'is', null)

  if (mErr) return new Response(JSON.stringify({ error: mErr.message }), { status: 500 })
  if (!methods || methods.length === 0) return new Response('No credit cards', { status: 200 })

  const userIds = [...new Set(methods.map(m => m.user_id))]

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, notify_billing, billing_alert_days')
    .in('id', userIds)
    .eq('notify_billing', true)

  // Días hasta el próximo cierre, con clamp a fin de mes (billing_day 30 en feb)
  function daysUntilClose(billingDay: number): number {
    const y = now.getFullYear(), m0 = now.getMonth(), today = now.getDate()
    const lastThis  = new Date(y, m0 + 1, 0).getDate()
    const closeThis = Math.min(billingDay, lastThis)
    if (closeThis >= today) return closeThis - today
    const lastNext = new Date(y, m0 + 2, 0).getDate()
    return (lastThis - today) + Math.min(billingDay, lastNext)
  }

  const { data: authUsers } = await supabase.auth.admin.listUsers()

  const emailMap   = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))
  const profileMap = new Map((profiles ?? []).map(p => [p.id, p]))

  let sent = 0; let skipped = 0

  for (const method of methods) {
    const profile = profileMap.get(method.user_id)
    if (!profile) { skipped++; continue }

    const email = emailMap.get(method.user_id)
    if (!email) { skipped++; continue }

    // Enviar solo cuando faltan exactamente los días configurados por el usuario
    const alertDays = (profile as { billing_alert_days?: number }).billing_alert_days ?? 2
    const daysUntil = daysUntilClose(method.billing_day)
    if (daysUntil !== alertDays) { skipped++; continue }
    const refKey    = `${now.toISOString().slice(0, 10)}:billing:${method.id}`

    const { error: logErr } = await supabase
      .from('notification_log')
      .insert({ user_id: method.user_id, type: 'billing', ref_key: refKey })
      .select().single()
    if (logErr) { skipped++; continue }

    const billingDay = method.billing_day
    const year  = now.getFullYear()
    const month = now.getMonth() + 1

    let periodStart: string
    if (now.getDate() > billingDay) {
      periodStart = `${year}-${String(month).padStart(2,'0')}-${String(billingDay + 1).padStart(2,'0')}`
    } else {
      const prevMonth = month === 1 ? 12 : month - 1
      const prevYear  = month === 1 ? year - 1 : year
      const lastDay   = new Date(year, prevMonth, 0).getDate()
      const startDay  = Math.min(billingDay + 1, lastDay)
      periodStart = `${prevYear}-${String(prevMonth).padStart(2,'0')}-${String(startDay).padStart(2,'0')}`
    }

    const { data: expenses } = await supabase
      .from('expenses')
      .select('amount')
      .eq('user_id', method.user_id)
      .eq('payment_method_id', method.id)
      .gte('date', periodStart)
      .lte('date', now.toISOString().slice(0, 10))

    const total = (expenses ?? []).reduce((s, e) => s + e.amount, 0)

    // La fecha sale de daysUntil: con el mes en curso, un cierre del mes siguiente mostraba uno ya pasado.
    const close = new Date(year, month - 1, now.getDate() + daysUntil)
    const closeDateLabel = dayMonth(`${close.getFullYear()}-${String(close.getMonth() + 1).padStart(2, '0')}-${String(close.getDate()).padStart(2, '0')}`)
    const ok = await sendMail(email, billingMail({
      siteUrl: SITE_URL, displayName: profile.display_name ?? '', cardName: method.name, daysUntil, closeDateLabel, total,
    }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
