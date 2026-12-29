/**
 * notify-watchlist-digest — Edge Function
 *
 * Corre diariamente (pg_cron), después de /api/cron/sync-prices (Vercel) —
 * ese cron ya calculó analyze() para CADA ticker de la watchlist (accionable
 * o no) y dejó el estado del día en daily_signals: una fila "primaria" por
 * usuario+ticker (buy/sell/caution/hold, mutuamente excluyentes) + una fila
 * 'target' aparte si además llegó a su precio objetivo ese día.
 * Esta función SOLO lee esa tabla, agrupa por usuario y manda UN correo por
 * usuario con el resumen completo del día — no recalcula nada técnico.
 *
 * Si un usuario no tiene ninguna fila hoy (nada en su watchlist con historia
 * suficiente), no recibe correo.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import type { TickerInfo } from '../_shared/stocks.ts'
import { digestMail, sample, type Decision, type Signal } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

function todayInCL(): string {
  // Fecha de hoy en Santiago — mismo criterio que el DEFAULT de daily_signals.signal_date
  const utc = new Date()
  const cl  = new Date(utc.toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  const y = cl.getFullYear(), m = String(cl.getMonth() + 1).padStart(2, '0'), d = String(cl.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const DIAS_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

// ── Días hábiles NYSE — segunda barrera además de la de sync-prices: si por
// lo que sea daily_signals tuviera filas de un fin de semana/feriado (cron
// manual, reintento, etc.), este correo NO debe salir igual.
// Feriados NYSE 2026 (actualizar cada año): https://www.nyse.com/markets/hours-calendars
const NYSE_HOLIDAYS_2026 = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25',
  '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
])

function isTradingDay(): boolean {
  const et  = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const day = et.getDay()
  if (day === 0 || day === 6) return false
  const y = et.getFullYear(), m = String(et.getMonth() + 1).padStart(2, '0'), d = String(et.getDate()).padStart(2, '0')
  return !NYSE_HOLIDAYS_2026.has(`${y}-${m}-${d}`)
}

function closeLabelET(): string {
  const et = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const dia = DIAS_ES[et.getDay()], mes = MESES_ES[et.getMonth()]
  return `${dia.toLowerCase()} ${et.getDate()} ${mes}`
}

// Si sync-prices corrió más de una vez el mismo día (reintento, prueba manual),
// puede quedar más de una fila por ticker con distinto kind (ninguna choca en
// el upsert porque el kind es parte de la clave). Acá nos quedamos con una
// sola por ticker, priorizando la más accionable.
const KIND_PRIORITY: Record<Signal['kind'], number> = { target: 0, sell: 1, buy: 2, caution: 3, hold: 4 }
function dedupeByTicker(signals: Signal[]): Signal[] {
  const best = new Map<string, Signal>()
  for (const s of signals) {
    const cur = best.get(s.ticker)
    if (!cur || KIND_PRIORITY[s.kind] < KIND_PRIORITY[cur.kind]) best.set(s.ticker, s)
  }
  return [...best.values()]
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const force = url.searchParams.get('force') === 'true' || body?.force === true

  // MODO TEST: enviar correo de muestra sin DB
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(testEmail, digestMail(sample(SITE_URL, body?.quiet === true)))
    return new Response(JSON.stringify({ test: true, ok }), { headers: { 'Content-Type': 'application/json' } })
  }

  if (!isTradingDay()) {
    return new Response(JSON.stringify({ skipped: 'non-trading day' }), { headers: { 'Content-Type': 'application/json' } })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
  const today = todayInCL()

  const { data: rows, error } = await supabase
    .from('daily_signals')
    .select('user_id, ticker, kind, message, price, change_pct, strong, watch, conviction_score, conviction_tier, price_zone')
    .eq('signal_date', today)

  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  if (!rows || rows.length === 0) {
    return new Response(JSON.stringify({ sent: 0, users: 0 }), { headers: { 'Content-Type': 'application/json' } })
  }
  const signals = rows as Signal[]

  // Decisión de portafolio del día — puede faltar (usuario sin watchlist con
  // historia suficiente todavía); el correo funciona igual sin ella, solo
  // sin el bloque de veredicto al inicio.
  const { data: decisionRows } = await supabase
    .from('daily_decisions')
    .select('user_id, ticker, tier, score, suggested_usd, verdict, reasons')
    .eq('decision_date', today)
  const decisionByUser = new Map<string, Decision>(
    ((decisionRows ?? []) as Decision[]).map(d => [d.user_id, d]),
  )

  // Nombre/dominio (logo) por ticker — cacheado por la app en price_cache.
  const tickers = [...new Set(signals.map(s => s.ticker))]
  const { data: priceCacheRows } = await supabase
    .from('price_cache')
    .select('ticker, name, domain')
    .in('ticker', tickers)
  const infoMap = new Map<string, TickerInfo>(
    (priceCacheRows ?? []).map(r => [r.ticker as string, { name: r.name as string | null, domain: r.domain as string | null }]),
  )

  const byUser = new Map<string, Signal[]>()
  for (const s of signals) {
    const list = byUser.get(s.user_id) ?? []
    list.push(s)
    byUser.set(s.user_id, list)
  }
  // Una fila por ticker — si sync-prices corrió dos veces hoy, no duplicar.
  for (const [uid, list] of byUser) byUser.set(uid, dedupeByTicker(list))

  const userIds = [...byUser.keys()]

  // Acciones que ya tiene cada usuario — para "tienes X acc." en las tarjetas destacadas.
  const { data: posRows } = await supabase
    .from('stock_positions')
    .select('user_id, ticker, shares')
    .in('user_id', userIds)
  const sharesByUser = new Map<string, Map<string, number>>()
  for (const p of posRows ?? []) {
    const uid = p.user_id as string, tk = p.ticker as string, sh = Number(p.shares)
    const m = sharesByUser.get(uid) ?? new Map<string, number>()
    m.set(tk, (m.get(tk) ?? 0) + sh)
    sharesByUser.set(uid, m)
  }

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, notify_watchlist_target')
    .in('id', userIds)
  const profileMap = new Map((profiles ?? []).map(p => [p.id, p as { display_name: string | null; notify_watchlist_target: boolean }]))

  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  let sent = 0, skipped = 0

  for (const [userId, userSignals] of byUser) {
    const profile = profileMap.get(userId)
    if (!profile || profile.notify_watchlist_target === false) { skipped++; continue }

    const email = emailMap.get(userId)
    if (!email) { skipped++; continue }

    // Idempotencia: un solo digest por usuario por día, aunque el cron corra dos veces
    const refKey = `${today}:watchlist_digest:${userId}`
    const { error: logErr } = await supabase
      .from('notification_log')
      .insert({ user_id: userId, type: 'watchlist_digest', ref_key: refKey })
      .select().single()
    if (logErr) { skipped++; continue }   // ya se envió hoy

    const ok = await sendMail(email, digestMail({
      siteUrl: SITE_URL, displayName: profile.display_name ?? '', signals: userSignals, infoMap,
      sharesMap: sharesByUser.get(userId) ?? new Map(), decision: decisionByUser.get(userId) ?? null, closeLabel: closeLabelET(),
    }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, users: byUser.size, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
