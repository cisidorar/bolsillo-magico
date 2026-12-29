import type { ReactNode } from 'react'
import { formatCLP } from '@/lib/utils'

/** Rampa de un solo azul: el reparto no es una alerta, así que no usa coral ni mint. */
export const SPLIT_COLORS = {
  spent: 'var(--primary)',
  invested: 'color-mix(in srgb, var(--primary) 55%, var(--surface))',
  left: 'color-mix(in srgb, var(--primary) 24%, var(--surface))',
} as const

/** Misma rampa para los tipos de activo de Patrimonio (tarjeta y detalle). */
export const ASSET_COLORS = {
  stocks_clp: 'var(--primary)',
  deposits_clp: 'color-mix(in srgb, var(--primary) 66%, var(--surface))',
  savings_clp: 'color-mix(in srgb, var(--primary) 42%, var(--surface))',
  usd_clp: 'color-mix(in srgb, var(--primary) 22%, var(--surface))',
} as const

interface Props {
  incomeLabel: string        // "Sueldo de noviembre"
  incomeSlot: ReactNode      // editor del sueldo
  goalSlot: ReactNode        // editor de la meta de aporte
  income: number
  spent: number
  invested: number
  /** Lo que queda en la cuenta; null si no hay sueldo registrado. */
  liquid: number | null
  delta: number | null
  prevLabel: string
  goalNote: { text: string; met: boolean } | null
}

/** "Cómo se repartió tu sueldo": sueldo del mes anterior → gastado, invertido, líquido. */
export default function SalarySplitCard({
  incomeLabel, incomeSlot, goalSlot, income, spent, invested, liquid, delta, prevLabel, goalNote,
}: Props) {
  const base = Math.max(income, spent + invested, 1)
  const spentPct = Math.round((spent / base) * 100)
  const investPct = Math.min(100 - spentPct, Math.round((invested / base) * 100))
  const leftPct = income > 0 ? Math.max(0, 100 - spentPct - investPct) : 0

  return (
    <section className="card p-5 flex flex-col min-w-0">
      <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Cómo se repartió tu sueldo</h2>

      <div className="mt-4">
        <p className="text-xs mb-0.5" style={{ color: 'var(--ink-2)' }}>{incomeLabel}</p>
        {incomeSlot}
      </div>

      <div className="flex h-3 gap-0.5 rounded-full overflow-hidden mt-4" role="img"
        aria-label={`${spentPct}% gastado, ${investPct}% invertido${income > 0 ? `, ${leftPct}% líquido` : ''}`}>
        {spentPct > 0 && <div style={{ width: `${spentPct}%`, background: SPLIT_COLORS.spent }} />}
        {investPct > 0 && <div style={{ width: `${investPct}%`, background: SPLIT_COLORS.invested }} />}
        {leftPct > 0 && <div style={{ width: `${leftPct}%`, background: SPLIT_COLORS.left }} />}
      </div>

      <div className="mt-4 space-y-3.5 lg:flex-1 lg:flex lg:flex-col lg:justify-between lg:space-y-0 lg:gap-3">
        <SplitRow color={SPLIT_COLORS.spent} label="Gastado" value={formatCLP(spent)} pct={income > 0 ? spentPct : null}>
          {delta !== null && (
            <span style={{ color: delta < 0 ? 'var(--mint-ink)' : 'var(--ink-2)' }}>
              {delta === 0 ? `Igual que en ${prevLabel}` : `${Math.abs(delta)}% ${delta > 0 ? 'más' : 'menos'} que en ${prevLabel}`}
            </span>
          )}
        </SplitRow>
        <SplitRow color={SPLIT_COLORS.invested} label="Invertido" value={formatCLP(invested)} pct={income > 0 ? investPct : null}>
          {goalNote && <span style={{ color: goalNote.met ? 'var(--mint-ink)' : 'var(--ink-2)' }}>{goalNote.text}</span>}
          {goalSlot}
        </SplitRow>
        <SplitRow color={SPLIT_COLORS.left} label="Líquido"
          value={liquid === null ? '—' : `${liquid < 0 ? '−' : ''}${formatCLP(Math.abs(liquid))}`}
          valueColor={liquid !== null && liquid < 0 ? 'var(--coral-ink)' : undefined}
          pct={liquid !== null && liquid >= 0 ? leftPct : null}>
          <span>{liquid === null ? 'Registra el sueldo para calcularlo' : liquid < 0 ? 'Gastaste e invertiste más que tu sueldo' : 'Lo que queda en tu cuenta'}</span>
        </SplitRow>
      </div>
    </section>
  )
}

export function SplitRow({ color, label, value, valueColor, pct, children }: {
  color: string; label: string; value: string; valueColor?: string; pct: number | null; children?: ReactNode
}) {
  return (
    <div className="flex gap-2.5">
      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-[5px]" style={{ background: color }} aria-hidden />
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3 text-sm" style={{ color: 'var(--ink-2)' }}>
          <p className="font-semibold">{label}</p>
          {pct !== null && <p className="font-semibold tabular-nums">{pct}%</p>}
        </div>
        <p className="text-xl font-extrabold tabular-nums leading-tight" style={{ color: valueColor ?? 'var(--ink)' }}>{value}</p>
        {children && <div className="text-xs mt-0.5 flex items-center flex-wrap gap-x-2" style={{ color: 'var(--ink-2)' }}>{children}</div>}
      </div>
    </div>
  )
}
