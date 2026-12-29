import { formatCLP } from '@/lib/utils'
import { SPLIT_COLORS, SplitRow } from '@/components/analisis/SalarySplitCard'

/**
 * "Qué pasó con tus ingresos": la tarjeta angosta junto al héroe anual.
 * Ingresos registrados → gastado, invertido y lo que queda.
 */
export default function AnnualFlow({
  income, spent, invested, incomeMonths, expectedMonths,
}: {
  income: number
  spent: number
  invested: number
  incomeMonths: number
  expectedMonths: number
}) {
  const left = income - spent - invested
  const base = Math.max(income, spent + invested, 1)
  const spentPct = Math.round((spent / base) * 100)
  const investPct = Math.min(100 - spentPct, Math.round((invested / base) * 100))
  const leftPct = Math.max(0, 100 - spentPct - investPct)
  const keptPct = Math.round(((income - spent) / income) * 100)

  return (
    <section className="card p-5 flex flex-col min-w-0">
      <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Qué pasó con tus ingresos</h2>
      <div className="mt-4">
        <p className="text-xs mb-0.5" style={{ color: 'var(--ink-2)' }}>Ingresos de {incomeMonths} meses</p>
        <p className="text-2xl font-extrabold tabular-nums leading-tight" style={{ color: 'var(--ink)' }}>{formatCLP(income)}</p>
        <p className="text-xs mt-1 font-semibold" style={{ color: keptPct >= 0 ? 'var(--mint-ink)' : 'var(--coral-ink)' }}>
          {keptPct >= 0 ? `No gastaste el ${keptPct}%` : `Gastaste ${Math.abs(keptPct)}% más de lo que ganaste`}
        </p>
      </div>

      <div className="flex h-3 gap-0.5 rounded-full overflow-hidden mt-4" role="img"
        aria-label={`${spentPct}% gastado, ${investPct}% invertido, ${leftPct}% sin usar`}>
        {spentPct > 0 && <div style={{ width: `${spentPct}%`, background: SPLIT_COLORS.spent }} />}
        {investPct > 0 && <div style={{ width: `${investPct}%`, background: SPLIT_COLORS.invested }} />}
        {leftPct > 0 && <div style={{ width: `${leftPct}%`, background: SPLIT_COLORS.left }} />}
      </div>

      <div className="mt-4 space-y-3.5 lg:flex-1 lg:flex lg:flex-col lg:justify-between lg:space-y-0 lg:gap-3">
        <SplitRow color={SPLIT_COLORS.spent} label="Gastado" value={formatCLP(spent)} pct={spentPct} />
        <SplitRow color={SPLIT_COLORS.invested} label="Invertido" value={formatCLP(invested)} pct={investPct}>
          Aportes a acciones y dólares
        </SplitRow>
        <SplitRow color={SPLIT_COLORS.left} label={left >= 0 ? 'Queda' : 'Faltó'} value={formatCLP(Math.abs(left))}
          valueColor={left < 0 ? 'var(--coral-ink)' : undefined} pct={left >= 0 ? leftPct : null}>
          {left >= 0 ? 'Lo que no gastaste ni invertiste' : 'Gastaste e invertiste más que tus ingresos'}
        </SplitRow>
      </div>

      {incomeMonths < expectedMonths && (
        <p className="text-xs mt-4 leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          Tienes ingresos en {incomeMonths} de {expectedMonths} meses: el porcentaje real puede ser más alto.
        </p>
      )}
    </section>
  )
}
