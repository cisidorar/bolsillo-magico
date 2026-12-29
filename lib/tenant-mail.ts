// ── Correos del arriendo: qué se envía y cómo se ve ─────────────────────────
// Puro. Plan: docs/PLAN_COMPROBANTES_ARRIENDO.md, sección 5. Textos según
// docs/mockups/flujo-arrendatario.html. Nunca llevan dirección, RUT, datos
// bancarios, multa ni archivos.

import { formatCLP } from './utils'
import { b, esc, hero, renderEmail, rows, text, type Mail, type Row, type Tone } from '../supabase/functions/_shared/email'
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

export type { Mail }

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
  ctx: MailContext; title: string; hello: string; preheader: string
  chip?: { text: string; tone: Tone }
  /** Párrafos en HTML ya escapado. */
  body: string[]
  hero?: { label: string; value: string; note?: string }
  rows?: Row[]
  after?: string[]
  button?: { text: string; url: string }
  /** Los recordatorios llevan el enlace para apagarlos. */
  reminder?: boolean
}

/** Misma plantilla que el resto de los correos: docs/EMAIL_SYSTEM.md. */
const layout = (m: Layout): string => renderEmail({
  siteUrl: new URL(m.ctx.url).origin, context: `Arriendo · ${m.ctx.place}`, chip: m.chip,
  title: m.title, hello: m.hello, preheader: m.preheader,
  blocks: [...m.body.map(text), m.hero ? hero(m.hero) : '', rows(m.rows ?? []), ...(m.after ?? []).map(text)],
  cta: m.button, reason: 'Correo enviado con Bolsillo Mágico.',
  footerLink: m.reminder ? { text: 'Dejar de recibir recordatorios', url: `${m.ctx.url}~correos` } : null,
})

const reply = (c: MailContext) => `Si respondes este correo, le llega a ${esc(c.owner)}.`

export function welcomeMail(c: MailContext, dueDay: number): Mail {
  return {
    subject: 'Comprobantes del arriendo: desde ahora, por aquí',
    html: layout({
      ctx: c, title: 'Tus comprobantes, en un solo lugar', hello: c.tenant,
      preheader: 'Pagas igual que siempre y subes la foto. No necesitas crear una cuenta.',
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
      button: { text: 'Ver mi página', url: c.url },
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
      ctx: c, title: last ? `Hoy vence el arriendo de ${month}` : `Arriendo de ${month}`, hello: c.tenant,
      chip: last ? { text: 'Vence hoy', tone: 'soon' } : undefined,
      preheader: last ? 'Todavía no vemos tu comprobante.' : `El plazo es el ${longDay(rent.dueDate)}.`,
      body: [last ? 'Todavía no vemos tu comprobante. Si ya pagaste, súbelo y listo.' : `Este es el detalle de ${month}. Cuando pagues, sube aquí el comprobante.`],
      hero: { label: 'Arriendo', value: amount, note: last ? `Plazo: hoy, ${day(rent.dueDate)}` : `Plazo: ${longDay(rent.dueDate)}` },
      after: [reply(c)],
      button: { text: 'Subir comprobante', url: `${c.url}~rent` }, reminder: true,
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
      ctx: c, title, hello: c.tenant, chip: { text: 'Pendiente', tone: 'soon' },
      preheader: `Nos falta: ${joinEs(missing.map(i => ARTICLE[i.kind] ?? i.label.toLowerCase()))}.`,
      body: [got.length && !mixed ? `Ya recibimos ${esc(joinEs(got))}. Nos falta esto:` : 'Nos falta esto:'],
      rows: missing.map(i => ({
        label: mixed ? capital(of(i)) : i.label, value: `${i.dueDate < today ? 'era para' : 'vence'} el ${day(i.dueDate)}`,
      })),
      after: ['¿Todavía no te llega alguna cuenta? Puedes avisarlo en la misma página.', reply(c)],
      button: { text: missing.length === 1 ? 'Subir comprobante' : 'Subir comprobantes', url: missing.length === 1 ? `${c.url}~${missing[0].kind}` : c.url },
      reminder: true,
    }),
  }
}

export interface ReceivedLine { kind: string; label: string; month: string; amount: number; paidOn: string }

export function receivedMail(c: MailContext, lines: ReceivedLine[]): Mail {
  const one = lines.length === 1 ? lines[0] : null
  return {
    subject: one ? `Recibimos tu comprobante ${ofThe(one.kind, one.label)} de ${monthName(one.month)}` : `Recibimos tus ${lines.length} comprobantes`,
    html: layout({
      ctx: c, title: one ? 'Recibimos tu comprobante' : `Recibimos tus ${lines.length} comprobantes`, hello: c.tenant,
      chip: { text: 'Recibido', tone: 'good' }, preheader: `${c.owner} ya puede ${one ? 'verlo' : 'verlos'}.`,
      body: [`${one ? 'Quedó registrado' : 'Quedaron registrados'} y ${esc(c.owner)} ya puede ver${one ? 'lo' : 'los'}.`],
      hero: one ? { label: capital(of(one)), value: formatCLP(one.amount), note: `Pagado el ${day(one.paidOn)}` } : undefined,
      rows: one ? [] : lines.map(l => ({ label: `${capital(of(l))}, pagado el ${day(l.paidOn)}`, value: formatCLP(l.amount) })),
      after: ['¿No lo enviaste tú o hay un error? Responde este correo.'],
    }),
  }
}

export function completeMail(c: MailContext, month: string, items: TenantItem[], amounts: Record<string, number>): Mail {
  const title = `${capital(monthName(month))} está completo`
  return {
    subject: title,
    html: layout({
      ctx: c, title, hello: c.tenant, chip: { text: 'Completo', tone: 'good' },
      preheader: 'No tienes que hacer nada más.',
      body: [`Recibimos los ${items.length} comprobantes. No tienes que hacer nada más por ${monthName(month)}.`],
      rows: items.map(i => ({ label: i.label, value: formatCLP(amounts[i.id] ?? i.amount ?? 0) })),
      after: ['Gracias por enviarlos. ¿Hay un error? Responde este correo.'],
    }),
  }
}

export function againMail(c: MailContext, item: { kind: string; label: string; month: string }, reason: string): Mail {
  const title = `Necesitamos de nuevo el comprobante ${ofThe(item.kind, item.label)}`
  return {
    subject: `${title} de ${monthName(item.month)}`,
    html: layout({
      ctx: c, title, hello: c.tenant, chip: { text: 'Por reenviar', tone: 'soon' },
      preheader: `${c.owner} dejó un comentario.`,
      body: [`${esc(c.owner)} revisó el de ${esc(monthName(item.month))} y dejó este comentario:`, b(`«${reason}»`)],
      after: [reply(c)],
      button: { text: 'Subir de nuevo', url: `${c.url}~${item.kind}` },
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
      ctx: c, title: informed < due ? `Llegó una parte del arriendo de ${month}` : `Llegó el comprobante de ${month}`, hello: c.owner,
      chip: { text: 'Por confirmar', tone: 'soon' }, preheader: 'Revisa que el abono esté en tu cuenta.',
      body: [`${esc(c.tenant)} subió el comprobante del arriendo. Revisa que el abono esté en tu cuenta.`],
      hero: { label: 'Monto informado', value: formatCLP(informed), note: `Pagado el ${day(paidOn)}` },
      rows: [
        { label: `Renta de ${month}`, value: formatCLP(due) },
        ...(informed < due ? [{ label: 'Falta', value: formatCLP(due - informed), strong: true }] : []),
      ],
      button: { text: 'Revisar y confirmar', url: `${siteUrl}/propiedad` },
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
