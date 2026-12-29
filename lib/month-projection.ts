/**
 * Proyección de cierre del mes, compartida por /inicio y /analisis para que
 * las dos muestren el mismo número. Solo el gasto variable se prorratea; los
 * fijos se suman una vez: los ya registrados y los que faltan este mes.
 */
import { intervalDueDate, projectedIntervalDate } from './recurring-due'

export interface ProjectionRecurring {
  id: string
  amount: number
  billing_month: number | null
  interval_months: number | null
  total_installments: number | null
  created_at: string
}

/** Gasto ya registrado y ligado a un recurrente (todo el historial). */
export interface RecurringPosting { recurring_expense_id: string | null; date: string }

/** Recurrentes activos que se cobran este mes y todavía no tienen gasto. */
export function fixedStillDue(
  recurring: ProjectionRecurring[],
  history: RecurringPosting[],
  postedThisPeriod: Set<string>,
  todayStr: string,
): number {
  const [year, month] = todayStr.split('-').map(Number)
  const count: Record<string, number> = {}
  const lastPaid: Record<string, string> = {}
  for (const p of history) {
    const id = p.recurring_expense_id
    if (!id) continue
    count[id] = (count[id] ?? 0) + 1
    if (!lastPaid[id] || p.date > lastPaid[id]) lastPaid[id] = p.date
  }

  return recurring.reduce((sum, r) => {
    if (postedThisPeriod.has(r.id)) return sum
    if (r.total_installments !== null && (count[r.id] ?? 0) >= r.total_installments) return sum
    if (r.billing_month !== null) return r.billing_month === month ? sum + r.amount : sum
    const every = r.interval_months ?? 1
    if (every > 1) {
      const last = lastPaid[r.id] ?? null
      const overdue = intervalDueDate(every, last, r.created_at, todayStr) !== null
      const next = projectedIntervalDate(every, last, r.created_at)
      return overdue || (next.year === year && next.month === month) ? sum + r.amount : sum
    }
    return sum + r.amount
  }, 0)
}

/**
 * Cierre proyectado. Null los primeros 3 días: con tan poco, prorratear infla
 * cualquier compra.
 */
export function projectMonthEnd(i: {
  variableSpent: number
  recurringSpent: number
  stillDue: number
  day: number
  daysInPeriod: number
}): number | null {
  if (i.day <= 3) return null
  return Math.round((i.variableSpent / i.day) * i.daysInPeriod) + i.recurringSpent + i.stillDue
}
