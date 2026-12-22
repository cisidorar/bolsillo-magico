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

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')!
const SITE_URL       = Deno.env.get('SITE_URL') ?? 'https://www.bolsillomagico.com'
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('DB_SERVICE_KEY')!

function todayCL(): string {
  const cl = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  return `${cl.getFullYear()}-${String(cl.getMonth() + 1).padStart(2, '0')}-${String(cl.getDate()).padStart(2, '0')}`
}

function fmtCLP(n: number): string {
  return '$' + n.toLocaleString('es-CL', { maximumFractionDigits: 0 })
}

// '28 jul' — para la fila "Plazo" (mismo formato corto que usa TermDepositManager en la app)
function fmtDateShort(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  const MONTH_SHORT = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86_400_000)
}

const FOLLOWUP_DAYS = 5

interface MaturedDeposit {
  id:            string
  user_id:       string
  bank:          string
  amount:        number
  interest_rate: number
  start_date:    string
  maturity_date: string
  renewable:     boolean | null
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

const interestOf = (d: MaturedDeposit) => Math.round(d.amount * (d.interest_rate / 100))

function daysAgo(today: string, n: number): string {
  const d = new Date(today + 'T12:00:00')
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function subjectFor(deps: MaturedDeposit[]): string {
  const gain = fmtCLP(deps.reduce((sum, d) => sum + interestOf(d), 0))
  return deps.length === 1
    ? `Ganaste ${gain} en tu depósito de ${deps[0].bank}: regístralo · Bolsillo Mágico`
    : `Ganaste ${gain} en ${deps.length} depósitos: regístralos · Bolsillo Mágico`
}

function sendEmail(to: string, subject: string, html: string): Promise<Response> {
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'Bolsillo Mágico <noreply@bolsillomagico.com>', to, subject, html }),
  })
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
    const sample: MaturedDeposit[] = [{
      id: 'test', user_id: 'test', bank: 'Banco de Chile', amount: 335_000, interest_rate: 0.34,
      start_date: daysAgo(today, FOLLOWUP_DAYS + 35), maturity_date: daysAgo(today, FOLLOWUP_DAYS), renewable: true,
    }]
    const res = await sendEmail(testEmail, subjectFor(sample), followupHtml('Cas', sample, SITE_URL))
    return json({ test: true, ok: res.ok })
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

    const res = await sendEmail(email, subjectFor(fresh), followupHtml(profile.display_name ?? 'Usuario', fresh, SITE_URL))
    if (res.ok) {
      sent++
    } else {
      console.error('Resend error:', await res.text())
      await supabase.from('notification_log').delete()
        .in('ref_key', fresh.map(d => `deposit-renewal-followup:${d.id}`))
    }
  }

  return json({ sent, skipped })
})

// ── Logo / Wordmark ──────────────────────────────────────────────────────────

function brandWordmark(siteUrl: string) {
  return `<table cellpadding="0" cellspacing="0" role="presentation" style="margin:0 auto">
    <tr>
      <td style="vertical-align:middle;padding-right:8px">
        <img src="${siteUrl}/bolsillo-magico-icono-invertido.png" width="32" height="32" alt="Bolsillo Mágico" style="width:32px;height:32px;border-radius:8px;display:block">
      </td>
      <td style="vertical-align:middle">
        <span style="font-family:Fredoka,system-ui,sans-serif;font-size:18px;font-weight:600;letter-spacing:0.3px;line-height:1">
          <span style="color:rgba(255,255,255,0.95)">Bolsillo </span><span style="color:#F8C945">Mágico</span>
        </span>
      </td>
    </tr>
  </table>`
}

