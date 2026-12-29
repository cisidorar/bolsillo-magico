import { clp, hero, inDays, renderEmail, text, b, type Mail } from '../_shared/email.ts'

export interface BillingData {
  siteUrl: string; displayName: string; cardName: string
  daysUntil: number; closeDateLabel: string; total: number
}

export function billingMail(d: BillingData): Mail {
  const title = `Tu tarjeta ${d.cardName} cierra ${inDays(d.daysUntil)}`
  return {
    subject: `${title}: llevas ${clp(d.total)}`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Tarjeta de crédito', title, hello: d.displayName,
      chip: d.daysUntil <= 3 ? { text: 'Cierra pronto', tone: 'soon' } : undefined,
      preheader: `El período cierra el ${d.closeDateLabel}. Revisa que no falte nada.`,
      blocks: [
        text(`El período cierra el ${b(d.closeDateLabel)}. Lo que compres después entra en el estado de cuenta siguiente.`),
        hero({ label: 'Gastado en este período', value: clp(d.total) }),
      ],
      cta: { text: 'Revisar mis compras', url: `${d.siteUrl}/historial?view=billing` },
      reason: 'Recibes este correo porque tienes activo el aviso de cierre de tarjeta.',
    }),
  }
}

export const sample = (siteUrl: string): BillingData =>
  ({ siteUrl, displayName: 'Cas', cardName: 'Visa BCI', daysUntil: 1, closeDateLabel: '5 de enero', total: 842_500 })
