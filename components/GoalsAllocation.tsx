import Link from 'next/link'
import { formatCLP } from '@/lib/utils'
import { getGoalIcon } from '@/lib/goal-icon'
import { progressPct } from '@/lib/savings-goals'
import type { GoalAllocation } from '@/lib/goal-allocation'
import type { GoalCardRow } from '@/components/SavingsGoalsCard'

// ── Para qué es tu ahorro (ene 2027) ────────────────────────────────────────
// Reparte el ahorro en pesos entre las metas y lo que no tiene destino. Vive en
// /inversiones?view=ahorro (resumen) y en Patrimonio (`detailed`: una fila por
// meta con su avance, porque ahí no están las tarjetas de metas debajo).

interface Props {
  allocation: GoalAllocation
  goals: GoalCardRow[]
  detailed?: boolean
  /** Dónde se administran las metas; sin esto no se dibuja el enlace. */
  manageHref?: string
}

export default function GoalsAllocation({ allocation: a, goals, detailed = false, manageHref }: Props) {
  if (goals.length === 0) return null
  const over = a.unassigned < 0
  const base = Math.max(a.own, a.assigned, 1)

  const stats = [
    { label: 'Ahorro tuyo', value: a.own, color: 'var(--ink)' },
    { label: 'En metas', value: a.assigned, color: 'var(--ink)' },
    { label: over ? 'Te falta' : 'Sin asignar', value: Math.abs(a.unassigned), color: over ? 'var(--gold-ink)' : 'var(--ink)' },
  ]

  return (
    <section className="card p-4 lg:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>Para qué es tu ahorro</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>Cuentas y depósitos en pesos, repartidos en tus metas</p>
        </div>
        {manageHref && (
          <Link href={manageHref} className="inline-flex items-center justify-end min-h-[44px] min-w-[44px] -my-3 text-sm font-semibold hover:opacity-75 transition-opacity flex-shrink-0"
            style={{ color: 'var(--primary-text)' }}>Ver metas</Link>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-3 lg:flex lg:gap-10 mt-4">
        {stats.map(s => (
          <div key={s.label}>
            <dt className="text-xs" style={{ color: 'var(--ink-2)' }}>{s.label}</dt>
            <dd className="text-sm lg:text-lg font-extrabold tabular-nums whitespace-nowrap" style={{ color: s.color }}>{formatCLP(s.value)}</dd>
          </div>
        ))}
      </dl>

      <div className="flex gap-0.5 h-3 rounded-full overflow-hidden mt-4" aria-hidden="true" style={{ background: 'var(--surface-2)' }}>
        {goals.filter(g => g.current_amount > 0).map(g => (
          <div key={g.id} style={{ width: `${(g.current_amount / base) * 100}%`, background: g.color }} />
        ))}
      </div>

      {detailed ? (
        <ul className="mt-3">
          {goals.map(g => {
            const pct = progressPct({ targetAmount: g.target_amount, currentAmount: g.current_amount, targetDate: g.target_date })
            const Icon = getGoalIcon(g.icon)
            return (
              <li key={g.id} className="flex items-center gap-3 py-2">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${g.color}22` }}>
                  <Icon className="w-4 h-4" style={{ color: g.color }} aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{g.name}</span>
                  <span className="block text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>{pct}% de {formatCLP(g.target_amount)}</span>
                </span>
                <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(g.current_amount)}</span>
              </li>
            )
          })}
        </ul>
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5">
          {goals.map(g => (
            <li key={g.id} className="inline-flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-2)' }}>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: g.color }} aria-hidden="true" />{g.name}
            </li>
          ))}
        </ul>
      )}

      {over && (
        <p className="text-xs mt-3 leading-relaxed" style={{ color: 'var(--gold-ink)' }}>
          Tus metas suman más plata de la que tienes ahorrada. Ajusta lo juntado en alguna.
        </p>
      )}
      {a.guarantee > 0 && (
        <p className="text-xs mt-3 tabular-nums" style={{ color: 'var(--ink-3)' }}>
          Sin contar {formatCLP(a.guarantee)} de garantía del arriendo, que tendrás que devolver.
        </p>
      )}
    </section>
  )
}
