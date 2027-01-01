'use client'

import { useEffect, useState } from 'react'
import { Check, Landmark, Pencil, Wallet } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { getGoalIcon } from '@/lib/goal-icon'
import { progressPct, amountRemaining, requiredMonthlyContribution } from '@/lib/savings-goals'
import { nextMilestone, type GoalProgress } from '@/lib/goal-progress'
import GoalContribute from '@/components/GoalContribute'
import type { SavingsGoalRow } from '@/components/SavingsGoalsManager'

// ── Una meta, para verla crecer (ene 2027) ──────────────────────────────────
// Cas: "que cada DAP se asocie a una meta… que sea satisfactorio verlo crecer".
// Total = depósitos (tono pleno) + cuentas (tono suave), en la barra y en las
// columnas por mes. El total va en formatCLP completo, como toda la app.

const monthShort = (key: string) =>
  new Date(key + '-15T12:00:00').toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')
const dayLabel = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')

export default function GoalCard({ goal: g, progress: p, today, onEdit }: {
  goal: SavingsGoalRow; progress: GoalProgress; today: string; onEdit: () => void
}) {
  // Las barras crecen desde cero al entrar (motion-reduce: aparecen listas)
  const [grown, setGrown] = useState(false)
  useEffect(() => { const t = requestAnimationFrame(() => setGrown(true)); return () => cancelAnimationFrame(t) }, [])

  const calc = { targetAmount: g.target_amount, currentAmount: p.total, targetDate: g.target_date }
  const pct = progressPct(calc)
  const done = amountRemaining(calc) === 0
  const overdue = !done && g.target_date !== null && g.target_date < today
  const perMonth = requiredMonthlyContribution(calc, today)
  const milestone = nextMilestone(p.total, g.target_amount)
  const Icon = getGoalIcon(g.icon)
  const soft = `${g.color}66`
  const scale = Math.max(g.target_amount, p.total, 1)
  const maxMonth = Math.max(...p.months.map(m => m.deposits + m.accounts), 1)
  const when = g.target_date
    ? new Date(g.target_date + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    : null
  const { contributed, interest } = p.thisMonth
  const monthName = new Date(today + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long' })
  const grow = 'transition-all duration-700 ease-out motion-reduce:transition-none'

  return (
    <article className="card p-4 lg:p-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${g.color}22` }}>
          <Icon className="w-5 h-5" style={{ color: g.color }} aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold truncate" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>{g.name}</h3>
          {when && <p className="text-xs" style={{ color: overdue ? 'var(--gold-ink)' : 'var(--ink-2)' }}>{overdue ? 'Venció en' : 'Para'} {when}</p>}
        </div>
        <button onClick={onEdit} aria-label={`Editar ${g.name}`} className="w-11 h-11 -mr-2 flex items-center justify-center rounded-xl hover:opacity-70 transition-opacity flex-shrink-0">
          <Pencil className="w-4 h-4" style={{ color: 'var(--ink-3)' }} aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-end justify-between gap-3 mt-4">
        <div className="min-w-0">
          <p className="text-[28px] lg:text-[32px] font-bold tabular-nums leading-none" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>{formatCLP(p.total)}</p>
          <p className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--ink-2)' }}>de {formatCLP(g.target_amount)}</p>
        </div>
        <p className="text-xl font-extrabold tabular-nums leading-none" style={{ color: done ? 'var(--mint-ink)' : 'var(--ink)' }}>{pct}%</p>
      </div>

      <div className="flex h-3 rounded-full overflow-hidden mt-3" role="progressbar" aria-label={`Avance de ${g.name}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ background: 'var(--surface-2)' }}>
        <div className={grow} style={{ width: grown ? `${(p.depositsValue / scale) * 100}%` : 0, background: g.color }} />
        <div className={grow} style={{ width: grown ? `${(p.accounts / scale) * 100}%` : 0, background: soft }} />
      </div>

      <div className="mt-2">
      <GoalContribute goalId={g.id} name={g.name}>
        {done ? (
          <p className="text-xs font-semibold flex items-center gap-1" style={{ color: 'var(--mint-ink)' }}>
            <Check className="w-3.5 h-3.5" aria-hidden="true" /> Meta lograda
          </p>
        ) : milestone && (
          <p className="text-xs tabular-nums leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            Te {milestone.missing === 1 ? 'falta' : 'faltan'} <b style={{ color: 'var(--ink)' }}>{formatCLP(milestone.missing)}</b> para {milestone.pct === 100 ? 'cumplirla' : `llegar al ${milestone.pct}%`}
            {perMonth !== null && !overdue && <span className="block">{formatCLP(perMonth)} al mes para llegar a tiempo</span>}
          </p>
        )}
      </GoalContribute>
      </div>

      {p.months.length >= 2 && (
        <div className="mt-4">
          <p className="text-xs font-bold" style={{ color: 'var(--ink)' }}>Cómo ha crecido</p>
          <ol className="flex items-end gap-2 mt-2">
            {p.months.map((m, i) => {
              const total = m.deposits + m.accounts
              const last = i === p.months.length - 1
              return (
                <li key={m.key} className="flex-1 min-w-0 flex flex-col items-center">
                  <span className="text-[9px] whitespace-nowrap tabular-nums mb-1" style={{ color: last ? 'var(--ink)' : 'var(--ink-2)', fontWeight: last ? 800 : 500 }}>{formatCLP(total)}</span>
                  <span className="w-full flex flex-col justify-end h-24" aria-hidden="true">
                    <span className={`block rounded-t-lg ${grow}`} style={{ height: grown ? `${(m.accounts / maxMonth) * 100}%` : 0, background: soft }} />
                    <span className={`block ${m.accounts > 0 ? '' : 'rounded-t-lg'} ${grow}`} style={{ height: grown ? `${(m.deposits / maxMonth) * 100}%` : 0, background: g.color }} />
                  </span>
                  <span className="text-[11px] mt-1 capitalize" style={{ color: last ? 'var(--ink)' : 'var(--ink-2)', fontWeight: last ? 700 : 500 }}>{monthShort(m.key)}</span>
                </li>
              )
            })}
          </ol>
          {p.accounts > 0 && p.depositsValue > 0 && (
            <p className="text-xs mt-2 flex flex-wrap gap-x-4 gap-y-1" style={{ color: 'var(--ink-2)' }}>
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: g.color }} aria-hidden="true" />Depósitos</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: soft }} aria-hidden="true" />Cuentas, desde que las asignaste</span>
            </p>
          )}
        </div>
      )}

      {p.total > 0 && (contributed !== 0 || interest > 0) && (
        <p className="text-xs mt-3 tabular-nums leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          En {monthName}:{' '}
          {contributed !== 0 && <>{contributed > 0 ? 'pusiste' : 'sacaste'} <b style={{ color: 'var(--ink)' }}>{formatCLP(Math.abs(contributed))}</b>{interest > 0 && ' y '}</>}
          {interest > 0 && <>ganaste <b style={{ color: 'var(--mint-ink)' }}>{formatCLP(interest)}</b> de intereses</>}
          {p.interestTotal > interest && <>. En total, tus depósitos llevan <b style={{ color: 'var(--mint-ink)' }}>{formatCLP(p.interestTotal)}</b> ganados</>}.
        </p>
      )}

      {p.total > 0 ? (
        <ul className="mt-3">
          {p.deposits.map(d => (
            <li key={d.id} className="flex items-center gap-3 py-2">
              <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: g.color }}>
                <Landmark className="w-4 h-4 text-white" aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{d.bank}</span>
                <span className="block text-xs" style={{ color: 'var(--ink-2)' }}>{d.maturity_date < today ? 'Venció' : 'Vence'} el {dayLabel(d.maturity_date)}</span>
              </span>
              <span className="text-right flex-shrink-0 tabular-nums">
                <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{formatCLP(d.value)}</span>
                {d.earned > 0 && <span className="block text-xs font-semibold" style={{ color: 'var(--mint-ink)' }}>+{formatCLP(d.earned)}</span>}
              </span>
            </li>
          ))}
          {p.accounts > 0 && (
            <li className="flex items-center gap-3 py-2">
              <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: soft }}>
                <Wallet className="w-4 h-4" style={{ color: 'var(--ink)' }} aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0 text-sm font-semibold" style={{ color: 'var(--ink)' }}>En tus cuentas</span>
              <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(p.accounts)}</span>
            </li>
          )}
        </ul>
      ) : (
        <p className="text-xs mt-2 leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          Aún no tiene plata. Haz tu primer aporte o asígnale un depósito a plazo.
        </p>
      )}
    </article>
  )
}
