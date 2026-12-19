// ── Lo que ve y puede enviar el arrendatario ────────────────────────────────
// Puro. Esta es la lista blanca de datos: nunca sale de aquí la dirección, el
// nombre, la multa, las notas ni los archivos ya enviados.

import { receiptSummary, type ReceiptLike, type ReceiptState } from './receipts'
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

/**
 * Cobros desde el mes en que se activó el enlace hasta el mes en curso. De meses
 * anteriores solo quedan los que siguen pendientes.
 */
export function tenantItems(
  charges: PortalCharge[], receipts: ReceiptLike[], today: string, linkCreated: string,
): TenantItem[] {
  const month = today.slice(0, 7)
  const from = linkCreated.slice(0, 7)
  return charges
    .filter(c => c.kind === 'rent' || (c.responsible === 'tenant' && BILL_KINDS.includes(c.kind)))
    .map(c => {
      const s = receiptSummary(c, receipts.filter(r => r.charge_id === c.id))
      const done = s.state === 'recibido' || s.state === 'confirmado' || s.state === 'por_confirmar'
      return {
        id: c.id, kind: c.kind, label: KIND_LABEL[c.kind] ?? c.kind,
        month: c.due_date.slice(0, 7), dueDate: c.due_date,
        amount: c.kind !== 'rent' && c.is_estimate ? null : chargeTotal({ ...c, penalty: 0 }),
        state: s.state, overdue: !done && c.due_date < today,
        missing: s.missing, reason: s.reason,
      }
    })
    .filter(i => i.month >= from && i.month <= month)
    .filter(i => i.month === month || (i.state !== 'recibido' && i.state !== 'confirmado' && i.state !== 'por_confirmar'))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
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
