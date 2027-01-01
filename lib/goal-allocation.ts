// ── Para qué es la plata ahorrada (ene 2027) ────────────────────────────────
// Las cuentas y depósitos dicen DÓNDE está la plata; las metas, PARA QUÉ es.
// Acá se cruzan: cuánto hay, cuánto tiene destino y cuánto queda sin asignar.
import { computeRentaFijaSummary, type SavingsLike } from './renta-fija-summary'
import type { DepositLike } from './term-deposits'

/** La garantía de un arrendatario se devuelve: está en un depósito propio, pero no es ahorro. */
export function isGuaranteeDeposit(d: { notes?: string | null }): boolean {
  return /garant[ií]a/i.test(d.notes ?? '')
}

export interface GoalAllocation {
  /** Ahorro propio a hoy: cuentas + depósitos con su interés, sin garantías. */
  own:        number
  /** Suma de lo juntado en las metas activas. */
  assigned:   number
  /** own − assigned. Negativo = las metas dicen tener más plata de la que hay. */
  unassigned: number
  /** Garantías de arriendo que quedaron fuera de `own`. */
  guarantee:  number
}

/** `deposits` debe venir sin los ciclos ya renovados (withoutSuperseded). */
export function computeGoalAllocation(
  savings: SavingsLike[],
  deposits: (DepositLike & { notes?: string | null })[],
  goals: { current_amount: number }[],
  todayStr: string,
): GoalAllocation {
  const own = computeRentaFijaSummary(savings, deposits.filter(d => !isGuaranteeDeposit(d)), todayStr).totalCurrentValue
  const guarantee = computeRentaFijaSummary([], deposits.filter(isGuaranteeDeposit), todayStr).totalCurrentValue
  const assigned = goals.reduce((s, g) => s + g.current_amount, 0)
  return { own, assigned, unassigned: own - assigned, guarantee }
}
