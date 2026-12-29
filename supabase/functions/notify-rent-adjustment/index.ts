/**
 * notify-rent-adjustment — Edge Function
 *
 * La dispara el cron de Next /api/cron/rent-adjustment cuando ya calculó un
 * reajuste del arriendo (tabla rent_adjustments, con el PDF del aviso en
 * Storage). Acá solo se manda el correo a la arrendadora (Cas) con el detalle
 * y el PDF adjunto para que lo revise y lo reenvíe al arrendatario.
 * Idempotente: marca notified_at y solo toma filas con notified_at null.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { rentAdjustmentMail } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

const monthLong  = (d: string) => { const [y, m] = d.split('-').map(Number); return `${MESES[m - 1]} de ${y}` }

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(bin)
}

interface WindowMonth { date: string; pct: number | null }

Deno.serve(async () => {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  const { data: rows, error } = await supabase
    .from('rent_adjustments')
    .select('id, user_id, lease_id, adjustment_month, previous_rent, new_rent, cumulative_pct, floored, window_months, pdf_path')
    .is('notified_at', null)
    .not('pdf_path', 'is', null)
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  if (!rows || rows.length === 0) return new Response(JSON.stringify({ sent: 0 }))

  let sent = 0
  for (const r of rows) {
    const [{ data: lease }, { data: userRes }, { data: profile }] = await Promise.all([
      supabase.from('lease_contracts').select('tenant_name, tenant_email, property_id').eq('id', r.lease_id).single(),
      supabase.auth.admin.getUserById(r.user_id),
      supabase.from('profiles').select('display_name').eq('id', r.user_id).maybeSingle(),
    ])
    const email = userRes?.user?.email
    if (!lease || !email) continue

    const { data: prop } = await supabase.from('properties').select('alias, address').eq('id', lease.property_id).single()
    const { data: file, error: dlErr } = await supabase.storage.from('property-docs').download(r.pdf_path)
    if (dlErr || !file) { console.error('PDF no disponible', r.pdf_path, dlErr?.message); continue }
    const pdfB64 = toBase64(new Uint8Array(await file.arrayBuffer()))

    const months = (r.window_months as WindowMonth[])
    const when = monthLong(r.adjustment_month)
    const ok = await sendMail(email, rentAdjustmentMail({
      siteUrl: SITE_URL, displayName: profile?.display_name ?? '', place: prop?.alias ?? prop?.address ?? 'tu propiedad', tenant: lease.tenant_name,
      when, previousRent: r.previous_rent, newRent: r.new_rent, ipcPct: Number(r.cumulative_pct), months: months.length, floored: r.floored,
    }), [{ filename: `aviso-reajuste-${r.adjustment_month.slice(0, 7)}.pdf`, content: pdfB64 }])
    if (ok) {
      await supabase.from('rent_adjustments').update({ notified_at: new Date().toISOString() }).eq('id', r.id)
      sent++
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } })
})
