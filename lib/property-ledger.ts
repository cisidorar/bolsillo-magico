// Cobros como libro: qué dice cada fila, cómo se agrupa y cuánto suma el año.
import { chargeStatus, chargeTotal, chargeOutstanding, type ChargeLike } from './property-charges'
import { monthOf } from './property-summary'
import { isOwnerSide, isTenantSide, MONTH_NAMES } from './property-estado'
import type { ReceiptSummary } from './receipts'

export interface LedgerCharge extends ChargeLike {
  is_estimate?: boolean
  external_ref?: string | null
}

export type LedgerTone = 'ok' | 'wait' | 'late' | 'plain'
export type LedgerFilter = 'todo' | 'arriendo' | 'cuentas' | 'tuyos'

/** Solo los números de giro o boleta; `rent-2026-12`, `bill-…` y `est-…` son llaves internas. */
export function publicRef(ref: string | null | undefined): string | null {
  return ref && /^\d[\d\s.-]*$/.test(ref) ? ref : null
}

export function shortDay(d: string): string {
  return `${Number(d.slice(8, 10))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1].slice(0, 3)}`
}

/**
 * La línea de estado de un cobro. Coral solo para lo tuyo vencido: a quien
 * arrienda no se le hace seguimiento de atrasos (igual que en Estado).
 */
export function ledgerStatus(
  c: LedgerCharge, today: string,
  receipt?: Pick<ReceiptSummary, 'state' | 'missing'>, fmt: (n: number) => string = String,
): { text: string; tone: LedgerTone } {
  const status = chargeStatus(c, today)
  const income = c.direction === 'in'
  const owner = isOwnerSide(c)
  if (receipt?.state === 'incompleto') return { text: `Faltan ${fmt(receipt.missing)}`, tone: 'wait' }
  if (status === 'paid') {
    const verb = income ? 'Recibido' : c.kind === 'rent' ? 'Pagado' : 'Pagada'
    return { text: c.paid_date ? `${verb} el ${shortDay(c.paid_date)}` : verb, tone: 'ok' }
  }
  if (receipt?.state === 'por_confirmar') return { text: 'Por confirmar', tone: 'wait' }
  const due = `${c.due_date < today ? 'venció' : 'vence'} el ${shortDay(c.due_date)}`
  if (c.is_estimate) return { text: `Falta la boleta · ${due}`, tone: 'wait' }
  if (owner) {
    if (c.due_date < today) return { text: `Sin pagar · ${due}`, tone: 'late' }
    return { text: due[0].toUpperCase() + due.slice(1), tone: status === 'due_soon' ? 'wait' : 'plain' }
  }
  if (status === 'partial') return { text: `Pago parcial · ${due}`, tone: 'wait' }
  if (isTenantSide(c) && c.due_date < today) return { text: `Sin comprobante · ${due}`, tone: 'plain' }
  return { text: due[0].toUpperCase() + due.slice(1), tone: 'plain' }
}

export function matchesFilter(c: ChargeLike, filter: LedgerFilter): boolean {
  if (filter === 'arriendo') return c.kind === 'rent' || c.kind === 'deposit'
  if (filter === 'cuentas') return c.responsible === 'tenant'
  if (filter === 'tuyos') return isOwnerSide(c)
  return true
}

/** Meses del más nuevo al más viejo; dentro de cada uno, arriendo primero y luego por fecha. */
export function groupByMonth<T extends ChargeLike>(charges: T[]): { monthKey: string; charges: T[] }[] {
  const map = new Map<string, T[]>()
  for (const c of charges) map.set(monthOf(c.due_date), [...(map.get(monthOf(c.due_date)) ?? []), c])
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([monthKey, list]) => ({
      monthKey,
      charges: list.sort((a, b) =>
        Number(b.kind === 'rent') - Number(a.kind === 'rent') || a.due_date.localeCompare(b.due_date)),
    }))
}

/** Lo que entró y salió de tu bolsillo en el año, por fecha de pago. */
export function yearTotals(charges: ChargeLike[], year: number, today: string) {
  const paidThisYear = charges.filter(c => c.paid_date?.startsWith(String(year)))
  const sum = (list: ChargeLike[]) => list.reduce((s, c) => s + (c.paid_amount ?? chargeTotal(c)), 0)
  return {
    rent: sum(paidThisYear.filter(c => c.kind === 'rent' && c.direction === 'in')),
    paid: sum(paidThisYear.filter(c => isOwnerSide(c) && c.kind !== 'deposit')),
    due: charges
      .filter(c => isOwnerSide(c) && c.due_date < today && chargeStatus(c, today) !== 'paid')
      .reduce((s, c) => s + chargeOutstanding(c), 0),
  }
}
