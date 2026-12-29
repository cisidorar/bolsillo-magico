'use client'

import { useState } from 'react'
import { ReceiptText } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { chargeTotal, KIND_LABEL } from '@/lib/property-charges'
import { monthName } from '@/lib/property-estado'
import { groupByMonth, ledgerStatus, matchesFilter, publicRef, yearTotals, type LedgerFilter, type LedgerTone } from '@/lib/property-ledger'
import type { ReceiptSummary } from '@/lib/receipts'
import type { Charge } from '@/components/PropertyManager'
import { KIND_STYLE } from './kind-style'

export const TONE_COLOR: Record<LedgerTone, string> = {
  ok: 'var(--mint-ink)', wait: 'var(--gold-ink)', late: 'var(--coral-ink)', plain: 'var(--ink-2)',
}
const FILTERS: { id: LedgerFilter; label: string }[] = [
  { id: 'todo', label: 'Todo' }, { id: 'arriendo', label: 'Arriendo' },
  { id: 'cuentas', label: 'Cuentas' }, { id: 'tuyos', label: 'Tuyos' },
]
const PAGE = 4

/** La vista Cobros: lo que sumó el año y un solo libro por mes. */
export default function ChargeLedger({ charges, today, receipts, onOpen, actions }: {
  charges: Charge[]
  today: string
  receipts: Record<string, ReceiptSummary>
  onOpen: (c: Charge) => void
  actions: React.ReactNode
}) {
  const [filter, setFilter] = useState<LedgerFilter>('todo')
  const [months, setMonths] = useState(PAGE)
  const year = Number(today.slice(0, 4))
  const totals = yearTotals(charges, year, today)
  const groups = groupByMonth(charges.filter(c => matchesFilter(c, filter)))
  const available = FILTERS.filter(f => f.id === 'todo' || charges.some(c => matchesFilter(c, f.id)))

  return (
    <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:items-start">
      <aside className="space-y-3 lg:order-2 lg:sticky lg:top-8">
        <section className="hero-gradient rounded-3xl text-white px-5 py-5 lg:px-6 lg:py-6" aria-label={`Resumen de ${year}`}>
          <p className="text-sm font-medium">Arriendo recibido en {year}</p>
          <p className="font-display text-4xl font-extrabold leading-tight tabular-nums">{formatCLP(totals.rent)}</p>
          <dl className="mt-4 space-y-1 text-sm">
            <div className="flex justify-between gap-3"><dt>Pagaste tú</dt><dd className="font-bold tabular-nums">{formatCLP(totals.paid)}</dd></div>
            {totals.due > 0 && (
              <div className="flex justify-between gap-3" style={{ color: 'var(--gold-on-brand)' }}>
                <dt>Te falta pagar</dt><dd className="font-bold tabular-nums">{formatCLP(totals.due)}</dd>
              </div>
            )}
          </dl>
        </section>
        <div className="flex flex-wrap lg:flex-col gap-2">{actions}</div>
      </aside>

      <div className="min-w-0">
        <div className="flex gap-2 overflow-x-auto scrollbar-none mb-3" role="group" aria-label="Filtrar cobros">
          {available.map(f => (
            <button key={f.id} onClick={() => { setFilter(f.id); setMonths(PAGE) }} aria-pressed={filter === f.id}
              className="min-h-[44px] px-4 rounded-xl text-sm font-bold flex-shrink-0"
              style={filter === f.id
                ? { background: 'var(--primary-soft)', color: 'var(--primary-text)' }
                : { background: 'var(--surface)', color: 'var(--ink-2)' }}>
              {f.label}
            </button>
          ))}
        </div>

        {groups.length === 0 && <p className="card p-5 text-sm" style={{ color: 'var(--ink-2)' }}>Nada registrado todavía.</p>}

        <div className="space-y-4">
          {groups.slice(0, months).map(g => (
            <section key={g.monthKey} aria-label={`${monthName(g.monthKey)} ${g.monthKey.slice(0, 4)}`}>
              <h2 className="text-sm font-bold mb-2 capitalize" style={{ color: 'var(--ink)' }}>
                {monthName(g.monthKey)} {g.monthKey.slice(0, 4)}
              </h2>
              <ul className="card px-2 py-1">
                {g.charges.map(c => <LedgerRow key={c.id} c={c} today={today} receipt={receipts[c.id]} onOpen={onOpen} />)}
              </ul>
            </section>
          ))}
        </div>

        {groups.length > months && (
          <button onClick={() => setMonths(m => m + PAGE)} className="w-full min-h-[44px] mt-3 text-sm font-bold"
            style={{ color: 'var(--primary-text)' }}>
            Ver meses anteriores
          </button>
        )}
      </div>
    </div>
  )
}

function LedgerRow({ c, today, receipt, onOpen }: {
  c: Charge; today: string; receipt?: ReceiptSummary; onOpen: (c: Charge) => void
}) {
  const { icon: Icon, color } = KIND_STYLE[c.kind] ?? { icon: ReceiptText, color: '#4D93FF' }
  const status = ledgerStatus(c, today, receipt, formatCLP)
  const ref = publicRef(c.external_ref)
  const extras = [
    c.penalty > 0 && `penal ${formatCLP(c.penalty)}`,
    c.inflation_adj > 0 && `IPC ${formatCLP(c.inflation_adj)}`,
    c.arrears_estimated && 'recargo estimado',
  ].filter(Boolean)
  return (
    <li>
      <button onClick={() => onOpen(c)} aria-label={`Ver detalle de ${KIND_LABEL[c.kind] ?? c.kind}`}
        className="w-full flex items-center gap-3 text-left min-h-[64px] px-2 py-2 rounded-xl hover:bg-[var(--surface-2)] transition-colors">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))`, color }}>
          <Icon className="w-[18px] h-[18px]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{KIND_LABEL[c.kind] ?? c.kind}</span>
          <span className="block text-xs" style={{ color: TONE_COLOR[status.tone] }}>{status.text}</span>
          {(extras.length > 0 || ref) && (
            <span className="block text-xs" style={{ color: 'var(--ink-2)' }}>
              {[ref && `N° ${ref}`, extras.length > 0 && `Incluye ${extras.join(' y ')}`].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        <span className="text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--ink)' }}>
          {c.is_estimate ? '≈ ' : c.direction === 'in' ? '+' : ''}{formatCLP(chargeTotal(c))}
        </span>
      </button>
    </li>
  )
}
