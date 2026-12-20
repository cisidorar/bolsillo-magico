// ── Estado de un cobro según sus comprobantes ───────────────────────────────
// docs/PLAN_COMPROBANTES_ARRIENDO.md, sección 4. Puro y derivado: nada se guarda.
//
// "Recibido" nunca significa "plata confirmada". Solo el arriendo se confirma,
// porque es lo que llega a la dueña; en luz, agua y gastos comunes recibir el
// comprobante es el estado final.

import { chargeTotal, type ChargeLike } from './property-charges'

export interface ReceiptLike {
  id:            string
  charge_id:     string
  amount:        number
  paid_on:       string          // YYYY-MM-DD
  created_at:    string
  rejected_at:   string | null
  reject_reason: string | null
  /** No se pudo leer: no cuenta como pagado hasta que la dueña lo revise. */
  needs_review?: boolean
}

export type ReceiptState =
  | 'falta' | 'no_emitida' | 'por_confirmar' | 'incompleto'
  | 'recibido' | 'confirmado' | 'pedir_nuevo'

export interface ReceiptSummary {
  state:   ReceiptState
  /** Comprobantes vigentes (no rechazados), del más antiguo al más nuevo. */
  active:  ReceiptLike[]
  /** Suma de los vigentes. */
  total:   number
  /** Arriendo: cuánto falta para completar la renta (0 en el resto). */
  missing: number
  /** Arriendo: cuánto se pagó de más (0 en el resto). */
  excess:  number
  /** Motivo del último rechazo, si el estado es 'pedir_nuevo'. */
  reason:  string | null
}

export function receiptSummary(
  charge: ChargeLike & { not_issued?: boolean },
  receipts: ReceiptLike[],
): ReceiptSummary {
  const active = receipts.filter(r => !r.rejected_at).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const total = active.reduce((s, r) => s + r.amount, 0)
  const isRent = charge.kind === 'rent'
  const due = chargeTotal(charge)
  const paid = charge.paid_date ? (charge.paid_amount ?? due) : null
  const amount = paid ?? total
  const missing = isRent && (paid !== null || active.length > 0) ? Math.max(0, due - amount) : 0
  const excess  = isRent ? Math.max(0, amount - due) : 0

  let state: ReceiptState
  let reason: string | null = null
  if (paid !== null) {
    state = !isRent ? 'recibido' : missing > 0 ? 'incompleto' : 'confirmado'
  } else if (active.length > 0) {
    state = isRent ? (missing > 0 ? 'incompleto' : 'por_confirmar')
      : active.every(r => r.needs_review) ? 'por_confirmar' : 'recibido'
  } else {
    const rejected = receipts.filter(r => r.rejected_at).sort((a, b) => b.rejected_at!.localeCompare(a.rejected_at!))
    if (rejected.length > 0) { state = 'pedir_nuevo'; reason = rejected[0].reject_reason }
    else state = charge.not_issued && !isRent ? 'no_emitida' : 'falta'
  }
  return { state, active, total, missing, excess, reason }
}

/** Solo los cobros que paga el arrendatario tienen comprobantes. */
export function summariesByCharge(
  charges: (ChargeLike & { id: string; not_issued?: boolean })[],
  receipts: ReceiptLike[],
): Record<string, ReceiptSummary> {
  const byCharge = new Map<string, ReceiptLike[]>()
  for (const r of receipts) byCharge.set(r.charge_id, [...(byCharge.get(r.charge_id) ?? []), r])
  return Object.fromEntries(
    charges
      .filter(c => c.responsible === 'tenant' || c.kind === 'rent')
      .map(c => [c.id, receiptSummary(c, byCharge.get(c.id) ?? [])]),
  )
}

export const REJECT_REASON_MAX = 300
