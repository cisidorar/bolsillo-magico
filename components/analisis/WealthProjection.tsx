import { formatCLP } from '@/lib/utils'
import type { WealthProjectionTable } from '@/lib/wealth-projection'
import { SPLIT_COLORS } from './SalarySplitCard'

/** Proyección a interés compuesto: primero la frase, después la tabla completa. */
export default function WealthProjection({ table }: { table: WealthProjectionTable }) {
  const ref = table.scenarios.find(s => s.annualReturnPct === 7) ?? table.scenarios[0]
  const far = ref.values[ref.values.length - 1]
  const own = table.totalContributedAtLongestHorizon
  const interest = Math.max(0, far.futureValue - own)
  const ownPct = far.futureValue > 0 ? Math.min(100, Math.max(0, (own / far.futureValue) * 100)) : 0

  return (
    <section className="card p-4 lg:p-6">
      <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Si mantienes el ritmo</h2>
      <p className="text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>
        Desde {formatCLP(table.principal)} netos hoy, aportando {formatCLP(table.monthlyContribution)} cada mes
      </p>
      <div className="grid gap-6 mt-4 lg:grid-cols-2 lg:gap-10 lg:items-center">
        <div className="min-w-0">
          <p className="text-3xl font-extrabold tabular-nums leading-none" style={{ color: 'var(--ink)' }}>{formatCLP(far.futureValue)}</p>
          <p className="text-xs mt-1.5" style={{ color: 'var(--ink-2)' }}>en {far.years} años, con un retorno de {ref.annualReturnPct}% anual</p>
          <div className="flex h-3 gap-0.5 rounded-full overflow-hidden mt-4" aria-hidden>
            <div style={{ width: `${ownPct}%`, background: SPLIT_COLORS.spent }} />
            <div className="flex-1" style={{ background: SPLIT_COLORS.invested }} />
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 mt-3">
            {[['Lo que pones tú', own, SPLIT_COLORS.spent], ['Interés compuesto', interest, SPLIT_COLORS.invested]].map(([label, v, color]) => (
              <div key={label as string}>
                <dt className="text-xs flex items-center gap-1.5" style={{ color: 'var(--ink-2)' }}>
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: color as string }} aria-hidden />{label}
                </dt>
                <dd className="text-sm font-bold tabular-nums mt-0.5" style={{ color: 'var(--ink)' }}>{formatCLP(v as number)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0 overflow-x-auto">
        <table className="w-full text-[11px] sm:text-xs lg:text-sm tabular-nums">
          <thead>
            <tr style={{ color: 'var(--ink-2)' }}>
              <th scope="col" className="text-left text-xs font-semibold pb-2 pl-1.5 sm:pl-2">Retorno</th>
              {ref.values.map(v => <th key={v.years} scope="col" className="text-right text-xs font-semibold pb-2 pr-1.5 sm:pr-2">{v.years} {v.years === 1 ? 'año' : 'años'}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.scenarios.map(s => (
              <tr key={s.annualReturnPct} style={{ color: 'var(--ink)', background: s === ref ? 'var(--primary-soft)' : undefined }}>
                <th scope="row" className="text-left font-semibold py-3 pl-1.5 sm:pl-2 rounded-l-xl">{s.annualReturnPct}%</th>
                {s.values.map((v, i) => (
                  <td key={v.years} className={`text-right font-bold py-3 pl-1.5 pr-1.5 sm:pr-2 whitespace-nowrap ${i === s.values.length - 1 ? 'rounded-r-xl' : ''}`}>{formatCLP(v.futureValue)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
      <p className="text-xs mt-4" style={{ color: 'var(--ink-2)' }}>Cálculo simplificado: retorno real constante, sin impuestos ni alzas y bajas del mercado.</p>
    </section>
  )
}
