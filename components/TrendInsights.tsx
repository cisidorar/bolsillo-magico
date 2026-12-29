import Link from 'next/link'
import { Repeat, TrendingUp, Target, Zap } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import type { FixedShare, Rising, BudgetMismatch } from '@/lib/trend-insights'
import SignalRow, { SignalIcon } from '@/components/analisis/SignalRow'

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const label = (key: string) => MONTHS[parseInt(key.split('-')[1]) - 1]
const names = (list: string[]) => list.length > 2 ? `${list.slice(0, 2).join(', ')} y ${list.length - 2} más` : list.join(' y ')

export interface YearSpike { id: string; name: string; month: number; monthName: string; amount: number; multiple: number }

/**
 * "Para revisar" del año: lo que cambia sin que se note (fijos, categorías al
 * alza, meses fuera de lo normal) y los presupuestos que no calzan con el gasto
 * real. Cada fila se oculta si no hay nada que decir.
 */
export default function TrendInsights({ year, fixed, rising, mismatches, spikes }: {
  year: number
  fixed: FixedShare[]
  rising: Rising[]
  mismatches: BudgetMismatch[]
  spikes: YearSpike[]
}) {
  const fixedMonths = fixed.filter(f => f.total > 0)
  const showFixed = fixedMonths.length >= 3 && fixedMonths.some(f => f.fixed > 0)
  if (!showFixed && rising.length === 0 && mismatches.length === 0 && spikes.length === 0) return null

  const first = fixedMonths[0]
  const last = fixedMonths[fixedMonths.length - 1]
  const fixedMax = Math.max(...fixedMonths.map(f => f.fixed), 1)
  const growth = showFixed && first.fixed > 0 ? Math.round(((last.fixed - first.fixed) / first.fixed) * 100) : null
  // La primera lectura parte abierta: la tarjeta va junto a la lista de categorías
  const firstRow = showFixed ? 'fixed' : rising.length > 0 ? 'rising' : spikes.length > 0 ? 'spikes' : 'budget'
  const rowLink = 'flex items-center justify-between gap-3 py-2 px-2 -mx-2 min-h-[44px] rounded-xl transition-colors hover:bg-[var(--surface-2)]'

  return (
    <section className="card p-4 lg:p-6 min-w-0">
      <h2 className="text-sm font-bold mb-2" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Para revisar</h2>

      {showFixed && (
        <SignalRow
          badge={<SignalIcon><Repeat className="w-[18px] h-[18px]" aria-hidden /></SignalIcon>}
          title="Gasto fijo"
          open={firstRow === 'fixed'}
          summary={growth !== null && Math.abs(growth) >= 5
            ? `${growth > 0 ? 'Subió' : 'Bajó'} ${Math.abs(growth)}% desde ${label(first.key)}, ahora es el ${last.pct}% de tu gasto`
            : `Estable, es el ${last.pct}% de tu gasto`}
        >
          <div className="space-y-2">
            {fixedMonths.map(f => (
              <div key={f.key} className="flex items-center gap-3 text-xs">
                <span className="w-7 capitalize" style={{ color: 'var(--ink-2)' }}>{label(f.key)}</span>
                <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }} aria-hidden>
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, (f.fixed / fixedMax) * 100)}%`, background: 'var(--primary)' }} />
                </div>
                <span className="tabular-nums text-right w-20 font-semibold" style={{ color: 'var(--ink)' }}>{formatCLP(f.fixed)}</span>
                <span className="tabular-nums text-right w-8" style={{ color: 'var(--ink-2)' }}>{f.pct}%</span>
              </div>
            ))}
          </div>
          <p className="text-xs mt-2" style={{ color: 'var(--ink-2)' }}>El porcentaje es la parte del gasto del mes que ya estaba comprometida.</p>
        </SignalRow>
      )}

      {rising.length > 0 && (
        <SignalRow
          badge={<SignalIcon><TrendingUp className="w-[18px] h-[18px]" aria-hidden /></SignalIcon>}
          title="Subiendo 3 meses seguidos"
          open={firstRow === 'rising'}
          summary={names(rising.map(r => r.category.name))}
        >
          {rising.map(r => (
            <Link key={r.category.id} href={`/analisis/${r.category.id}`} className={rowLink}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{r.category.name}</span>
                <span className="block text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{r.totals.map(formatCLP).join(' → ')}</span>
              </span>
              <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>+{r.growthPct}%</span>
            </Link>
          ))}
        </SignalRow>
      )}

      {spikes.length > 0 && (
        <SignalRow
          badge={<SignalIcon><Zap className="w-[18px] h-[18px]" aria-hidden /></SignalIcon>}
          title="Meses fuera de lo normal"
          open={firstRow === 'spikes'}
          summary={names(spikes.map(s => `${s.name} en ${s.monthName.toLowerCase()}`))}
        >
          {spikes.map(s => (
            <Link key={s.id} href={`/analisis/${s.id}?month=${s.month}&year=${year}`} className={rowLink}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{s.name}</span>
                <span className="block text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{formatCLP(s.amount)} en {s.monthName.toLowerCase()}</span>
              </span>
              <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{s.multiple}× lo habitual</span>
            </Link>
          ))}
        </SignalRow>
      )}

      {mismatches.length > 0 && (
        <SignalRow
          badge={<SignalIcon><Target className="w-[18px] h-[18px]" aria-hidden /></SignalIcon>}
          title="Presupuestos que no calzan"
          open={firstRow === 'budget'}
          summary={names(mismatches.map(m => m.category.name))}
        >
          {mismatches.map(m => (
            <Link key={m.category.id} href="/presupuesto" className={rowLink}>
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{m.category.name}</span>
                <span className="block text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>Límite {formatCLP(m.limit)}, gastas unos {formatCLP(m.typical)} al mes</span>
              </span>
              <span className="text-xs font-semibold flex-shrink-0" style={{ color: 'var(--primary-text)' }}>{m.kind === 'low' ? 'Subir límite' : 'Bajar límite'}</span>
            </Link>
          ))}
        </SignalRow>
      )}
    </section>
  )
}
