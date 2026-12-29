/**
 * notify-recurring-reminder — Edge Function
 *
 * Recibe ?type=due   → Envía recordatorio de gastos recurrentes que vencen HOY y no están registrados.
 * Recibe ?type=overdue → Envía aviso de gastos que vencieron AYER y siguen sin registrarse.
 *
 * Corre diariamente vía pg_cron (dos schedules, uno por tipo).
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { reminderMail, sample, type ReminderItem } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayInCL(): Date {
  // Hora actual en Santiago (UTC-3 / UTC-4 en verano; usamos UTC-4 como aproximación segura)
  const utc = new Date()
  return new Date(utc.toLocaleString('en-US', { timeZone: 'America/Santiago' }))
}

// ── Handler ───────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request) => {
  const url  = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const type  = (url.searchParams.get('type') ?? body?.type ?? 'due') as string
  const force = url.searchParams.get('force') === 'true' || body?.force === true

  if (type !== 'due' && type !== 'overdue') {
    return new Response('Invalid type. Use ?type=due or ?type=overdue', { status: 400 })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  const cl       = todayInCL()
  const year     = cl.getFullYear()
  const month    = cl.getMonth() + 1                     // 1-12
  const today    = cl.getDate()
  const monthStr = `${year}-${String(month).padStart(2, '0')}`
  const monthStart = `${monthStr}-01`

  const targetDate = `${monthStr}-${String(today).padStart(2, '0')}`

  const prevMonth    = month === 1 ? 12 : month - 1
  const prevYear     = month === 1 ? year - 1 : year
  const prevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}`
  const prevMonthStart = `${prevMonthStr}-01`

  // MODO TEST: enviar correo de muestra sin DB
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) return new Response('Pasa tu email: {"type":"due","force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(testEmail, reminderMail(sample(SITE_URL, type)))
    return new Response(JSON.stringify({ test: true, ok }), { headers: { 'Content-Type': 'application/json' } })
  }

  // 1. Usuarios con notify_recurring = true
  const { data: profiles, error: pErr } = await supabase
    .from('profiles')
    .select('id, display_name, notify_recurring')
    .eq('notify_recurring', true)

  if (pErr) return new Response(JSON.stringify({ error: pErr.message }), { status: 500 })
  if (!profiles || profiles.length === 0) {
    return new Response('No users with recurring notifications', { status: 200 })
  }

  const userIds = profiles.map((p: { id: string }) => p.id)

  // 2. Emails
  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map((u: { id: string; email?: string }) => [u.id, u.email]))
  const profileMap = new Map(profiles.map((p: { id: string; display_name: string | null }) => [p.id, p]))

  // 3. Gastos recurrentes manuales que vencen el día target (o todos si force=true)
  const recurringQuery = supabase
    .from('recurring_expenses')
    .select(`
      id, user_id, name, amount, billing_day, billing_month, domain,
      category:categories(name, color, bg_color, icon)
    `)
    .in('user_id', userIds)
    .eq('auto_register', false)
    .eq('is_active', true)

  if (!force) {
    if (type === 'due') {
      recurringQuery.eq('billing_day', today)
    }
    // Para overdue: traemos todos y filtramos en JS (maneja cruce de mes)
  }

  const { data: allRecurring, error: rErr } = await recurringQuery

  if (rErr) return new Response(JSON.stringify({ error: rErr.message }), { status: 500 })
  if (!allRecurring || allRecurring.length === 0) {
    return new Response(`No recurring expenses matched`, { status: 200 })
  }

  // Filtrar según tipo y manejo cross-month
  // overdue cross-month: si billing_day > today y estamos en los primeros 15 días,
  // el cobro era del ciclo del mes anterior
  const recurring = allRecurring.filter((r: { billing_day: number; billing_month: number | null }) => {
    if (type === 'due') {
      return r.billing_month === null || r.billing_month === month
    }
    // overdue
    if (r.billing_day < today) {
      // vencido en el ciclo del mes actual
      return r.billing_month === null || r.billing_month === month
    } else if (r.billing_day > today && today <= 15) {
      // vencido en el ciclo del mes anterior (cruce de mes)
      return r.billing_month === null || r.billing_month === prevMonth
    }
    return false
  })

  if (!recurring.length) {
    return new Response('No matching recurring expenses after filter', { status: 200 })
  }

  // 4. Gastos ya registrados este mes (y mes anterior para cross-month) para cada recurrente
  const recurringIds = recurring.map((r: { id: string }) => r.id)

  const [{ data: registered }, { data: prevRegistered }] = await Promise.all([
    supabase
      .from('expenses')
      .select('recurring_expense_id')
      .in('recurring_expense_id', recurringIds)
      .gte('date', monthStart)
      .lte('date', `${monthStr}-${String(today).padStart(2, '0')}`),
    today <= 15
      ? supabase
          .from('expenses')
          .select('recurring_expense_id')
          .in('recurring_expense_id', recurringIds)
          .gte('date', prevMonthStart)
          .lt('date', monthStart)
      : Promise.resolve({ data: [] }),
  ])

  const registeredSet = new Set(
    (registered ?? []).map((e: { recurring_expense_id: string }) => e.recurring_expense_id)
  )
  const prevRegisteredSet = new Set(
    (prevRegistered ?? []).map((e: { recurring_expense_id: string }) => e.recurring_expense_id)
  )

  // 5. Agrupar pendientes por usuario
  const pendingByUser = new Map<string, typeof recurring>()
  for (const r of recurring) {
    // Determinar si es cross-month (del ciclo anterior)
    const isCrossMonth = type === 'overdue' && r.billing_day > today && today <= 15
    if (isCrossMonth) {
      if (prevRegisteredSet.has(r.id)) continue  // pagado el mes anterior
    } else {
      if (registeredSet.has(r.id)) continue      // pagado este mes
    }
    const list = pendingByUser.get(r.user_id) ?? []
    list.push(r)
    pendingByUser.set(r.user_id, list)
  }

  if (pendingByUser.size === 0) {
    return new Response('All recurring expenses already registered', { status: 200 })
  }

  // 6. Enviar un email por usuario
  let sent = 0; let skipped = 0

  for (const [userId, items] of pendingByUser) {
    const email   = emailMap.get(userId)
    const profile = profileMap.get(userId)
    if (!email || !profile) { skipped++; continue }

    // Idempotencia:
    // - due: una vez por día por usuario
    // - overdue: una vez por MES por usuario (así captura pagos atrasados aunque el cron
    //   haya fallado días anteriores — la clave cambia en cuanto empieza el nuevo mes)
    const refKey = type === 'due'
      ? `${targetDate}:recurring-due:${userId}`
      : `${monthStr}:recurring-overdue:${userId}`
    if (!force) {
      const { error: logErr } = await supabase
        .from('notification_log')
        .insert({ user_id: userId, type: `recurring_${type}`, ref_key: refKey })
        .select().single()
      if (logErr) { skipped++; continue }  // ya enviado
    }

    const ok = await sendMail(email, reminderMail({
      siteUrl: SITE_URL, displayName: profile.display_name ?? '', type, items: items as unknown as ReminderItem[], today: targetDate,
    }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      if (!force) await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ type, sent, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