// Bloque por depósito: resumen de plata + detalle
function depositBlock(d: MaturedDeposit, accent: string): string {
  const interest = interestOf(d)
  const total    = d.amount + interest
  const rate     = d.interest_rate.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const action   = d.renewable ? 'Registra la renovación con la nueva tasa' : 'Registra el retiro o el nuevo depósito'
  return `
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" class="bm-amount" bgcolor="${accent}"
          style="background:${accent};border-radius:20px;margin-bottom:12px">
          <tr><td style="padding:24px 28px">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
              <tr>
                <td style="text-align:left">
                  <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:rgba(255,255,255,0.75);text-transform:uppercase;letter-spacing:1.5px">Depositaste</p>
                  <p style="margin:0;font-size:24px;font-weight:800;color:#ffffff;font-variant-numeric:tabular-nums">${fmtCLP(d.amount)}</p>
                </td>
                <td style="text-align:right">
                  <p style="margin:0 0 4px;font-size:11px;font-weight:700;color:rgba(255,255,255,0.75);text-transform:uppercase;letter-spacing:1.5px">Ganaste</p>
                  <p style="margin:0;font-size:24px;font-weight:800;color:#7EEBC7;font-variant-numeric:tabular-nums">+${fmtCLP(interest)}</p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" class="bm-detail" bgcolor="#ffffff"
          style="background:#ffffff;border:1.5px solid #E4EAF3;border-radius:16px;margin-bottom:24px">
          <tr><td style="padding:6px 20px">
            <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
              <tr><td style="padding:12px 0;border-bottom:1px solid #EEF2F8">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
                  <td style="font-size:13px;font-weight:600;color:#5B6B82">Banco</td>
                  <td style="text-align:right;font-size:14px;font-weight:800;color:#0E2A52;font-variant-numeric:tabular-nums">${d.bank}</td>
                </tr></table>
              </td></tr>
              <tr><td style="padding:12px 0;border-bottom:1px solid #EEF2F8">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
                  <td style="font-size:13px;font-weight:600;color:#5B6B82">Total al vencer</td>
                  <td style="text-align:right;font-size:14px;font-weight:800;color:#0E2A52;font-variant-numeric:tabular-nums">${fmtCLP(total)}</td>
                </tr></table>
              </td></tr>
              <tr><td style="padding:12px 0;border-bottom:1px solid #EEF2F8">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
                  <td style="font-size:13px;font-weight:600;color:#5B6B82">Tasa del período</td>
                  <td style="text-align:right;font-size:14px;font-weight:800;color:#0E2A52;font-variant-numeric:tabular-nums">${rate}%</td>
                </tr></table>
              </td></tr>
              <tr><td style="padding:12px 0;border-bottom:1px solid #EEF2F8">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
                  <td style="font-size:13px;font-weight:600;color:#5B6B82">Plazo</td>
                  <td style="text-align:right;font-size:14px;font-weight:800;color:#0E2A52;font-variant-numeric:tabular-nums">${daysBetween(d.start_date, d.maturity_date)} días · ${fmtDateShort(d.start_date)} → ${fmtDateShort(d.maturity_date)}</td>
                </tr></table>
              </td></tr>
              <tr><td style="padding:12px 0">
                <table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr>
                  <td style="font-size:13px;font-weight:600;color:#5B6B82">Por hacer</td>
                  <td style="text-align:right;font-size:14px;font-weight:800;color:#0E2A52;font-variant-numeric:tabular-nums">${action}</td>
                </tr></table>
              </td></tr>
            </table>
          </td></tr>
        </table>`
}

// ── Email HTML ────────────────────────────────────────────────────────────────

