/**
 * notify-market-drop — Edge Function
 *
 * La invoca /api/cron/market-drop (Vercel) solo en días de caída fuerte, con
 * los reportes ya calculados: { reports: [{ userId, date, report, impact,
 * explanation, headlines }] }. Acá solo se filtra por preferencia
 * (profiles.notify_market_drop), se deduplica por notification_log y se manda
 * el correo — no se recalcula nada.
 *
 * Prueba sin DB: { "force": true, "email": "tu@email.com" } manda un correo de muestra.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { marketDropMail, sample, type Payload } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

Deno.serve(async (req: Request) => {
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* sin body */ }

  if (body.force === true) {
    const email = body.email as string | undefined
    if (!email) return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(email, marketDropMail(SITE_URL, 'Cas', sample(SITE_URL)))
    return json({ test: true, ok })
  }

  const reports = (Array.isArray(body.reports) ? body.reports : []) as Payload[]
  if (reports.length === 0) return json({ sent: 0, skipped: 0 })

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
  const userIds  = [...new Set(reports.map(r => r.userId))]
  const { data: profiles } = await supabase
    .from('profiles').select('id, display_name, notify_market_drop').in('id', userIds)
  const profileMap = new Map((profiles ?? []).map(p => [p.id, p]))
  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map(u => [u.id, u.email]))

  let sent = 0, skipped = 0
  for (const r of reports) {
    const profile = profileMap.get(r.userId)
    const email   = emailMap.get(r.userId)
    if (!profile || profile.notify_market_drop === false || !email) { skipped++; continue }

    const refKey = `${r.date}:market-drop:${r.userId}`
    const { error: logErr } = await supabase
      .from('notification_log').insert({ user_id: r.userId, type: 'market_drop', ref_key: refKey }).select().single()
    if (logErr) { skipped++; continue }  // ya enviado para ese día

    if (await sendMail(email, marketDropMail(SITE_URL, profile.display_name ?? '', r))) sent++
    else await supabase.from('notification_log').delete().eq('ref_key', refKey)
  }
  return json({ sent, skipped })
})

function json(o: unknown) {
  return new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } })
}
