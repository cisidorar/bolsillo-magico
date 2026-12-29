/**
 * notify-fomc-reminder — Edge Function
 *
 * A pedido de Cas (jul 2026, tras el FOMC del 29 jul): un aviso una semana
 * antes de que la Fed decida tasas, con el día de la reunión y hacia dónde
 * el mercado tiene precio para que se mueva.
 *
 * OJO — no es una probabilidad tipo CME FedWatch. No hay API gratuita y
 * confiable para eso, y un número mal scrapeado es peor que ninguno (ver
 * ROADMAP-macro-tasas.md, sección "Fuera de alcance, a propósito"). En vez de
 * eso se muestra el proxy honesto que ya usa /inversiones: el spread entre el
 * bono del Tesoro a 2 años y la tasa de fondos federales, traducido a "el
 * mercado tiene precio para ~N movimientos de 25pb" — mismo texto que ya ve
 * el usuario en la card "Tu semana".
 *
 * Corre diariamente (pg_cron), después de /api/cron/sync-prices (Vercel) —
 * ese cron ya calculó nextFomcMeeting() + el spread y dejó la frase lista en
 * fomc_alerts.sentence. Esta función SOLO lee esa fila y arma el correo — no
 * recalcula nada (mismo patrón que notify-watchlist-digest/daily_signals y
 * notify-weekly-report/weekly_reports: Deno no puede importar
 * lib/market-week.ts ni lib/rate-path.ts).
 *
 * Idempotente por (usuario, meeting_date): aunque el cron corra todos los
 * días dentro de la ventana de 7 días, cada usuario recibe UN solo correo por
 * reunión — "un aviso", como pidió Cas, no un recordatorio diario que agobie.
 *
 * Solo se manda a usuarios con notify_fomc = true Y actividad de inversión
 * (watchlist o posiciones) — un aviso sobre tasas de la Fed no aporta nada a
 * quien no invierte en acciones.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { fomcMail } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

function todayInCL(): string {
  const utc = new Date()
  const cl  = new Date(utc.toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  const y = cl.getFullYear(), m = String(cl.getMonth() + 1).padStart(2, '0'), d = String(cl.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

Deno.serve(async (_req: Request) => {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
  const today = todayInCL()

  // 1. ¿Hay una reunión dentro de los próximos 7 días? (el cron de Vercel solo
  // escribe/actualiza esta fila cuando nextFomcMeeting(today, 7) encuentra una)
  const { data: alert, error: alertErr } = await supabase
    .from('fomc_alerts')
    .select('meeting_date, sentence, direction')
    .gte('meeting_date', today)
    .order('meeting_date', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (alertErr) return new Response(JSON.stringify({ error: alertErr.message }), { status: 500 })
  if (!alert) return new Response(JSON.stringify({ sent: 0, reason: 'sin reunión de la Fed en los próximos 7 días' }), { headers: { 'Content-Type': 'application/json' } })

  const meetingDate = alert.meeting_date as string
  const daysUntil = Math.round((new Date(meetingDate + 'T12:00:00').getTime() - new Date(today + 'T12:00:00').getTime()) / 86_400_000)
  if (daysUntil > 7) {
    return new Response(JSON.stringify({ sent: 0, reason: 'la próxima reunión aún está a más de 7 días' }), { headers: { 'Content-Type': 'application/json' } })
  }

  // 2. Usuarios con notify_fomc = true...
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, notify_fomc')
    .eq('notify_fomc', true)
  if (!profiles || profiles.length === 0) {
    return new Response(JSON.stringify({ sent: 0, reason: 'sin usuarios con notify_fomc activo' }), { headers: { 'Content-Type': 'application/json' } })
  }
  const candidateIds = profiles.map(p => p.id as string)

  // ...Y con actividad de inversión (watchlist o posiciones) — un aviso sobre
  // tasas de la Fed no aporta nada a quien no invierte en acciones.
  const [{ data: wl }, { data: pos }] = await Promise.all([
    supabase.from('watchlist').select('user_id').in('user_id', candidateIds),
    supabase.from('stock_positions').select('user_id').in('user_id', candidateIds),
  ])
  const investorIds = new Set([...(wl ?? []).map(r => r.user_id as string), ...(pos ?? []).map(r => r.user_id as string)])
  const profileMap = new Map(profiles.map(p => [p.id as string, p as { display_name: string | null }]))
  const userIds = candidateIds.filter(id => investorIds.has(id))

  if (userIds.length === 0) {
    return new Response(JSON.stringify({ sent: 0, reason: 'ningún usuario con notify_fomc invierte en acciones' }), { headers: { 'Content-Type': 'application/json' } })
  }

  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  const meetingLabel = new Date(meetingDate + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })

  let sent = 0, skipped = 0
  for (const userId of userIds) {
    const email = emailMap.get(userId)
    if (!email) { skipped++; continue }

    // Idempotente por (usuario, reunión): un solo correo por reunión, sin
    // importar cuántos días dentro de la ventana de 7 corra el cron.
    const refKey = `${meetingDate}:fomc-reminder:${userId}`
    const { error: logErr } = await supabase
      .from('notification_log')
      .insert({ user_id: userId, type: 'fomc_reminder', ref_key: refKey })
      .select().single()
    if (logErr) { skipped++; continue }   // ya se envió para esta reunión

    const profile = profileMap.get(userId)
    const ok = await sendMail(email, fomcMail({
      siteUrl: SITE_URL, displayName: profile?.display_name ?? '', meetingLabel, daysUntil, sentence: alert.sentence as string,
    }))

    if (ok) sent++
    else {
      // Ver notify-budget: si el envío falla hay que borrar el log recién
      // insertado, si no ref_key queda "quemado" y bloquea reintentos.
      await supabase.from('notification_log').delete().eq('ref_key', refKey)
    }
  }

  return new Response(JSON.stringify({ sent, candidates: userIds.length, skipped, meetingDate }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
