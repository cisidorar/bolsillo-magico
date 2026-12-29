import Link from 'next/link'
import { formatCLP, isEmoji } from '@/lib/utils'
import { getCategoryIcon } from '@/lib/category-icons'

export interface YearCategory { id: string; name: string; color: string; icon: string; total: number }

/** En qué se fue el año: categorías ordenadas, con su parte del total. */
export default function YearCategories({ cats, total, monthsCount }: { cats: YearCategory[]; total: number; monthsCount: number }) {
  const max = Math.max(...cats.map(c => c.total), 1)
  const rest = total - cats.reduce((s, c) => s + c.total, 0)
  const share = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0)

  return (
    <section className="card p-4 lg:p-6 min-w-0">
      <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>En qué se fue el año</h2>
      <div className="mt-2">
        {cats.map(c => {
          const Icon = isEmoji(c.icon) ? null : getCategoryIcon(c.icon)
          return (
            <Link key={c.id} href={`/analisis/${c.id}`}
              className="flex items-center gap-3 py-2 px-2 -mx-2 min-h-[56px] rounded-xl transition-colors hover:bg-[var(--surface-2)]"
              style={{ ['--cat-color' as string]: c.color }}>
              <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 cat-text"
                style={{ background: 'color-mix(in srgb, var(--cat-color) 14%, var(--surface))' }} aria-hidden>
                {Icon ? <Icon className="w-[18px] h-[18px]" /> : <span className="text-lg">{c.icon}</span>}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{c.name}</span>
                  <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(c.total)}</span>
                </span>
                <span className="block h-1.5 rounded-full overflow-hidden mt-1.5" style={{ background: 'var(--surface-2)' }} aria-hidden>
                  <span className="block h-full rounded-full cat-bar" style={{ width: `${(c.total / max) * 100}%` }} />
                </span>
                <span className="flex justify-between gap-3 text-xs mt-1 tabular-nums" style={{ color: 'var(--ink-2)' }}>
                  <span>{formatCLP(Math.round(c.total / Math.max(monthsCount, 1)))} al mes</span>
                  <span>{share(c.total)}%</span>
                </span>
              </span>
            </Link>
          )
        })}
        {rest > 0 && (
          <p className="flex justify-between gap-3 text-sm font-semibold pt-3 pl-[52px] tabular-nums" style={{ color: 'var(--ink-2)' }}>
            <span>Otras categorías</span><span>{formatCLP(rest)}</span>
          </p>
        )}
      </div>
    </section>
  )
}
