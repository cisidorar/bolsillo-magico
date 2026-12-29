import Link from 'next/link'
import { formatCLP } from '@/lib/utils'
import type { YearCategory } from './YearCategories'

export interface YearTableRow { month: number; name: string; short: string; total: number; byCategory: Record<string, number> }

/** Tope de 55%: con más azul el monto deja de leerse en modo oscuro. */
const tint = (ratio: number) => `color-mix(in srgb, var(--primary) ${Math.round(8 + ratio * 47)}%, var(--surface))`

/**
 * Mes × categoría. El tono compara cada monto con el mes más alto de su propia
 * columna; los meses raros van escritos ("3× lo habitual"), no solo pintados.
 */
export default function YearTable({ year, rows, cats, spikes }: {
  year: number
  rows: YearTableRow[]
  cats: YearCategory[]
  spikes: Record<string, { monthNum: number; multiple: number }>
}) {
  const colMax = Object.fromEntries(cats.map(c => [c.id, Math.max(...rows.map(r => r.byCategory[c.id] ?? 0), 1)]))
  const otherOf = (r: YearTableRow) => r.total - cats.reduce((s, c) => s + (r.byCategory[c.id] ?? 0), 0)
  const hasOther = rows.some(r => otherOf(r) > 0)
  const th = 'px-2 pb-2 text-xs font-semibold text-right align-bottom'

  return (
    <section className="card p-4 lg:p-6 min-w-0">
      <div className="flex items-end justify-between gap-x-6 gap-y-2 flex-wrap mb-4">
        <div>
          <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Mes a mes por categoría</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>El tono compara cada monto con el mes más alto de esa categoría</p>
        </div>
        <div className="flex items-center gap-1 text-xs" style={{ color: 'var(--ink-2)' }} aria-hidden>
          <span className="mr-1">Menos</span>
          {[0, 0.33, 0.66, 1].map(r => <span key={r} className="w-5 h-3.5 rounded" style={{ background: tint(r) }} />)}
          <span className="ml-1">Más</span>
        </div>
      </div>

      <div className="overflow-x-auto -mx-4 px-4 lg:mx-0 lg:px-0" tabIndex={0} role="region" aria-label={`Gasto de ${year} por mes y categoría`}>
        <table className="w-full border-separate" style={{ borderSpacing: '2px' }}>
          <thead>
            <tr style={{ color: 'var(--ink-2)' }}>
              <th scope="col" className="sticky left-0 z-10 px-2 pb-2 text-xs font-semibold text-left align-bottom" style={{ background: 'var(--surface)' }}>Mes</th>
              {cats.map(c => <th key={c.id} scope="col" className={`${th} min-w-[104px]`}>{c.name}</th>)}
              {hasOther && <th scope="col" className={`${th} min-w-[88px]`}>Otras</th>}
              <th scope="col" className={`${th} min-w-[96px]`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.month}>
                <th scope="row" className="sticky left-0 z-10 text-left" style={{ background: 'var(--surface)' }}>
                  <Link href={`/analisis?month=${r.month}&year=${year}`} className="flex items-center min-h-[44px] px-2 rounded-lg text-sm font-semibold transition-colors hover:bg-[var(--surface-2)]" style={{ color: 'var(--ink)' }}>
                    <span className="lg:hidden">{r.short}</span><span className="hidden lg:inline">{r.name}</span>
                  </Link>
                </th>
                {cats.map(c => {
                  const val = r.byCategory[c.id] ?? 0
                  const spike = spikes[c.id]?.monthNum === r.month ? spikes[c.id].multiple : null
                  return (
                    <td key={c.id} className="p-0">
                      {val > 0 ? (
                        <Link href={`/analisis/${c.id}?month=${r.month}&year=${year}`}
                          className="flex flex-col items-end justify-center min-h-[44px] px-2 rounded-lg text-xs font-semibold tabular-nums transition-opacity hover:opacity-80"
                          style={{ background: tint(val / colMax[c.id]), color: 'var(--ink)' }}>
                          {formatCLP(val)}
                          {spike !== null && <span className="text-[11px] whitespace-nowrap">{spike}× lo habitual</span>}
                        </Link>
                      ) : (
                        <span className="flex items-center justify-end min-h-[44px] px-2 text-xs" style={{ color: 'var(--ink-3)' }}>—</span>
                      )}
                    </td>
                  )
                })}
                {hasOther && (
                  <td className="px-2 text-right text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{otherOf(r) > 0 ? formatCLP(otherOf(r)) : '—'}</td>
                )}
                <td className="px-2 text-right text-sm font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--ink)' }}>{formatCLP(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
