import { clp, hero, renderEmail, text, b, type Mail } from '../_shared/email.ts'

export interface BudgetData {
  siteUrl: string; displayName: string; over: boolean
  total: number; budget: number; pct: number
  /** "Diciembre 2026" */
  monthLabel: string
  daysLeft: number
}

export function budgetMail(d: BudgetData): Mail {
  const month = d.monthLabel.split(' ')[0].toLowerCase()
  const diff  = Math.abs(d.budget - d.total)
  const left  = d.daysLeft <= 0 ? 'El mes cierra hoy' : d.daysLeft === 1 ? 'Queda 1 día del mes' : `Quedan ${d.daysLeft} días del mes`
  // El aviso sale desde 99,5% (redondeo): ahí todavía no se pasó.
  const exact = d.over && d.total <= d.budget
  const title = exact ? `Llegaste al límite de ${month}` : d.over ? `Superaste tu presupuesto de ${month}` : `Llevas el ${d.pct}% de tu presupuesto de ${month}`
  return {
    subject: exact ? title : d.over ? `${title} por ${clp(diff)}` : `Te quedan ${clp(diff)} de tu presupuesto de ${month}`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Presupuesto', title, hello: d.displayName,
      chip: d.over ? { text: exact ? 'En el límite' : 'Sobre el límite', tone: 'urgent' } : { text: 'Cerca del límite', tone: 'soon' },
      preheader: `Gastaste ${clp(d.total)} de ${clp(d.budget)}. ${left}.`,
      blocks: [
        text(exact ? `Usaste casi todo o todo lo que planeabas gastar. ${left}.`
          : d.over ? `Gastaste ${b(clp(diff))} más de lo que planeabas. ${left}.`
          : `Te quedan ${b(clp(diff))} para gastar. ${left}.`),
        hero({
          label: `Gastado en ${month}`, value: clp(d.total),
          bar: { value: d.total, limit: d.budget, caption: `${d.pct}% de ${clp(d.budget)}` },
        }),
        text(d.over ? 'En el análisis puedes ver qué categorías se pasaron.' : 'En el análisis puedes ver qué categorías pesan más.'),
      ],
      cta: { text: 'Ver en qué gasté', url: `${d.siteUrl}/analisis` },
      reason: 'Recibes este correo porque tienes activas las alertas de presupuesto.',
    }),
  }
}

export const sample = (siteUrl: string, over = false): BudgetData => ({
  siteUrl, displayName: 'Cas', over, total: over ? 1_120_000 : 850_000, budget: 1_000_000, pct: over ? 112 : 85, monthLabel: 'Diciembre 2026', daysLeft: 9,
})
