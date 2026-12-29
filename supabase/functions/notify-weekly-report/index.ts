/**
 * notify-weekly-report — Edge Function
 *
 * Corre semanalmente (pg_cron, lunes), después de /api/cron/weekly-report
 * (Vercel) — ese cron ya calculó el informe completo (señales de la semana,
 * niveles, calendario de resultados, benchmark vs SPY, contexto macro) para
 * CADA usuario y lo dejó en weekly_reports.payload. Esta función SOLO lee esa
 * fila, arma el correo y lo manda — no recalcula nada técnico (mismo patrón
 * que notify-watchlist-digest / daily_signals).
 *
 * Si un usuario no tiene fila para la semana (sin watchlist ni posiciones con
 * historia suficiente), no recibe correo.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import type { TickerInfo } from '../_shared/stocks.ts'
import { weeklyMail, type WeeklyReportPayload } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

function mondayOfCL(): string {
  const utc = new Date()
  const cl  = new Date(utc.toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  const day = cl.getDay()
  const diff = day === 0 ? -6 : 1 - day
  cl.setDate(cl.getDate() + diff)
  const y = cl.getFullYear(), m = String(cl.getMonth() + 1).padStart(2, '0'), d = String(cl.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

Deno.serve(async (req: Request) => {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
  // ago 2026: preferir el weekStart que manda el cron (ya calculado, mismo
  // momento en que escribió weekly_reports) — mondayOfCL() acá es solo un
  // fallback para invocación manual sin body. Dos implementaciones de "lunes
  // de esta semana en Chile" corriendo por separado se desincronizaron al
  // menos una vez y se comieron el correo sin ningún error visible.
  let weekStart = mondayOfCL()
  try {
    const body = await req.json()
    if (body?.weekStart) weekStart = body.weekStart
  } catch { /* sin body (invocación manual) — usar mondayOfCL() */ }

  const { data: rows, error } = await supabase
    .from('weekly_reports')
    .select('user_id, payload')
    .eq('week_start', weekStart)

  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  if (!rows || rows.length === 0) {
    return new Response(JSON.stringify({ sent: 0, users: 0 }), { headers: { 'Content-Type': 'application/json' } })
  }

  const userIds = rows.map(r => r.user_id as string)

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, notify_weekly_report')
    .in('id', userIds)
  const profileMap = new Map((profiles ?? []).map(p => [p.id, p as { display_name: string | null; notify_weekly_report: boolean }]))

  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  // Nombre/dominio por ticker (logos), cacheados por la app en price_cache.
  const allTickers = [...new Set(rows.flatMap(r => ((r.payload as WeeklyReportPayload).items ?? []).map(i => i.ticker)))]
  const { data: priceCacheRows } = allTickers.length > 0
    ? await supabase.from('price_cache').select('ticker, name, domain').in('ticker', allTickers)
    : { data: [] as { ticker: string; name: string | null; domain: string | null }[] }
  const infoMap = new Map<string, TickerInfo>(
    (priceCacheRows ?? []).map(r => [r.ticker as string, { name: r.name as string | null, domain: r.domain as string | null }]),
  )

  // El informe se calcula con los datos de la semana que termina, pero se
  // envía el domingo por la noche y su contenido nuevo (veredicto + "lo que
  // viene") apunta hacia adelante. Etiquetarlo con el lunes que YA pasó
  // ("SEMANA DEL 3 de agosto" leído el 9) se lee como un correo atrasado —
  // el label muestra el lunes que empieza, que es la semana sobre la que Cas
  // va a decidir algo.
  const weekStartDate = new Date(weekStart + 'T12:00:00')
  weekStartDate.setDate(weekStartDate.getDate() + 7)
  const weekLabel = weekStartDate.toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })

  let sent = 0, skipped = 0
  for (const row of rows) {
    const userId  = row.user_id as string
    const payload = row.payload as WeeklyReportPayload
    const profile = profileMap.get(userId)
    if (!profile || profile.notify_weekly_report === false) { skipped++; continue }

    const email = emailMap.get(userId)
    if (!email) { skipped++; continue }
    if (payload.items.length === 0) { skipped++; continue }

    const refKey = `${weekStart}:weekly_report:${userId}`
    const { error: logErr } = await supabase
      .from('notification_log')
      .insert({ user_id: userId, type: 'weekly_report', ref_key: refKey })
      .select().single()
    if (logErr) { skipped++; continue }   // ya se envió esta semana

    const ok = await sendMail(email, weeklyMail({ siteUrl: SITE_URL, displayName: profile.display_name ?? '', payload, infoMap, weekLabel }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, users: rows.length, skipped }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
