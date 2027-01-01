import Link from 'next/link'
import { formatCLP, isEmoji } from '@/lib/utils'
import { getCategoryIcon } from '@/lib/category-icons'

// ── Así cerraste el mes anterior ────────────────────────────────────────────
// Ocupa el lugar de las listas vacías mientras el mes nuevo no tiene gastos.

export interface RecapCategory { name: string; color: string; bg_color: string; icon: string; total: number }

export default function MonthRecap({ month, total, budget, categories }: {
  month: string; total: number; budget: number | null; categories: RecapCategory[]
}) {
  const max = Math.max(...categories.map(c => c.total), 1)
  const left = budget === null ? null : budget - total

  return (
    <section className="card-flat p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Así cerraste {month}</h2>
        <Link href="/analisis" className="text-xs font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3" style={{ color: 'var(--primary-text)' }}>Ver análisis</Link>
      </div>
      <p className="text-3xl font-semibold tabular-nums leading-none mt-3" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>{formatCLP(total)}</p>
      {left !== null && (
        <p className="text-xs mt-1.5 tabular-nums" style={{ color: left >= 0 ? 'var(--mint-ink)' : 'var(--ink-2)' }}>
          {left >= 0 ? `Te sobraron ${formatCLP(left)} del presupuesto` : `${formatCLP(-left)} sobre el presupuesto`}
        </p>
      )}

      <ul className="mt-5 space-y-3.5">
        {categories.map((c, i) => {
          const Icon = isEmoji(c.icon) ? null : getCategoryIcon(c.icon)
          const vars = { '--cat-color': c.color, '--cat-bg': c.bg_color } as React.CSSProperties
          return (
            <li key={c.name} className="flex items-center gap-3" style={vars}>
              <span className="cat-badge w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" aria-hidden="true">
                {Icon ? <Icon className="w-4 h-4" /> : c.icon}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{c.name}</span>
                  <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(c.total)}</span>
                </span>
                <span className="block h-2.5 rounded-full mt-1.5 overflow-hidden" style={{ background: 'var(--surface-2)' }} aria-hidden="true">
                  <span className="cat-bar rc-grow block h-full rounded-full" style={{ width: `${(c.total / max) * 100}%`, ['--d' as string]: `${i * 70}ms` }} />
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
