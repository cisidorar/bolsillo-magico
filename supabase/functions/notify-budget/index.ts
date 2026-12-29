/**
 * notify-budget — Edge Function
 *
 * Corre diariamente (pg_cron). Detecta usuarios que superaron el 80% o el 100%
 * de su presupuesto mensual y les envía una alerta por email.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { budgetMail, sample } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

Deno.serve(async (req: Request) => {
  const url  = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const force = url.searchParams.get('force') === 'true' || body?.force === true

  const now      = new Date()
  const month    = now.getMonth() + 1
  const year     = now.getFullYear()
  const monthStr = `${year}-${String(month).padStart(2, '0')}`

  // MODO TEST: enviar correo de muestra sin DB
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(testEmail, budgetMail(sample(SITE_URL, body?.over === true)))
    return new Response(JSON.stringify({ test: true, ok }), { headers: { 'Content-Type': 'application/json' } })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  const { data: budgetData, error: bErr } = await supabase
    .from('budgets')
    .select('user_id, amount')
    .eq('month', month)
    .eq('year', year)
  if (bErr) return new Response(JSON.stringify({ error: bErr.message }), { status: 500 })
  if (!budgetData || budgetData.length === 0) return new Response('No budgets found', { status: 200 })
  const budgets = budgetData

  const userIds = budgets.map(b => b.user_id)

  const { data: expenses } = await supabase
    .from('expenses')
    .select('user_id, amount')
    .in('user_id', userIds)
    .gte('date', `${monthStr}-01`)
    .lte('date', now.toISOString().slice(0, 10))

  const totalByUser = new Map<string, number>()
  for (const e of expenses ?? []) {
    totalByUser.set(e.user_id, (totalByUser.get(e.user_id) ?? 0) + e.amount)
  }

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, notify_budget, budget_alert_pct')
    .in('id', userIds)
    .eq('notify_budget', true)

  const profileMap = new Map((profiles ?? []).map(p => [p.id, p]))

  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  let sent = 0; let skipped = 0

  for (const budget of budgets) {
    const profile = profileMap.get(budget.user_id)
    if (!profile) { skipped++; continue }

    const email = emailMap.get(budget.user_id)
    if (!email) { skipped++; continue }

    const total  = totalByUser.get(budget.user_id) ?? 0
    const pct    = Math.round((total / budget.amount) * 100)

    // Umbral personalizado por usuario (default 80%)
    const threshold = (profile as { budget_alert_pct?: number }).budget_alert_pct ?? 80
    let alertType: 'budget_80' | 'budget_100' | null = null
    if (pct >= 100)            alertType = 'budget_100'
    else if (pct >= threshold) alertType = 'budget_80'

    if (!alertType) { skipped++; continue }

    const refKey = `${monthStr}:${alertType}:${budget.user_id}`
    const { error: logErr } = await supabase
      .from('notification_log')
      .insert({ user_id: budget.user_id, type: alertType, ref_key: refKey })
      .select().single()
    if (logErr) { skipped++; continue }

    const monthName   = new Date(year, month - 1, 1)
      .toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    const monthCap    = monthName.charAt(0).toUpperCase() + monthName.slice(1)
    // Día 0 del mes siguiente = último día del mes actual (truco estándar de Date)
    const daysLeft    = new Date(year, month, 0).getDate() - now.getDate()

    const ok = await sendMail(email, budgetMail({
      siteUrl: SITE_URL, displayName: profile.display_name ?? '', over: alertType === 'budget_100',
      total, budget: budget.amount, pct, monthLabel: monthCap, daysLeft,
    }))

    if (ok) sent++
    else {
      // El insert de notification_log ya se hizo arriba (para el chequeo de
      // duplicados) — si el envío falla, hay que borrar esa fila. Si no,
      // ref_key queda "quemado" y todos los reintentos futuros de este mes
      // se saltan silenciosamente (skipped) aunque el correo nunca haya
      // llegado. Nos pasó con notify-budget: usuario llegó al 91% sin haber
      // recibido nunca el aviso de 80% porque el primer intento falló.
      await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
