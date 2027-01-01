import Link from 'next/link'
import { Check } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { getGoalIcon } from '@/lib/goal-icon'
import { progressPct, amountRemaining, requiredMonthlyContribution } from '@/lib/savings-goals'
import GoalContribute from '@/components/GoalContribute'

// ── Metas en Inicio (ene 2027) ──────────────────────────────────────────────
// Cas: "que pudiera ver en alguna parte cómo va la meta para la mudanza".
// Avance, cuánto falta y cuánto aportar al mes, con "Aportar" ahí mismo.
// Crear, editar o borrar metas vive en Ahorro (SavingsGoalsManager); en cuentas
// sin el módulo Ahorro, en /presupuesto — por eso el destino llega por prop.

export interface GoalCardRow {
  id: string
  name: string
  target_amount: number
  /** Total de la meta: cuentas + depósitos (withGoalTotals). */
  current_amount: number
  target_date: string | null
  icon: string | null
  color: string
}

export default function SavingsGoalsCard({ goals, today, manageHref }: { goals: GoalCardRow[]; today: string; manageHref: string }) {
  if (goals.length === 0) return null

  return (
    <div className="card-flat p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Tus metas</h2>
        <Link href={manageHref} className="text-xs font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3 hover:opacity-70 transition-opacity" style={{ color: 'var(--primary-text)' }}>Ver todo</Link>
      </div>

      <div className="space-y-5">
        {goals.map(g => {
          const calc = { targetAmount: g.target_amount, currentAmount: g.current_amount, targetDate: g.target_date }
          const pct = progressPct(calc)
          const remaining = amountRemaining(calc)
          const perMonth = requiredMonthlyContribution(calc, today)
          const done = remaining === 0
          const overdue = !done && g.target_date !== null && g.target_date < today
          const Icon = getGoalIcon(g.icon)
          const when = g.target_date
            ? new Date(g.target_date + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
            : null

          return (
            <div key={g.id}>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${g.color}22` }}>
                  <Icon className="w-4 h-4" style={{ color: g.color }} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate leading-tight" style={{ color: 'var(--ink)' }}>{g.name}</p>
                  {when && <p className="text-xs mt-0.5" style={{ color: overdue ? 'var(--gold-ink)' : 'var(--ink-3)' }}>{overdue ? 'Venció en' : 'Para'} {when}</p>}
                </div>
                <p className="text-lg font-extrabold tabular-nums flex-shrink-0" style={{ color: done ? 'var(--mint-ink)' : 'var(--ink)' }}>{pct}%</p>
              </div>

              <div className="h-2 rounded-full overflow-hidden mt-2.5" role="progressbar" aria-label={`Avance de ${g.name}`}
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ background: 'var(--surface-2)' }}>
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: done ? 'var(--mint)' : g.color }} />
              </div>

              <p className="text-xs mt-2 tabular-nums" style={{ color: 'var(--ink-2)' }}>
                <b style={{ color: 'var(--ink)' }}>{formatCLP(g.current_amount)}</b> de {formatCLP(g.target_amount)}
              </p>

              {done ? (
                <p className="text-xs font-semibold mt-1 flex items-center gap-1" style={{ color: 'var(--mint-ink)' }}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" /> Meta lograda
                </p>
              ) : (
                <GoalContribute goalId={g.id} name={g.name}>
                  <p className="text-xs tabular-nums" style={{ color: 'var(--ink-3)' }}>
                    Faltan {formatCLP(remaining)}
                    {perMonth !== null && !overdue && <> · {formatCLP(perMonth)} al mes</>}
                  </p>
                </GoalContribute>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
