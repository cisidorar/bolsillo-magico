import { ArrowUp, ArrowDown } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import type { PriceMove, CategoryWeight } from '@/lib/recurring-insights'

/**
 * Qué mirar en tus recurrentes: cuánto te están subiendo (o bajando) los precios
 * al año y qué categoría pesa más. Lo que se cobra ya lo cuenta el héroe. Cada
 * tarjeta se oculta sola si no hay nada que decir.
 */
export default function RecurringInsights({
  priceMoves, netAnnual, weights,
}: {
  priceMoves: PriceMove[]
  netAnnual: number
  weights: CategoryWeight[]
}) {
  const showWeights = weights.length >= 2
  if (priceMoves.length === 0 && !showWeights) return null
  const topW = weights.slice(0, 4)

  return (
    <div className="grid gap-4 lg:gap-6 lg:grid-cols-2 mb-6">
      {priceMoves.length > 0 && (
        <section className="card p-4 lg:p-5">
          <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Cambios de precio</h2>
          <p className="text-2xl font-semibold tabular-nums mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: netAnnual > 0 ? 'var(--gold-ink)' : netAnnual < 0 ? 'var(--mint-ink)' : 'var(--ink)' }}>
            {netAnnual > 0 ? '+' : netAnnual < 0 ? '−' : ''}{formatCLP(Math.abs(netAnnual))}
            <span className="text-xs font-semibold ml-1.5" style={{ color: 'var(--ink-2)', fontFamily: 'inherit' }}>al año</span>
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {priceMoves.slice(0, 3).map(m => {
              const up = m.delta > 0
              return (
                <li key={m.id} className="flex items-center gap-2 rounded-2xl pl-2 pr-3 py-2" style={{ background: 'var(--surface-2)' }}>
                  <span className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `color-mix(in srgb, var(${up ? '--gold' : '--mint'}) 18%, var(--surface))` }}>
                    {up
                      ? <ArrowUp className="w-3.5 h-3.5" style={{ color: 'var(--gold-ink)' }} aria-label="Subió" />
                      : <ArrowDown className="w-3.5 h-3.5" style={{ color: 'var(--mint-ink)' }} aria-label="Bajó" />}
                  </span>
                  <span>
                    <span className="block text-xs font-semibold" style={{ color: 'var(--ink)' }}>{m.name}</span>
                    <span className="block text-[11px] tabular-nums" style={{ color: 'var(--ink-2)' }}>
                      {m.annualImpact > 0 ? '+' : '−'}{formatCLP(Math.abs(m.annualImpact))}/año
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {showWeights && (
        <section className="card p-4 lg:p-5">
          <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Dónde se va tu carga mensual</h2>
          <div className="flex h-4 rounded-full overflow-hidden mt-3 gap-0.5 rc-grow" aria-hidden="true">
            {weights.map(w => <span key={w.key} style={{ flexGrow: w.monthly, background: w.color }} />)}
          </div>
          <ul className="mt-3 space-y-2">
            {topW.map(w => (
              <li key={w.key} className="flex items-center gap-2 text-xs">
                <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: w.color }} aria-hidden="true" />
                <span className="flex-1 truncate" style={{ color: 'var(--ink)' }}>{w.name} <span style={{ color: 'var(--ink-2)' }}>({w.count})</span></span>
                <span className="tabular-nums flex-shrink-0" style={{ color: 'var(--ink-2)' }}>{formatCLP(w.monthly)} · {w.pct}%</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
