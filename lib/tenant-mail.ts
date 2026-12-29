// ── Correos del arriendo: qué se envía y cómo se ve ─────────────────────────
// Puro. Plan: docs/PLAN_COMPROBANTES_ARRIENDO.md, sección 5. Textos según
// docs/mockups/flujo-arrendatario.html. Nunca llevan dirección, RUT, datos
// bancarios, multa ni archivos.

import { formatCLP } from './utils'
import { monthName, joinEs } from './property-estado'
import { isSent, type TenantItem } from './tenant-portal'

export interface MailContext {
  /** Nombre de pila de quien arrienda. */
  tenant: string
  /** Nombre de la dueña, como firma en la app. */
  owner:  string
  /** Etiqueta corta de la propiedad: "Depto 921". */
  place:  string
  /** Enlace privado, sin destino. */
  url:    string
}

export interface Mail { subject: string; html: string }

const esc = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const longDay = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')
const day = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
const of = (i: { label: string; month: string }) => `${i.label.toLowerCase()} de ${monthName(i.month)}`
/** "del arriendo", "de la luz", "del agua", "de gastos comunes". */
const ofThe = (kind: string, label: string) =>
  kind === 'rent' ? 'del arriendo' : kind === 'electricity' ? 'de la luz' : kind === 'water' ? 'del agua'
    : kind === 'gas' ? 'del gas' : `de ${label.toLowerCase()}`

const ARTICLE: Record<string, string> = {
  rent: 'el arriendo', electricity: 'la luz', water: 'el agua', gas: 'el gas', gastos_comunes: 'los gastos comunes',
}

interface Layout {
  place: string; title: string; hello: string
  /** Párrafos en HTML ya escapado. */
  body: string[]
  rows?: { label: string; value: string; strong?: boolean }[]
  after?: string[]
  button?: { text: string; url: string }
  footer: string
}

const P = 'margin:0 0 16px;font-size:15px;line-height:1.6;color:#4A5B75'

