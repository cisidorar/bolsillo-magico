// ── Lo que ve y puede enviar el arrendatario ────────────────────────────────
// Puro. Esta es la lista blanca de datos: nunca sale de aquí la dirección, el
// nombre, la multa, las notas ni los archivos ya enviados.

import { receiptSummary, type ReceiptLike, type ReceiptState } from './receipts'
import { addMonths, NEXT_RENT_FROM_DAY } from './lease'
import { chargeTotal, KIND_LABEL, type ChargeLike } from './property-charges'

export type PortalCharge = ChargeLike & {
  kind: string
  id: string
  is_estimate?: boolean | null
  not_issued?: boolean
}

export interface TenantItem {
  id:      string
  kind:    string
  label:   string
  /** YYYY-MM al que corresponde. */
  month:   string
  dueDate: string
  /** null = todavía no se conoce (cuenta estimada): lo escribe él. */
  amount:  number | null
  state:   ReceiptState
  overdue: boolean
  missing: number
  reason:  string | null
}

const BILL_KINDS = ['electricity', 'water', 'gastos_comunes', 'gas']

export const isSent = (s: ReceiptState) => s === 'recibido' || s === 'confirmado' || s === 'por_confirmar'

/** Todos los cobros que le tocan desde que se activó el enlace, de cualquier mes. */
export function allTenantItems(
  charges: PortalCharge[], receipts: ReceiptLike[], today: string, linkCreated: string,
): TenantItem[] {
  const from = linkCreated.slice(0, 7)
  return charges
    .filter(c => c.kind === 'rent' || (c.responsible === 'tenant' && BILL_KINDS.includes(c.kind)))
    .map(c => {
      const s = receiptSummary(c, receipts.filter(r => r.charge_id === c.id))
      return {
        id: c.id, kind: c.kind, label: KIND_LABEL[c.kind] ?? c.kind,
        month: c.due_date.slice(0, 7), dueDate: c.due_date,
        amount: c.kind !== 'rent' && c.is_estimate ? null : chargeTotal({ ...c, penalty: 0 }),
        state: s.state, overdue: !isSent(s.state) && c.due_date < today,
        missing: s.missing, reason: s.reason,
      }
    })
    .filter(i => i.month >= from)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
}

/**
 * Lo que tiene por delante: el mes en curso, lo pendiente de meses anteriores y,
 * desde el día 25, el arriendo del mes siguiente.
 */
export function tenantItems(
  charges: PortalCharge[], receipts: ReceiptLike[], today: string, linkCreated: string,
): TenantItem[] {
  return visibleItems(allTenantItems(charges, receipts, today, linkCreated), today)
}

export function visibleItems(all: TenantItem[], today: string): TenantItem[] {
  const month = today.slice(0, 7)
  const next = Number(today.slice(8, 10)) >= NEXT_RENT_FROM_DAY ? addMonths(month + '-01', 1).slice(0, 7) : null
  return all.filter(i => i.month === month
    || (i.month < month && !isSent(i.state))
    || (i.month === next && i.kind === 'rent'))
}

export interface TenantMonth { month: string; sent: number; total: number }

/** Meses anteriores, del más nuevo al más viejo: cuántos comprobantes llegaron. */
export function tenantHistory(all: TenantItem[], today: string): TenantMonth[] {
  const months = new Map<string, TenantMonth>()
  for (const i of all) {
    if (i.month >= today.slice(0, 7)) continue
    const m = months.get(i.month) ?? { month: i.month, sent: 0, total: 0 }
    months.set(i.month, { ...m, total: m.total + 1, sent: m.sent + (isSent(i.state) ? 1 : 0) })
  }
  return Array.from(months.values()).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 12)
}

export interface UploadEntry { chargeId: string; amount: number }

export const MAX_AMOUNT = 10_000_000
export const DAILY_UPLOAD_LIMIT = 10

/** Revisa lo que dice un envío. Devuelve el mensaje para el arrendatario o null. */
export function uploadError(
  entries: unknown, paidOn: unknown, today: string, items: TenantItem[],
): string | null {
  if (!Array.isArray(entries) || entries.length === 0 || entries.length > 4) return 'Elige qué estás enviando'
  const open = new Set(items.filter(i => i.state !== 'confirmado').map(i => i.id))
  const seen = new Set<string>()
  for (const e of entries as Partial<UploadEntry>[]) {
    if (!e || typeof e.chargeId !== 'string' || !open.has(e.chargeId) || seen.has(e.chargeId)) {
      return 'Esa cuenta ya no se puede enviar. Recarga la página.'
    }
    seen.add(e.chargeId)
    if (!Number.isInteger(e.amount) || e.amount! <= 0 || e.amount! > MAX_AMOUNT) return 'Revisa el monto'
  }
  if (typeof paidOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return 'Revisa la fecha de pago'
  const t = Date.parse(paidOn + 'T12:00:00Z')
  const now = Date.parse(today + 'T12:00:00Z')
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== paidOn) return 'Revisa la fecha de pago'
  if (t > now) return 'La fecha de pago no puede ser futura'
  if (now - t > 90 * 86_400_000) return 'Esa fecha es muy antigua'
  return null
}
