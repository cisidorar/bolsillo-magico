// Vigila que todos los correos sigan docs/EMAIL_SYSTEM.md, con los datos de muestra de cada plantilla.
import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync } from 'fs'
import { clp, clpSigned, hero, pct, pctSigned, usd, usdSigned, type Mail } from '../supabase/functions/_shared/email'
import * as billing from '../supabase/functions/notify-billing/template'
import * as budget from '../supabase/functions/notify-budget/template'
import * as deposit from '../supabase/functions/notify-deposit-maturity/template'
import * as fomc from '../supabase/functions/notify-fomc-reminder/template'
import * as drop from '../supabase/functions/notify-market-drop/template'
import * as monthly from '../supabase/functions/notify-monthly-summary/template'
import * as recurring from '../supabase/functions/notify-recurring-reminder/template'
import * as rent from '../supabase/functions/notify-rent-adjustment/template'
import * as waitlist from '../supabase/functions/notify-waitlist/template'
import * as digest from '../supabase/functions/notify-watchlist-digest/template'
import * as weekly from '../supabase/functions/notify-weekly-report/template'
import { AUTH_EMAILS } from '../supabase/email-templates/build'
import { againMail, completeMail, missingMail, ownerRentMail, receivedMail, rentMail, welcomeMail } from './tenant-mail'
import { allTenantItems } from './tenant-portal'

const S = 'https://www.bolsillomagico.com'
const ctx = { tenant: 'Ana', owner: 'Cas', place: 'Depto 1', url: `${S}/depto#clave` }
const items = allTenantItems([
  { id: 'r', kind: 'rent', direction: 'in', responsible: 'tenant', due_date: '2027-01-05', amount: 400000 },
  { id: 'l', kind: 'electricity', direction: 'out', responsible: 'tenant', due_date: '2027-01-20', amount: 21000 },
  { id: 'a', kind: 'water', direction: 'out', responsible: 'tenant', due_date: '2027-01-21', amount: 14500 },
], [], '2027-01-16', '2026-12-20')

const one = recurring.sample(S, 'due')
const MAILS: Record<string, Mail> = {
  'Cierre de tarjeta': billing.billingMail(billing.sample(S)),
  'Presupuesto cerca del límite': budget.budgetMail(budget.sample(S)),
  'Presupuesto superado': budget.budgetMail(budget.sample(S, true)),
  'Pagos que se cobran hoy': recurring.reminderMail(one),
  'Un solo pago hoy': recurring.reminderMail({ ...one, items: one.items.slice(0, 1) }),
  'Pagos atrasados': recurring.reminderMail(recurring.sample(S, 'overdue')),
  'Resumen del mes': monthly.monthlyMail(monthly.sample(S)),
  'Depósito vencido': deposit.depositMail(deposit.sample(S)),
  'Varios depósitos': deposit.depositMail(deposit.sample(S, true)),
  'Acciones, con señales': digest.digestMail(digest.sample(S)),
  'Acciones, día tranquilo': digest.digestMail(digest.sample(S, true)),
  'Informe semanal': weekly.weeklyMail(weekly.sample(S)),
  'Informe semanal tranquilo': weekly.weeklyMail(weekly.sample(S, true)),
  'Caída fuerte': drop.marketDropMail(S, 'Cas', drop.sample(S)),
  'Decisión de la Fed': fomc.fomcMail(fomc.sample(S)),
  'Reajuste del arriendo': rent.rentAdjustmentMail(rent.sample(S)),
  'Solicitudes de acceso': waitlist.waitlistMail(waitlist.sample(S)),
  'Arrendatario: bienvenida': welcomeMail(ctx, 5),
  'Arrendatario: arriendo del mes': rentMail(ctx, items[0], '2027-01-02'),
  'Arrendatario: vence hoy': rentMail(ctx, items[0], '2027-01-05'),
  'Arrendatario: faltan cuentas': missingMail(ctx, items.slice(1), [items[0]], '2027-01-16'),
  'Arrendatario: recibido': receivedMail(ctx, [{ ...items[0], amount: 400000, paidOn: '2027-01-04' }]),
  'Arrendatario: mes completo': completeMail(ctx, '2027-01', items, {}),
  'Arrendatario: enviar de nuevo': againMail(ctx, items[2], 'No se alcanza a leer el monto'),
  'Dueña: llegó el arriendo': ownerRentMail(ctx, items[0], 300000, '2027-01-04', S),
  'Cuenta: invitación': { subject: 'Te invitaron a Bolsillo Mágico', html: AUTH_EMAILS['invite.html'] },
  'Cuenta: cambiar clave': { subject: 'Cambia tu clave de Bolsillo Mágico', html: AUTH_EMAILS['recovery.html'] },
}

