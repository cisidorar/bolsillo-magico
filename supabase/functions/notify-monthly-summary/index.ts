/**
 * notify-monthly-summary — Edge Function
 *
 * Corre diariamente (pg_cron). Solo actúa si hoy es el último día del mes.
 * Envía un resumen completo del mes: total, vs anterior, top categorías y top gastos.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { monthlyMail, sample } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

Deno.serve(async (req: Request) => {
  const url  = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const force = url.searchParams.get('force') === 'true' || body?.force === true

  const now        = new Date()
  const today      = now.getDate()
  const year       = now.getFullYear()
  const month      = now.getMonth() + 1   // mes actual (ej. julio = 7)
  const isFirstDay = today === 1

  if (!isFirstDay && !force) {
    return new Response(`Not the first day of the month (day ${today})`, { status: 200 })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  // Mes a resumir: el mes anterior (ej. si hoy es 1 julio → resumir junio)
  const summaryMonth   = month === 1 ? 12 : month - 1
  const summaryYear    = month === 1 ? year - 1 : year
  const summaryLastDay = new Date(summaryYear, summaryMonth, 0).getDate()
  const monthStr       = `${summaryYear}-${String(summaryMonth).padStart(2, '0')}`
  const monthStart     = `${monthStr}-01`
  const monthEnd       = `${monthStr}-${String(summaryLastDay).padStart(2, '0')}`

  // Mes anterior al resumido (para comparar delta)
  const prevMonth   = summaryMonth === 1 ? 12 : summaryMonth - 1
  const prevYear    = summaryMonth === 1 ? summaryYear - 1 : summaryYear
  const prevStr     = `${prevYear}-${String(prevMonth).padStart(2, '0')}`
  const prevLastDay = new Date(prevYear, prevMonth, 0).getDate()
  const prevStart   = `${prevStr}-01`
  const prevEnd     = `${prevStr}-${String(prevLastDay).padStart(2, '0')}`

  // MODO TEST: enviar correo de muestra sin tocar la DB
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) {
      return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    }
    const ok = await sendMail(testEmail, monthlyMail(sample(SITE_URL)))
    return new Response(JSON.stringify({ test: true, ok }), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Usuarios con notify_monthly = true
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, monthly_invest_goal')
    .eq('notify_monthly', true)

  if (!profiles || profiles.length === 0) {
    return new Response('No users with monthly notifications', { status: 200 })
  }

  const userIds = profiles.map(p => p.id)

  // Emails
  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  // Gastos del mes actual (con descripción y fecha para el top 3)
  const { data: currentExpenses } = await supabase
    .from('expenses')
    .select('user_id, amount, category_id, recurring_expense_id, description, date')
    .in('user_id', userIds)
    .gte('date', monthStart)
    .lte('date', monthEnd)

  // Gastos del mes anterior
  const { data: prevExpenses } = await supabase
    .from('expenses')
    .select('user_id, amount')
    .in('user_id', userIds)
    .gte('date', prevStart)
    .lte('date', prevEnd)

  // Categorías
  const { data: categories } = await supabase
    .from('categories')
    .select('id, name, color, bg_color, icon')

  const catMap = new Map((categories ?? []).map(c => [c.id, c]))

  // ── Construcción de patrimonio (jul 2026) ─────────────────────────────────
  // Por convención de la app, el sueldo del mes ANTERIOR al resumido financia
  // los gastos del mes resumido (`prevMonth`/`prevYear` ya calculados arriba).
  const { data: fundingIncomes } = await supabase
    .from('incomes')
    .select('user_id, amount')
    .in('user_id', userIds)
    .eq('month', prevMonth)
    .eq('year', prevYear)
  const fundingIncomeMap = new Map((fundingIncomes ?? []).map(r => [r.user_id, r.amount]))

  const { data: investedRows } = await supabase
    .from('usd_purchases')
    .select('user_id, total_paid_clp')
    .in('user_id', userIds)
    .eq('kind', 'deposit')
    .gte('purchase_date', monthStart)
    .lte('purchase_date', monthEnd)
  const investedMap = new Map<string, number>()
  for (const r of (investedRows ?? [])) {
    investedMap.set(r.user_id, (investedMap.get(r.user_id) ?? 0) + r.total_paid_clp)
  }

  const { data: netWorthRows } = await supabase
    .from('net_worth_snapshots')
    .select('user_id, month, year, net_clp')
    .in('user_id', userIds)
    .or(`and(month.eq.${summaryMonth},year.eq.${summaryYear}),and(month.eq.${prevMonth},year.eq.${prevYear})`)
  const netWorthDeltaMap = new Map<string, number>()
  for (const uid of userIds) {
    const cur  = (netWorthRows ?? []).find(r => r.user_id === uid && r.month === summaryMonth && r.year === summaryYear)
    const prev = (netWorthRows ?? []).find(r => r.user_id === uid && r.month === prevMonth && r.year === prevYear)
    if (cur?.net_clp != null && prev?.net_clp != null) {
      netWorthDeltaMap.set(uid, cur.net_clp - prev.net_clp)
    }
  }

  let sent = 0; let skipped = 0

  for (const profile of profiles) {
    const email = emailMap.get(profile.id)
    if (!email) { skipped++; continue }

    // Idempotencia: una por mes (omitir en modo force/test)
    const refKey = `${monthStr}:monthly:${profile.id}`
    if (!force) {
      const { error: logErr } = await supabase
        .from('notification_log')
        .insert({ user_id: profile.id, type: 'monthly', ref_key: refKey })
        .select().single()
      if (logErr) { skipped++; continue }
    }

    const userCurrent = (currentExpenses ?? []).filter(e => e.user_id === profile.id)
    const userPrev    = (prevExpenses ?? []).filter(e => e.user_id === profile.id)

    const totalCurrent   = userCurrent.reduce((s, e) => s + e.amount, 0)
    const totalPrev      = userPrev.reduce((s, e) => s + e.amount, 0)
    const totalRecurring = userCurrent
      .filter(e => e.recurring_expense_id)
      .reduce((s, e) => s + e.amount, 0)
    const txCount        = userCurrent.length
    const dailyAvg       = txCount > 0 ? Math.round(totalCurrent / summaryLastDay) : 0

    const delta    = totalPrev > 0 ? Math.round(((totalCurrent - totalPrev) / totalPrev) * 100) : null
    const deltaAbs = totalCurrent - totalPrev

    // Top 5 categorías
    const catTotals = new Map<string, number>()
    for (const e of userCurrent) {
      if (e.category_id) {
        catTotals.set(e.category_id, (catTotals.get(e.category_id) ?? 0) + e.amount)
      }
    }
    const topCats = [...catTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, total]) => ({ cat: catMap.get(id), total }))
      .filter(x => x.cat)

    // Top 3 gastos por monto
    const top3 = [...userCurrent]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3)
      .map(e => ({
        description: e.description ?? 'Gasto',
        date: e.date,
        amount: e.amount,
        catName: e.category_id ? (catMap.get(e.category_id)?.name ?? '') : '',
      }))

    const recurringPct = totalCurrent > 0 ? Math.round((totalRecurring / totalCurrent) * 100) : 0

    // Construcción de patrimonio — cada métrica es null si falta el dato
    // base (usuario que no registra ingreso, o sin meta de aporte, etc.)
    const fundingIncome     = fundingIncomeMap.get(profile.id) ?? null
    const investedThisMonth = investedMap.get(profile.id) ?? 0
    const monthlyInvestGoal = (profile as { monthly_invest_goal?: number | null }).monthly_invest_goal ?? null
    const savingsRatePct    = fundingIncome && fundingIncome > 0
      ? Math.round(((fundingIncome - totalCurrent - investedThisMonth) / fundingIncome) * 100)
      : null
    const netWorthDeltaClp  = netWorthDeltaMap.get(profile.id) ?? null

    const monthLabel = new Date(summaryYear, summaryMonth - 1, 1).toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    // Capitalizar primera letra
    const monthLabelCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)

    const ok = await sendMail(email, monthlyMail({
      siteUrl: SITE_URL, displayName: profile.display_name ?? '', monthLabel: monthLabelCap, month: summaryMonth, year: summaryYear,
      total: totalCurrent, delta, deltaAbs, txCount, dailyAvg, recurringPct,
      topCats: topCats.map(({ cat, total }) => ({ name: cat!.name, color: cat!.color, total })), top3,
      savingsRatePct, invested: investedThisMonth, investGoal: monthlyInvestGoal, netWorthDelta: netWorthDeltaClp,
    }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      if (!force) await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