function followupHtml(displayName: string, deposits: MaturedDeposit[], siteUrl: string) {
  const accent = '#2B7CF6'
  const one    = deposits.length === 1
  const title  = one ? 'Registra tu depósito vencido' : `Registra tus ${deposits.length} depósitos vencidos`

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · Bolsillo Mágico</title>
  <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@600&family=Plus+Jakarta+Sans:wght@500;700;800&display=swap" rel="stylesheet">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <style>
    :root { color-scheme: light; supported-color-schemes: light; }
    @media (prefers-color-scheme: dark) {
      .bm-page    { background:#E8EFF8 !important; }
      .bm-card    { background:#ffffff !important; }
      .bm-header  { background:${accent} !important; }
      .bm-amount  { background:${accent} !important; }
      .bm-detail  { background:#ffffff !important; border-color:#E4EAF3 !important; }
      .bm-cta     { background:#1B6DD4 !important; color:#ffffff !important; }
      .bm-footer  { background:#0E2A52 !important; }
      .bm-footer-link  { color:#9FB5D4 !important; }
      .bm-footer-muted, .bm-footer-muted a { color:#5E7396 !important; }
      .bm-footer-divider { border-color:rgba(255,255,255,0.08) !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#E8EFF8;font-family:'Plus Jakarta Sans','Helvetica Neue',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased">

<table width="100%" cellpadding="0" cellspacing="0" role="presentation" class="bm-page" bgcolor="#E8EFF8" style="background:#E8EFF8;padding:40px 16px">
  <tr><td align="center">

    <table width="600" cellpadding="0" cellspacing="0" role="presentation" class="bm-card" bgcolor="#ffffff"
      style="background:#ffffff;border-radius:24px;overflow:hidden;max-width:100%;box-shadow:0 8px 30px rgba(14,42,82,0.10)">

      <!-- ENCABEZADO azul -->
      <tr><td class="bm-header" bgcolor="${accent}" style="background:${accent};padding:36px 40px 32px;text-align:center">
        <div style="margin-bottom:24px">${brandWordmark(siteUrl)}</div>
        <table cellpadding="0" cellspacing="0" role="presentation" style="margin:0 auto 16px">
          <tr><td style="width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,0.2);text-align:center;vertical-align:middle;font-size:26px;line-height:52px">
            🏦
          </td></tr>
        </table>
        <p style="margin:0;font-family:Fredoka,system-ui,sans-serif;font-size:22px;font-weight:600;color:#ffffff;letter-spacing:0.2px">
          ${title}
        </p>
      </td></tr>

      <!-- CUERPO -->
      <tr><td style="padding:32px 40px 28px">

        <!-- Saludo -->
        <p style="margin:0 0 8px;font-size:20px;font-weight:700;color:#0E2A52">
          Hola, ${displayName}
        </p>
        <p style="margin:0 0 24px;font-size:14px;font-weight:500;color:#5B6B82;line-height:1.6">
          ${one ? 'Tu depósito a plazo venció' : 'Tus depósitos a plazo vencieron'} hace ${FOLLOWUP_DAYS} días. Regístralo en la app para que tus intereses queden bien calculados.
        </p>

        ${deposits.map(d => depositBlock(d, accent)).join('')}

        <!-- CTA -->
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="text-align:center">
            <a href="${siteUrl}/inversiones?view=ahorro#depositos" class="bm-cta"
              style="display:inline-block;background:#1B6DD4;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:14px 32px;border-radius:12px;letter-spacing:0.1px">
              Registrar ahora
            </a>
          </td></tr>
        </table>

      </td></tr>

      <!-- PIE navy -->
      <tr><td class="bm-footer" bgcolor="#0E2A52" style="background:#0E2A52;padding:28px 40px">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="text-align:center;padding-bottom:16px">
            ${brandWordmark(siteUrl)}
          </td></tr>
          <tr><td style="text-align:center;padding-bottom:16px">
            <a href="${siteUrl}" class="bm-footer-link" style="color:#9FB5D4;text-decoration:none;font-size:12px;font-weight:500;margin:0 10px">Abrir app</a>
            <span style="color:#3D5476;font-size:12px">·</span>
            <a href="${siteUrl}/ajustes" class="bm-footer-link" style="color:#9FB5D4;text-decoration:none;font-size:12px;font-weight:500;margin:0 10px">Preferencias</a>
          </td></tr>
          <tr><td class="bm-footer-divider" style="text-align:center;border-top:1px solid rgba(255,255,255,0.08);padding-top:16px">
            <p class="bm-footer-muted" style="margin:0;font-size:11px;font-weight:500;color:#5E7396;line-height:1.6">
              Recibes este correo porque tienes activos los avisos de depósitos a plazo.<br>
              <a href="${siteUrl}/ajustes" style="color:#5E7396;text-decoration:underline">Cancelar suscripción</a>
            </p>
          </td></tr>
        </table>
      </td></tr>

    </table>
  </td></tr>
</table>

</body>
</html>`
}