// EMAIL_PREVIEW=/ruta/archivo.html npx vitest run lib/emails.test.ts → vista previa de todos.
if (process.env.EMAIL_PREVIEW) {
  const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
  writeFileSync(process.env.EMAIL_PREVIEW, `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Correos de Bolsillo Mágico</title>
<style>body{margin:0;padding:32px;background:#dfe7f2;font-family:system-ui;color:#0E2A52}main{display:flex;flex-wrap:wrap;gap:36px;align-items:flex-start}h2{font-size:17px;margin:0 0 4px}p{margin:0 0 12px;font-size:14px;color:#4A5B75}section{width:min(var(--w,600px),100%)}iframe{width:100%;border:0;border-radius:16px;background:#fff;display:block}button{font:inherit;padding:10px 16px;margin:0 8px 24px 0;border:0;border-radius:10px;background:#1B6DD4;color:#fff}</style>
<h1>Correos de Bolsillo Mágico</h1><p>Datos inventados. Bajo cada nombre va el asunto.</p><button onclick="w('600px')">Computador</button><button onclick="w('375px')">Teléfono</button><main>
${Object.entries(MAILS).map(([k, m]) => `<section><h2>${k}</h2><p>${m.subject}</p><iframe title="${k}" srcdoc="${attr(m.html)}" onload="fit(this)"></iframe></section>`).join('\n')}</main>
<script>function fit(f){f.style.height='0';f.style.height=f.contentDocument.documentElement.scrollHeight+'px'}function w(x){document.body.style.setProperty('--w',x);setTimeout(()=>document.querySelectorAll('iframe').forEach(fit),50)}</script></html>`)
}

describe.each(Object.entries(MAILS))('%s', (_, m) => {
  const body = m.html.slice(m.html.indexOf('<body'))
  it('sigue la guía', () => {
    expect(m.subject.length).toBeLessThanOrEqual(75)
    expect(m.subject).not.toContain('· Bolsillo Mágico')
    expect(body.match(/<h1/g)).toHaveLength(1)
    expect((body.match(/class="bm-hero"/g) ?? []).length).toBeLessThanOrEqual(1)
    expect((body.match(/class="bm-cta"/g) ?? []).length).toBeLessThanOrEqual(1)
    expect(body).not.toMatch(/<svg|text-transform:uppercase|clearbit|border-(top|bottom|left):/)
    expect(m.subject + body).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(body.replace(/&#847;/g, '')).not.toMatch(/undefined|NaN|\[object/)
    for (const [, size] of body.matchAll(/font-size:(\d+)px/g)) if (size !== '0') expect(Number(size)).toBeGreaterThanOrEqual(11)
  })
})

describe('plantilla', () => {
  it('formatos de montos', () => {
    expect([clp(1840000), clp(-560500), clpSigned(1139), clp(-0.2)]).toEqual(['$1.840.000', '−$560.500', '+$1.139', '$0'])
    expect([usd(1852.22), usd(-590, 0), usdSigned(16, 0), usdSigned(0)]).toEqual(['US$1.852,22', '−US$590', '+US$16', 'US$0,00'])
    expect([pct(0.34, 2), pctSigned(-8.4), pctSigned(2.1)]).toEqual(['0,34%', '−8,4%', '+2,1%'])
  })
  it('la barra muestra el exceso en vez de cortarse en 100%', () => {
    const over = hero({ label: 'x', value: 'y', bar: { value: 150, limit: 100, caption: '' } })
    expect(over).toContain('width="67%"')
    expect(over).toContain('width="33%"')
  })
  it('escapa lo que escriben las personas', () => {
    const evil = '<img src=x onerror=alert(1)>'
    expect(billing.billingMail({ ...billing.sample(S), cardName: evil, displayName: evil }).html).not.toContain(evil)
    expect(recurring.reminderMail({ ...one, items: one.items.map(i => ({ ...i, name: evil, domain: '"><script>' })) }).html).not.toMatch(/<img src=x|<script/)
  })
  it('presupuesto: 99,6% no dice que se pasó', () => {
    expect(budget.budgetMail({ ...budget.sample(S, true), total: 996_000, pct: 100 }).subject).toBe('Llegaste al límite de diciembre')
  })
  it('invite.html y recovery.html están generados con la plantilla actual', () => {
    for (const [f, html] of Object.entries(AUTH_EMAILS)) expect(readFileSync(`supabase/email-templates/${f}`, 'utf8').trim()).toBe(html.trim())
  })
})
