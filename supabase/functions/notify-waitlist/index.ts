/**
 * notify-waitlist — Edge Function
 *
 * Avisa por correo a los admins (profiles.is_admin) cuando hay solicitudes nuevas en
 * la lista de espera (waitlist.notified_at null). La dispara el formulario de la landing
 * justo después de guardar la solicitud. No recibe datos: solo mira la tabla, manda un
 * correo con las pendientes sin avisar y las marca. Llamarla de más no repite correos.
 *
 * Requiere: RESEND_API_KEY, SITE_URL, DB_SERVICE_KEY
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { sendMail } from '../_shared/send.ts'
import { waitlistMail } from './template.ts'

const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

Deno.serve(async () => {
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

  const { data: rows, error } = await supabase
    .from('waitlist')
    .select('id, email, source, created_at')
    .is('notified_at', null)
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(20)
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })
  if (!rows || rows.length === 0) return new Response(JSON.stringify({ sent: 0 }))

  const { data: admins } = await supabase.from('profiles').select('id').eq('is_admin', true)
  const emails: string[] = []
  for (const a of admins ?? []) {
    const { data } = await supabase.auth.admin.getUserById(a.id as string)
    if (data?.user?.email) emails.push(data.user.email)
  }
  if (emails.length === 0) return new Response(JSON.stringify({ sent: 0, reason: 'sin admins' }))

  const { count: pendingTotal } = await supabase.from('waitlist').select('id', { count: 'exact', head: true }).eq('status', 'pending')

  const n = rows.length
  const when = (iso: string) => new Date(iso).toLocaleString('es-CL', {
    timeZone: 'America/Santiago', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).replace('.', '')
  const sourceLabel = (s: string | null) => (!s || s === 'landing') ? 'Desde la landing' : `Desde ${s}`

  const ok = await sendMail(emails, waitlistMail({
    siteUrl: SITE_URL, pendingTotal: pendingTotal ?? n,
    people: rows.map(r => ({ email: r.email as string, detail: `${sourceLabel(r.source as string | null)}, ${when(r.created_at as string)}` })),
  }))
  if (!ok) {
    return new Response(JSON.stringify({ sent: 0, error: 'resend' }), { status: 502 })
  }
  await supabase.from('waitlist').update({ notified_at: new Date().toISOString() }).in('id', rows.map(r => r.id as string))
  return new Response(JSON.stringify({ sent: n }), { headers: { 'Content-Type': 'application/json' } })
})
