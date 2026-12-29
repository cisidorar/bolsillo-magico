/**
 * notify-deposit-maturity — Edge Function
 *
 * Corre diariamente (pg_cron). Manda UN solo correo por usuario, FOLLOWUP_DAYS
 * días después del vencimiento (el banco ya muestra la nueva tasa), pidiendo
 * registrar en la app la renovación o el retiro, con capital, interés ganado y
 * total. No hay avisos previos (Cas, dic 2026: llegaban demasiados correos).
 * Si vencieron varios el mismo día van juntos. Idempotente por depósito vía
 * notification_log.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { depositMail, sample, type DepositLine } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

function todayCL(): string {
  const cl = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  return `${cl.getFullYear()}-${String(cl.getMonth() + 1).padStart(2, '0')}-${String(cl.getDate()).padStart(2, '0')}`
}

const FOLLOWUP_DAYS = 5

interface MaturedDeposit extends DepositLine { id: string; user_id: string }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

function daysAgo(today: string, n: number): string {
  const d = new Date(today + 'T12:00:00')
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

Deno.serve(async (req: Request) => {
  const url  = new URL(req.url)
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* no body */ }
  const force = url.searchParams.get('force') === 'true' || body?.force === true
  const today = todayCL()

  // MODO TEST: enviar correo de muestra sin DB.
  if (force) {
    const testEmail = (body?.email as string) ?? null
    if (!testEmail) return new Response('Pasa tu email: {"force":true,"email":"tu@email.com"}', { status: 400 })
    const ok = await sendMail(testEmail, depositMail(sample(SITE_URL)))
    return json({ test: true, ok })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  const { data: matured, error: dErr } = await supabase
    .from('term_deposits')
    .select('id, user_id, bank, amount, interest_rate, start_date, maturity_date, renewable')
    .eq('maturity_date', daysAgo(today, FOLLOWUP_DAYS))
    .is('withdrawn_at', null)
  if (dErr) return json({ error: dErr.message }, 500)
  if (!matured || matured.length === 0) return json({ sent: 0, skipped: 0 })

  // Los que ya tienen la renovación registrada no necesitan aviso
  const { data: children } = await supabase
    .from('term_deposits')
    .select('renewed_from_id')
    .in('renewed_from_id', matured.map((m: MaturedDeposit) => m.id))
  const renewed = new Set((children ?? []).map((c: { renewed_from_id: string }) => c.renewed_from_id))
  const pending = (matured as MaturedDeposit[]).filter(m => !renewed.has(m.id))
  if (pending.length === 0) return json({ sent: 0, skipped: 0 })

  const userIds = [...new Set(pending.map(p => p.user_id))]
  const { data: profiles } = await supabase
    .from('profiles').select('id, display_name, notify_deposit_maturity')
    .in('id', userIds).eq('notify_deposit_maturity', true)
  const { data: authUsers } = await supabase.auth.admin.listUsers()
  const emailMap = new Map((authUsers?.users ?? []).map((u: { id: string; email?: string }) => [u.id, u.email]))
  const profileMap = new Map((profiles ?? []).map((p: { id: string; display_name: string | null }) => [p.id, p]))

  let sent = 0; let skipped = 0
  for (const userId of userIds) {
    const profile = profileMap.get(userId)
    const email = emailMap.get(userId)
    if (!profile || !email) { skipped++; continue }

    // Reservar en el log antes de enviar: lo ya avisado no se repite
    const fresh: MaturedDeposit[] = []
    for (const dep of pending.filter(p => p.user_id === userId)) {
      const { error: logErr } = await supabase
        .from('notification_log')
        .insert({ user_id: userId, type: 'deposit_renewal_followup', ref_key: `deposit-renewal-followup:${dep.id}` })
        .select().single()
      if (!logErr) fresh.push(dep)
    }
    if (fresh.length === 0) { skipped++; continue }

    const ok = await sendMail(email, depositMail({ siteUrl: SITE_URL, displayName: profile.display_name ?? '', deposits: fresh, daysAgo: FOLLOWUP_DAYS }))
    if (ok) {
      sent++
    } else {
      await supabase.from('notification_log').delete()
        .in('ref_key', fresh.map(d => `deposit-renewal-followup:${d.id}`))
    }
  }

  return json({ sent, skipped })
})
