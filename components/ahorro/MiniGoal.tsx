'use client'

import { useRef } from 'react'
import { Check } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { progressPct, amountRemaining, requiredMonthlyContribution } from '@/lib/savings-goals'
import GoalContribute from '@/components/GoalContribute'
import type { GoalCardRow } from '@/components/SavingsGoalsCard'
import GoalPocket, { type PocketHandle } from './GoalPocket'
import { usePocketMoments } from './usePocketMoments'
import { useRollingNumber } from './useRollingNumber'

/** Una meta en Inicio: el bolsillo en chico, con sus monedas y estrellas. */
export default function MiniGoal({ goal: g, today }: { goal: GoalCardRow; today: string }) {
  const calc = { targetAmount: g.target_amount, currentAmount: g.current_amount, targetDate: g.target_date }
  const pct = progressPct(calc)
  const remaining = amountRemaining(calc)
  const perMonth = requiredMonthlyContribution(calc, today)
  const done = remaining === 0
  const overdue = !done && g.target_date !== null && g.target_date < today
  const when = g.target_date
    ? new Date(g.target_date + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    : null

  const pocket = useRef<PocketHandle>(null)
  const state = {
    deposits: Math.min(1, g.current_amount / Math.max(g.target_amount, 1)), accounts: 0,
    ghost: null, color: g.color, bubbles: false,
  }
  const [reached] = usePocketMoments(pocket, g.current_amount, g.target_amount, state)
  const amount = useRollingNumber(g.current_amount)
  const rollingPct = useRollingNumber(pct)

  return (
    <div className="relative">
      <div className="flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate leading-tight" style={{ color: 'var(--ink)' }}>{g.name}</p>
          {when && <p className="text-xs mt-0.5" style={{ color: overdue ? 'var(--gold-ink)' : 'var(--ink-3)' }}>{overdue ? 'Venció en' : 'Para'} {when}</p>}
        </div>
        <p className="text-lg font-extrabold tabular-nums flex-shrink-0" style={{ color: done ? 'var(--mint-ink)' : 'var(--ink)' }}>{rollingPct}%</p>
      </div>

      <div className="flex items-center gap-4">
        <GoalPocket ref={pocket} state={state} pct={pct} name={g.name} compact />
        <div className="flex-1 min-w-0 pt-4">
          <p className="text-xl font-bold tabular-nums leading-none" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>{formatCLP(amount)}</p>
          <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--ink-2)' }}>de {formatCLP(g.target_amount)}</p>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">{reached ? (reached === 100 ? `Cumpliste ${g.name}` : `Llegaste al ${reached}% de ${g.name}`) : ''}</p>
      {reached !== null && (
        <p key={reached} className="lp-pop text-sm font-semibold mt-2" aria-hidden="true" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--mint-ink)' }}>
          {reached === 100 ? '¡Lo lograste!' : `¡Llegaste al ${reached}%!`}
        </p>
      )}

      {done ? reached !== 100 && (
        <p className="text-xs font-semibold mt-2 flex items-center gap-1" style={{ color: 'var(--mint-ink)' }}>
          <Check className="w-3.5 h-3.5" aria-hidden="true" /> Meta lograda
        </p>
      ) : (
        <GoalContribute goalId={g.id} name={g.name}>
          <p className="text-xs tabular-nums" style={{ color: 'var(--ink-3)' }}>
            Faltan {formatCLP(remaining)}
            {perMonth !== null && !overdue && <span className="block">{formatCLP(perMonth)} al mes</span>}
          </p>
        </GoalContribute>
      )}
    </div>
  )
}
