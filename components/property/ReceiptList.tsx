'use client'

import { useState } from 'react'
import { FileText, Check } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { REJECT_REASON_MAX, type ReceiptSummary, type ReceiptState } from '@/lib/receipts'

/** Etiqueta y tono de cada estado. Gold = pide tu atención (UX5); mint = confirmado. */
export const RECEIPT_BADGE: Record<ReceiptState, { text: string; tone: 'paid' | 'soon' | 'neutral' }> = {
  falta:         { text: 'Falta',            tone: 'neutral' },
  no_emitida:    { text: 'Cuenta no emitida', tone: 'neutral' },
  por_confirmar: { text: 'Por confirmar',    tone: 'soon' },
  incompleto:    { text: 'Incompleto',       tone: 'soon' },
  recibido:      { text: 'Recibido',         tone: 'paid' },
  confirmado:    { text: 'Confirmado',       tone: 'paid' },
  pedir_nuevo:   { text: 'Pedido de nuevo',  tone: 'soon' },
}

const day = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

interface Props {
  summary: ReceiptSummary
  busy: boolean
  /** true mientras el cobro espera que la dueña lo dé por bueno. */
  canConfirm: boolean
  onView: (receiptId: string) => void
  onReject: (receiptId: string, reason: string) => Promise<boolean>
  onConfirm: () => void
  confirmLabel?: string
}

/** Comprobantes vigentes de un cobro, dentro de su detalle. */
export default function ReceiptList({ summary, busy, canConfirm, onView, onReject, onConfirm, confirmLabel }: Props) {
  const [rejecting, setRejecting] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  if (summary.state === 'pedir_nuevo') {
    return (
      <p className="text-sm mb-4" style={{ color: 'var(--ink-2)' }}>
        Pediste el comprobante de nuevo: «{summary.reason}»
      </p>
    )
  }
  if (summary.active.length === 0) return null

  return (
    <div className="mb-4 space-y-2">
      <p className="text-[11px] font-bold" style={{ color: 'var(--ink-3)' }}>
        {summary.active.length === 1 ? 'Comprobante' : `Comprobantes · ${formatCLP(summary.total)}`}
      </p>

      {summary.missing > 0 && (
        <p className="text-xs font-semibold" style={{ color: 'var(--gold-ink)' }}>
          Faltan {formatCLP(summary.missing)} para completar la renta.
        </p>
      )}
      {summary.excess > 0 && (
        <p className="text-xs" style={{ color: 'var(--ink-3)' }}>Hay {formatCLP(summary.excess)} de más.</p>
      )}

      {summary.active.map(r => (
        <div key={r.id} className="rounded-2xl p-3" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--primary)' }} />
            <p className="text-sm flex-1 tabular-nums" style={{ color: 'var(--ink)' }}>
              <span className="font-bold">{formatCLP(r.amount)}</span> · pagado el {day(r.paid_on)}
            </p>
          </div>
          {r.needs_review && (
            <p className="text-xs font-semibold mt-1" style={{ color: 'var(--gold-ink)' }}>
              No se pudo leer. Ábrelo antes de darlo por bueno.
            </p>
          )}
          <div className="flex gap-2 mt-2">
            <button onClick={() => onView(r.id)} className="min-h-[44px] px-3 rounded-xl text-xs font-bold"
              style={{ background: 'var(--surface)', color: 'var(--primary)' }}>
              Ver
            </button>
            <button onClick={() => { setRejecting(rejecting === r.id ? null : r.id); setReason('') }}
              aria-expanded={rejecting === r.id}
              className="min-h-[44px] px-3 rounded-xl text-xs font-semibold"
              style={{ background: 'var(--surface)', color: 'var(--ink-2)' }}>
              Pedir de nuevo
            </button>
          </div>

          {rejecting === r.id && (
            <form className="mt-2 space-y-2"
              onSubmit={async e => { e.preventDefault(); if (await onReject(r.id, reason)) setRejecting(null) }}>
              <label className="block text-xs" style={{ color: 'var(--ink-3)' }} htmlFor={`why-${r.id}`}>
                Qué está mal. Lo verá en su página y, si recibe correos, también por ahí.
              </label>
              <textarea id={`why-${r.id}`} value={reason} onChange={e => setReason(e.target.value)}
                maxLength={REJECT_REASON_MAX} rows={2} required
                className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                style={{ background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--border)' }} />
              <button type="submit" disabled={busy || !reason.trim()}
                className="min-h-[44px] px-4 rounded-xl text-xs font-bold disabled:opacity-50"
                style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
                Guardar
              </button>
            </form>
          )}
        </div>
      ))}

      {canConfirm && (
        <button onClick={onConfirm} disabled={busy}
          className="w-full flex items-center justify-center gap-1.5 min-h-[44px] rounded-2xl text-sm font-bold disabled:opacity-60"
          style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
          <Check className="w-4 h-4" strokeWidth={2.5} />
          {confirmLabel ?? (summary.missing > 0 ? `Sí, llegaron ${formatCLP(summary.total)}` : 'Sí, llegó')}
        </button>
      )}
    </div>
  )
}
