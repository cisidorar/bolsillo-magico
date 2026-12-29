import { NextResponse } from 'next/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { generateLeaseChargesCore, generateUtilityRemindersCore } from '@/lib/property-generate'
import { mailReady, sendDaily } from '@/lib/tenant-mail-server'
import { getNowChile } from '@/lib/utils'

// ── Cron diario: crea los cobros del mes de cada propiedad ──────────────────
// Antes solo se creaban al abrir /propiedad, así que los avisos no tenían sobre
// qué trabajar. Corre después del cron de reajuste (vercel.json) para que el
// arriendo nazca con la renta vigente. Idempotente.
// Siempre con Authorization: Bearer CRON_SECRET.

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Supabase env faltante' }, { status: 503 })
  const supabase = createAdminClient(url, key)
  const { dateStr: today } = getNowChile()

  const { data: leases, error } = await supabase
    .from('lease_contracts').select('user_id, property_id').eq('is_active', true)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  let created = 0
  const errors: string[] = []
  for (const { user_id, property_id } of leases ?? []) {
    for (const generate of [generateLeaseChargesCore, generateUtilityRemindersCore]) {
      const res = await generate(supabase, user_id, property_id, today)
      if (res.ok) created += res.created.length
      else errors.push(`${property_id}: ${res.error}`)
    }
  }

  // Con los cobros ya creados, los correos del día (solo enlaces que los activaron).
  const mail = mailReady() ? await sendDaily(supabase) : null
  if (mail) errors.push(...mail.errors)

  return NextResponse.json({ today, leases: leases?.length ?? 0, created, mailed: mail?.sent ?? null, errors }, { status: errors.length ? 500 : 200 })
}
