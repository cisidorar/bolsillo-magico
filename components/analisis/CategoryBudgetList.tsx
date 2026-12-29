import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { formatCLP, isEmoji } from '@/lib/utils'
import { getCategoryIcon } from '@/lib/category-icons'
import { budgetBar } from '@/lib/month-curve'

export interface CategoryBudgetRow {
  id: string
  name: string
  color: string
  bg_color: string
  icon: string
  total: number
  limit: number | null
  /** Todo el gasto viene de recurrentes: pasarse del límite no es una alerta. */
  allRecurring: boolean
  /** Aviso corto (ritmo alto, sobre tu promedio); null si no hay. */
  note: string | null
}

const isOver = (r: CategoryBudgetRow) => r.limit !== null && r.total > r.limit && !r.allRecurring

/** Categorías del mes contra su límite, agrupadas por estado: primero lo que se pasó. */
export default function CategoryBudgetList({ rows, month, year }: { rows: CategoryBudgetRow[]; month: number; year: number }) {
  const over = rows.filter(isOver).sort((a, b) => (b.total - b.limit!) - (a.total - a.limit!))
  const within = rows.filter(r => r.limit !== null && !isOver(r)).sort((a, b) => b.total - a.total)
  const noLimit = rows.filter(r => r.limit === null).sort((a, b) => b.total - a.total)
  const monthTotal = rows.reduce((s, r) => s + r.total, 0)
  const overTotal = over.reduce((s, r) => s + r.total - r.limit!, 0)

  const groups = [
    { key: 'over', title: 'Sobre el límite', side: `+${formatCLP(overTotal)}`, sideColor: 'var(--coral-ink)', rows: over },
    { key: 'within', title: 'Dentro del límite', side: null, sideColor: '', rows: within },
    { key: 'none', title: 'Sin límite', side: null, sideColor: '', rows: noLimit },
  ].filter(g => g.rows.length > 0)

  return (
    <section className="card p-4 lg:p-5">
      <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Categorías vs. presupuesto</h2>
      <div className="mt-3 space-y-5">
        {groups.map(g => (
          <div key={g.key}>
            <div className="flex items-baseline justify-between gap-3 text-xs font-semibold mb-1" style={{ color: 'var(--ink-2)' }}>
              <h3 className="text-xs font-semibold" style={{ fontFamily: 'inherit' }}>{g.title} · {g.rows.length}</h3>
              {g.side && <span className="tabular-nums" style={{ color: g.sideColor }}>{g.side}</span>}
            </div>
            <ul>
              {g.rows.map(r => <li key={r.id}><Row r={r} monthTotal={monthTotal} month={month} year={year} /></li>)}
            </ul>
          </div>
        ))}
      </div>
      {noLimit.length > 0 && (
        <Link href="/presupuesto" className="inline-flex items-center gap-1.5 min-h-[44px] mt-1 text-xs font-bold hover:opacity-75 transition-opacity" style={{ color: 'var(--primary-text)' }}>
          Definir límites por categoría <ArrowRight className="w-3.5 h-3.5" aria-hidden />
        </Link>
      )}
    </section>
  )
}

function Row({ r, monthTotal, month, year }: { r: CategoryBudgetRow; monthTotal: number; month: number; year: number }) {
  const over = isOver(r)
  const bar = r.limit !== null ? budgetBar(r.total, r.limit) : null
  const Icon = isEmoji(r.icon) ? null : getCategoryIcon(r.icon)
  const near = !over && bar !== null && bar.usedPct >= 80 && !r.allRecurring

  return (
    <Link href={`/analisis/${r.id}?month=${month}&year=${year}`}
      className="flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-xl transition-colors hover:bg-[var(--surface-2)] active:opacity-80"
      style={{ '--cat-bg': r.bg_color, '--cat-color': r.color } as React.CSSProperties}>
      <span className="cat-icon-bg cat-text w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0">
        {isEmoji(r.icon) ? <span className="text-sm leading-none">{r.icon}</span> : Icon ? <Icon className="w-4 h-4" aria-hidden /> : null}
      </span>
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{r.name}</span>
          <span className="text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--ink)' }}>
            {formatCLP(r.total)}
            {r.limit !== null && <span className="text-xs font-medium" style={{ color: 'var(--ink-2)' }}> de {formatCLP(r.limit)}</span>}
          </span>
        </span>

        {/* Excedida: el tramo hasta la marca es el límite; el coral, lo que sobra. */}
        {bar && <span className="relative flex h-1.5 rounded-full overflow-hidden my-1.5" style={{ background: 'var(--surface-2)' }} aria-hidden>
          {over && bar.limitPct !== null ? (
            <>
              <span className="cat-bar h-full" style={{ width: `${bar.limitPct}%` }} />
              <span className="h-full flex-1 ml-0.5" style={{ background: 'var(--coral)' }} />
            </>
          ) : (
            <span className="h-full rounded-full cat-bar"
              style={{
                width: `${bar.fillPct}%`,
                ...(near ? { background: 'var(--gold)' } : {}),
              }} />
          )}
        </span>}

        <span className="flex items-center justify-between gap-3 text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>
          {over ? (
            <>
              <span className="font-semibold" style={{ color: 'var(--coral-ink)' }}>+{formatCLP(r.total - r.limit!)}</span>
              <span>{bar!.usedPct}% del límite</span>
            </>
          ) : r.limit !== null ? (
            <>
              <span>{r.total > r.limit ? 'Todo en gastos fijos' : `Quedan ${formatCLP(r.limit - r.total)}`}</span>
              <span>{bar!.usedPct}%</span>
            </>
          ) : <span>{Math.round((r.total / Math.max(monthTotal, 1)) * 100)}% de lo gastado</span>}
        </span>
        {!over && r.note && (
          <span className="inline-block mt-1 text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums" style={{ background: 'rgba(255,194,60,0.15)', color: 'var(--gold-ink)' }}>{r.note}</span>
        )}
      </span>
    </Link>
  )
}