/** Mismo estilo que el correo de reajuste. Tablas y estilos en línea: lo que leen los clientes de correo. */
function layout(m: Layout): string {
  const rows = (m.rows ?? []).map(r => `<tr>
<td style="padding:10px 0;font-size:14px;color:${r.strong ? '#0E2A52;font-weight:700' : '#5B6B82'}">${esc(r.label)}</td>
<td style="padding:10px 0;text-align:right;color:${r.strong ? '#1B6DD4;font-size:20px;font-weight:800' : '#0E2A52;font-size:15px;font-weight:600'}">${esc(r.value)}</td></tr>`).join('')
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F4F7FB;padding:28px 12px"><tr><td align="center">
<table width="520" cellpadding="0" cellspacing="0" role="presentation" style="background:#ffffff;border-radius:20px;width:100%;max-width:520px">
<tr><td style="padding:32px 28px 8px">
<p style="margin:0 0 6px;font-size:13px;color:#5B6B82">Arriendo · ${esc(m.place)}</p>
<h1 style="margin:0 0 20px;font-size:23px;line-height:1.25;font-weight:700;color:#0E2A52">${esc(m.title)}</h1>
<p style="${P}">Hola, ${esc(m.hello)}.</p>
${m.body.map(b => `<p style="${P}">${b}</p>`).join('\n')}
${rows ? `<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:0 0 20px;background:#F4F7FB;border-radius:14px"><tr><td style="padding:6px 18px"><table width="100%" cellpadding="0" cellspacing="0" role="presentation">${rows}</table></td></tr></table>` : ''}
${(m.after ?? []).map(b => `<p style="${P};font-size:14px">${b}</p>`).join('\n')}
</td></tr>
${m.button ? `<tr><td style="padding:4px 28px 32px"><a href="${esc(m.button.url)}" style="display:block;background:#1B6DD4;color:#ffffff;text-decoration:none;text-align:center;font-size:16px;font-weight:700;padding:15px 24px;border-radius:14px">${esc(m.button.text)}</a></td></tr>` : '<tr><td style="padding:0 0 16px"></td></tr>'}
</table>
<p style="margin:18px 0 0;font-size:12px;line-height:1.6;color:#5B6B82">${m.footer}</p>
</td></tr></table></body></html>`
}

const reply = (c: MailContext) => `Si respondes este correo, le llega a ${esc(c.owner)}.`
const plainFooter = 'Bolsillo Mágico'
const reminderFooter = (c: MailContext) =>
  `Bolsillo Mágico · <a href="${esc(c.url)}~correos" style="color:#5B6B82">Dejar de recibir recordatorios</a>`

export function welcomeMail(c: MailContext, dueDay: number): Mail {
  return {
    subject: 'Comprobantes del arriendo: desde ahora, por aquí',
    html: layout({
      place: c.place, title: 'Tus comprobantes, en un solo lugar', hello: c.tenant,
      body: [
        `${esc(c.owner)} usa Bolsillo Mágico para llevar los pagos del arriendo. Desde ahora puedes enviar ahí tus comprobantes.`,
        'Pagas igual que siempre. Después abres tu página y adjuntas la foto, la captura o el PDF. No necesitas crear una cuenta.',
      ],
      rows: [
        { label: 'Arriendo', value: `hasta el día ${dueDay}` },
        { label: 'Luz, agua y gastos comunes', value: 'según cada cuenta' },
      ],
      after: [
        `Te escribiremos cuando se acerque el arriendo y si falta alguna cuenta. Tus comprobantes los ve solo ${esc(c.owner)}.`,
        `El enlace es personal: no lo reenvíes. ${reply(c)}`,
      ],
      button: { text: 'Ver mi página', url: c.url }, footer: plainFooter,
    }),
  }
}

export function rentMail(c: MailContext, rent: TenantItem, today: string): Mail {
  const last = rent.dueDate === today
  const month = monthName(rent.month)
  const amount = formatCLP(rent.amount ?? 0)
  return {
    subject: last ? `Hoy vence el arriendo de ${month}` : `Arriendo de ${month}: ${amount}`,
    html: layout({
      place: c.place, title: last ? `Hoy vence el arriendo de ${month}` : `Arriendo de ${month}`, hello: c.tenant,
      body: [last ? 'Todavía no vemos tu comprobante. Si ya pagaste, súbelo y listo.' : `Este es el detalle de ${month}. Cuando pagues, sube aquí el comprobante.`],
      rows: [
        { label: 'Plazo', value: last ? `hoy, ${day(rent.dueDate)}` : longDay(rent.dueDate) },
        { label: 'Arriendo', value: amount, strong: true },
      ],
      after: [reply(c)],
      button: { text: 'Subir comprobante', url: `${c.url}~rent` }, footer: reminderFooter(c),
    }),
  }
}

export function missingMail(c: MailContext, missing: TenantItem[], received: TenantItem[], today: string): Mail {
  const month = monthName(missing[0].month)
  const mixed = missing.some(i => i.month !== missing[0].month)
  const title = mixed ? `Faltan ${missing.length} comprobantes`
    : missing.length === 1
    ? `Falta el comprobante ${ofThe(missing[0].kind, missing[0].label)} de ${month}`
    : `Faltan ${missing.length} comprobantes de ${month}`
  const got = received.map(i => ARTICLE[i.kind] ?? i.label.toLowerCase())
  return {
    subject: title,
    html: layout({
      place: c.place, title, hello: c.tenant,
      body: [got.length && !mixed ? `Ya recibimos ${esc(joinEs(got))}. Nos falta esto:` : 'Nos falta esto:'],
      rows: missing.map(i => ({
        label: mixed ? capital(of(i)) : i.label, value: `${i.dueDate < today ? 'era para' : 'vence'} el ${day(i.dueDate)}`,
      })),
      after: ['¿Todavía no te llega alguna cuenta? Puedes avisarlo en la misma página.', reply(c)],
      button: { text: missing.length === 1 ? 'Subir comprobante' : 'Subir comprobantes', url: missing.length === 1 ? `${c.url}~${missing[0].kind}` : c.url },
      footer: reminderFooter(c),
    }),
  }
}

export interface ReceivedLine { kind: string; label: string; month: string; amount: number; paidOn: string }

export function receivedMail(c: MailContext, lines: ReceivedLine[]): Mail {
  const one = lines.length === 1 ? lines[0] : null
  return {
    subject: one ? `Recibimos tu comprobante ${ofThe(one.kind, one.label)} de ${monthName(one.month)}` : `Recibimos tus ${lines.length} comprobantes`,
    html: layout({
      place: c.place, title: one ? 'Recibimos tu comprobante' : `Recibimos tus ${lines.length} comprobantes`, hello: c.tenant,
      body: [`${one ? 'Quedó registrado' : 'Quedaron registrados'} y ${esc(c.owner)} ya puede ver${one ? 'lo' : 'los'}.`],
      rows: one
        ? [{ label: 'Cuenta', value: capital(of(one)) }, { label: 'Fecha del pago', value: day(one.paidOn) }, { label: 'Monto informado', value: formatCLP(one.amount), strong: true }]
        : lines.map(l => ({ label: `${capital(of(l))}, pagado el ${day(l.paidOn)}`, value: formatCLP(l.amount) })),
      after: ['¿No lo enviaste tú o hay un error? Responde este correo.'],
      footer: plainFooter,
    }),
  }
}

export function completeMail(c: MailContext, month: string, items: TenantItem[], amounts: Record<string, number>): Mail {
  const title = `${capital(monthName(month))} está completo`
  return {
    subject: title,
    html: layout({
      place: c.place, title, hello: c.tenant,
      body: [`Recibimos los ${items.length} comprobantes. No tienes que hacer nada más por ${monthName(month)}.`],
      rows: items.map(i => ({ label: i.label, value: formatCLP(amounts[i.id] ?? i.amount ?? 0) })),
      after: ['Gracias por enviarlos. ¿Hay un error? Responde este correo.'],
      footer: plainFooter,
    }),
  }
}

export function againMail(c: MailContext, item: { kind: string; label: string; month: string }, reason: string): Mail {
  const title = `Necesitamos de nuevo el comprobante ${ofThe(item.kind, item.label)}`
  return {
    subject: `${title} de ${monthName(item.month)}`,
    html: layout({
      place: c.place, title, hello: c.tenant,
      body: [`${esc(c.owner)} revisó el de ${esc(monthName(item.month))} y dejó este comentario:`, `<strong style="color:#0E2A52">«${esc(reason)}»</strong>`],
      after: [reply(c)],
      button: { text: 'Subir de nuevo', url: `${c.url}~${item.kind}` }, footer: plainFooter,
    }),
  }
}

/** Para la dueña: llegó el arriendo. El botón abre la app; el correo no confirma nada. */
export function ownerRentMail(c: MailContext, rent: TenantItem, informed: number, paidOn: string, siteUrl: string): Mail {
  const month = monthName(rent.month)
  const due = rent.amount ?? 0
  return {
    subject: informed < due ? `Llegó una parte del arriendo de ${month}` : `Llegó el comprobante del arriendo de ${month}`,
    html: layout({
      place: c.place, title: informed < due ? `Llegó una parte del arriendo de ${month}` : `Llegó el comprobante de ${month}`, hello: c.owner,
      body: [`${esc(c.tenant)} subió el comprobante del arriendo. Revisa que el abono esté en tu cuenta.`],
      rows: [
        { label: 'Fecha del pago', value: day(paidOn) },
        { label: `Renta de ${month}`, value: formatCLP(due) },
        { label: 'Monto informado', value: formatCLP(informed), strong: true },
        ...(informed < due ? [{ label: 'Falta', value: formatCLP(due - informed) }] : []),
      ],
      button: { text: 'Revisar y confirmar', url: `${siteUrl}/propiedad` }, footer: plainFooter,
    }),
  }
}

// ── Qué toca hoy ────────────────────────────────────────────────────────────

/** Día desde el que se recuerdan luz, agua y gastos comunes. */
export const BILLS_FROM_DAY = 16

export type Reminder =
  | { type: 'rent' | 'rent_due'; ref: string; rent: TenantItem }
  | { type: 'bills'; ref: string; missing: TenantItem[]; received: TenantItem[] }

const lacks = (i: TenantItem) => i.state === 'falta' || i.state === 'pedir_nuevo'

/**
 * Recordatorios de hoy: el arriendo desde el día 1 (una vez) y el último día del
 * plazo; las cuentas desde el 16 (una vez). `ref` evita repetir, así que si el
 * cron se salta un día el correo sale al siguiente. Después del plazo no insiste.
 */
export function remindersFor(all: TenantItem[], today: string): Reminder[] {
  const month = today.slice(0, 7)
  const now = all.filter(i => i.month === month)
  const out: Reminder[] = []
  const rent = now.find(i => i.kind === 'rent')
  if (rent && lacks(rent) && today <= rent.dueDate) {
    const type = today === rent.dueDate ? 'rent_due' as const : 'rent' as const
    out.push({ type, ref: `${type}:${month}`, rent })
  }
  const missing = now.filter(i => i.kind !== 'rent' && lacks(i))
  if (Number(today.slice(8, 10)) >= BILLS_FROM_DAY && missing.length) {
    out.push({ type: 'bills', ref: `bills:${month}`, missing, received: now.filter(i => isSent(i.state)) })
  }
  return out
}

/** Lo que falta ahora mismo, para el recordatorio que la dueña manda a mano. */
export function pendingNow(visible: TenantItem[], today: string): TenantItem[] {
  return visible.filter(i => lacks(i) && i.month <= today.slice(0, 7))
}

/** El mes quedó completo: arriendo y al menos una cuenta, todo enviado. */
export function monthComplete(all: TenantItem[], month: string): TenantItem[] | null {
  const items = all.filter(i => i.month === month)
  return items.length > 1 && items.some(i => i.kind === 'rent') && items.every(i => isSent(i.state)) ? items : null
}
