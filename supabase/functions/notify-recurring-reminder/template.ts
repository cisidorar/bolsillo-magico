import { clp, dayMonth, hero, list, renderEmail, text, type Mail } from '../_shared/email.ts'

export interface ReminderItem {
  name: string; amount: number; domain?: string | null
  billing_day?: number
  category: { name: string } | null
}
export interface ReminderData { siteUrl: string; displayName: string; type: 'due' | 'overdue'; items: ReminderItem[]; today: string }

export function reminderMail(d: ReminderData): Mail {
  const due = d.type === 'due', n = d.items.length, one = n === 1
  const total = d.items.reduce((s, i) => s + i.amount, 0)
  const name = d.items[0].name
  const title = due
    ? (one ? `${name} se cobra hoy` : `Hoy se cobran ${n} pagos`)
    : (one ? `Falta registrar ${name}` : `Faltan ${n} pagos por registrar`)
  return {
    subject: due ? `${title}: ${clp(total)}` : `${title} (${clp(total)})`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Pagos recurrentes', title, hello: d.displayName,
      chip: due ? { text: 'Hoy', tone: 'soon' } : { text: 'Atrasado', tone: 'urgent' },
      preheader: due ? `${dayMonth(d.today)}. Ten el saldo listo.` : 'Si ya pagaste, regístralo para tener tus cuentas al día.',
      blocks: [
        text(due ? 'Ten el saldo listo y, cuando se cobre, regístralo en la app.'
          : `${one ? 'Ya pasó su día de cobro y no aparece' : 'Ya pasó su día de cobro y no aparecen'} en tu historial. Si ya pagaste, solo falta registrarlo.`),
        // Con un solo pago la lista repetiría la cifra: el monto va solo en el bloque azul.
        hero({ label: due ? 'Se cobra hoy' : 'Por registrar', value: clp(total), note: one && !due && d.items[0].billing_day ? `Se cobra el día ${d.items[0].billing_day} del mes.` : undefined }),
        one ? '' : list(d.items.map(i => ({
          title: i.name, domain: i.domain, badge: i.name.charAt(0).toUpperCase(), value: clp(i.amount),
          sub: [i.category?.name ?? 'Sin categoría', !due && i.billing_day ? `día ${i.billing_day}` : ''].filter(Boolean).join(', '),
        }))),
      ],
      cta: { text: due ? 'Ver mis recurrentes' : one ? 'Registrar el pago' : 'Registrar los pagos', url: `${d.siteUrl}/recurrentes` },
      reason: 'Recibes este correo porque tienes activos los avisos de pagos recurrentes.',
    }),
  }
}

export const sample = (siteUrl: string, type: 'due' | 'overdue'): ReminderData => ({
  siteUrl, displayName: 'Cas', type, today: '2026-12-29',
  items: [
    { name: 'Netflix', amount: 9_490, domain: 'netflix.com', billing_day: 12, category: { name: 'Entretenimiento' } },
    { name: 'Spotify', amount: 5_990, domain: 'spotify.com', billing_day: 15, category: { name: 'Entretenimiento' } },
    { name: 'Gimnasio', amount: 32_000, domain: null, billing_day: 20, category: null },
  ],
})
