'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Landmark, Pencil, Play, Wallet } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { getGoalIcon } from '@/lib/goal-icon'
import { progressPct, amountRemaining, requiredMonthlyContribution } from '@/lib/savings-goals'
import { nextMilestone, type GoalProgress } from '@/lib/goal-progress'
import { coinCount, contributionSuggestions, crossedMilestone } from '@/lib/pocket-level'
import GoalPocket, { type PocketHandle } from '@/components/ahorro/GoalPocket'
import { useRollingNumber } from '@/components/ahorro/useRollingNumber'
import GoalContribute from '@/components/GoalContribute'
import type { SavingsGoalRow } from '@/components/SavingsGoalsManager'

// ── Una meta, para verla crecer (ene 2027) ──────────────────────────────────
// Cas: "que cada DAP se asocie a una meta… que sea satisfactorio verlo crecer".
// La meta es el bolsillo del logo: se llena por área con depósitos (tono pleno)
// y cuentas (tono suave), caen monedas al aportar, el monto que se escribe se ve
// antes de guardarlo y cada mes se toca para ver cómo estaba. Los números son
// siempre los reales: lo que se mueve es el dibujo.

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect
const monthLong = (key: string) => new Date(key + '-15T12:00:00').toLocaleDateString('es-CL', { month: 'long' })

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

  const pocket = useRef<PocketHandle>(null)
  const [draft, setDraft] = useState(0)
  const [at, setAt] = useState<number | null>(null)          // mes que se está mirando; null = hoy
  const [playing, setPlaying] = useState(false)
  const [reached, setReached] = useState<number | null>(null)
  // Aporte ya guardado que la página aún no trae: vale solo mientras `accounts` siga igual
  const [pendingAdd, setPendingAdd] = useState<{ base: number; amount: number } | null>(null)
  const added = pendingAdd && pendingAdd.base === p.accounts ? pendingAdd.amount : 0
  const accounts = p.accounts + added
  const total = p.total + added
  const months = p.months.map((m, i) => i === p.months.length - 1 ? { ...m, accounts: m.accounts + added } : m)

  const calc = { targetAmount: g.target_amount, currentAmount: total, targetDate: g.target_date }
  const pct = progressPct(calc)
  const remaining = amountRemaining(calc)
  const done = remaining === 0
  const overdue = !done && g.target_date !== null && g.target_date < today
  const perMonth = requiredMonthlyContribution(calc, today)
  const milestone = nextMilestone(total, g.target_amount)
  const Icon = getGoalIcon(g.icon)
  const soft = `${g.color}73`
  const maxMonth = Math.max(...months.map(m => m.deposits + m.accounts), 1)

  const past = at !== null && at < months.length - 1 ? months[at] : null
  const seen = past ?? { deposits: p.depositsValue, accounts }
  const seenTotal = seen.deposits + seen.accounts
  const seenPct = progressPct({ ...calc, currentAmount: seenTotal })
  const rolling = useRollingNumber(seenTotal, playing ? 500 : 1100)
  const rollingPct = useRollingNumber(seenPct, playing ? 500 : 1100)
  const target = Math.max(g.target_amount, 1)
  const depFraction = Math.min(1, seen.deposits / target)
  const after = { ...calc, currentAmount: total + draft }
  const afterMonth = requiredMonthlyContribution(after, today)
  const pocketState = {
    deposits: depFraction, accounts: Math.min(1 - depFraction, seen.accounts / target),
    ghost: draft > 0 && !past ? Math.min(1, (total + draft) / target) : null,
    color: g.color, bubbles: p.interestToday > 0,
  }

  // Si el total sube (un aporte, un depósito asignado, intereses) caen monedas,
  // y al cruzar un cuarto de la meta salen estrellas del bolsillo.
  const lastTotal = useRef(total)
  const party = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useBeforePaint(() => {
    const before = lastTotal.current
    if (before === total) return
    lastTotal.current = total
    clearTimeout(party.current)
    if (total < before) { setReached(null); return }
    if (!past) pocket.current?.drop(pocketState, coinCount(total - before))
    const hit = crossedMilestone(before, total, g.target_amount)
    setReached(hit)
    if (hit) party.current = setTimeout(() => pocket.current?.celebrate(hit === 100), 1300)
  })
  useEffect(() => () => clearTimeout(party.current), [])

  // "Ver cómo creció": recorre los meses hasta hoy
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => {
      const next = (at ?? 0) + 1
      if (next >= months.length - 1) { setAt(null); setPlaying(false) } else setAt(next)
    }, 950)
    return () => clearTimeout(t)
  }, [playing, at, months.length])

  const when = g.target_date
    ? new Date(g.target_date + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
    : null
  const contributed = p.thisMonth.contributed + added
  const { interest } = p.thisMonth
  const monthName = new Date(today + 'T12:00:00').toLocaleDateString('es-CL', { month: 'long' })
  const grow = 'transition-all duration-700 ease-out motion-reduce:transition-none'

  return (
    <article className="card relative overflow-hidden p-4 lg:p-6">
      <div className="relative flex items-center gap-3">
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

      <div className="relative flex items-end justify-between gap-3 mt-4">
        <div className="min-w-0">
          <p className="text-[32px] lg:text-[40px] font-bold tabular-nums leading-none" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>{formatCLP(rolling)}</p>
          <p className="text-xs mt-1.5 tabular-nums" style={{ color: 'var(--ink-2)' }}>
            {past ? `al cierre de ${monthLong(past.key)}` : `de ${formatCLP(g.target_amount)}`}
          </p>
        </div>
        <p className="text-[28px] lg:text-[32px] font-bold tabular-nums leading-none" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: done && !past ? 'var(--mint-ink)' : 'var(--ink)' }}>{rollingPct}%</p>
      </div>

      <GoalPocket ref={pocket} state={pocketState} pct={seenPct} name={g.name}
        hint={total === 0 ? 'Tu primer aporte cae aquí' : undefined} />

      <div className="relative mt-5">
      <p className="sr-only" aria-live="polite">{reached ? (reached === 100 ? `Cumpliste ${g.name}` : `Llegaste al ${reached}% de ${g.name}`) : ''}</p>
      {reached !== null && (
        <p key={reached} className="lp-pop text-xl font-semibold mb-2" aria-hidden="true" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--mint-ink)' }}>
          {reached === 100 ? '¡Lo lograste!' : `¡Llegaste al ${reached}%!`}
        </p>
      )}
      <GoalContribute goalId={g.id} name={g.name}
        suggestions={done ? undefined : contributionSuggestions(remaining, overdue ? null : perMonth, milestone)}
        onDraft={n => { setDraft(n); if (n > 0) { setPlaying(false); setAt(null); setReached(null) } }}
        onPeek={setDraft}
        onAdded={n => { setAt(null); setPlaying(false); setPendingAdd({ base: p.accounts, amount: n }) }}
        onUndone={() => setPendingAdd(null)}
        preview={draft > 0 && (
          <p className="text-sm mt-2.5 tabular-nums leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            {amountRemaining(after) === 0
              ? <b style={{ color: 'var(--ink)' }}>Con esto la cumples.</b>
              : <>Quedarías en <b style={{ color: 'var(--ink)' }}>{progressPct(after)}%</b>{afterMonth !== null && !overdue && <>, con una cuota de {formatCLP(afterMonth)} al mes</>}.</>}
          </p>
        )}>
        {done ? reached !== 100 && (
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

      {months.length >= 2 && (
        <div className="relative mt-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Cómo ha crecido</p>
            <button type="button" disabled={playing} onClick={() => { setReached(null); setAt(0); setPlaying(true) }}
              className="inline-flex items-center gap-1.5 min-h-[44px] pl-3 text-xs font-bold disabled:opacity-50" style={{ color: 'var(--primary-text)' }}>
              <Play className="w-3.5 h-3.5" aria-hidden="true" /> Ver crecer
            </button>
          </div>
          <ol className="flex items-end gap-2 mt-1">
            {months.map((m, i) => {
              const total = m.deposits + m.accounts
              const last = i === months.length - 1
              const on = at === null ? last : at === i
              return (
                <li key={m.key} className="flex-1 min-w-0">
                  <button type="button" aria-pressed={on} aria-label={`${monthLong(m.key)}: ${formatCLP(total)}`}
                    onClick={() => { setPlaying(false); setReached(null); setAt(last ? null : i) }}
                    className="group w-full flex flex-col items-center rounded-lg transition-transform duration-200 active:scale-[.97]">
                  <span className="text-[9px] whitespace-nowrap tabular-nums mb-1" style={{ color: on ? 'var(--ink)' : 'var(--ink-2)', fontWeight: on ? 800 : 500 }}>{formatCLP(total)}</span>
                  <span className={`w-full flex flex-col justify-end h-24 transition-opacity duration-200 ${on ? '' : 'opacity-50 group-hover:opacity-80'}`} aria-hidden="true">
                    <span className={`block rounded-t-lg ${grow}`} style={{ height: grown ? `${(m.accounts / maxMonth) * 100}%` : 0, background: soft }} />
                    <span className={`block ${m.accounts > 0 ? '' : 'rounded-t-lg'} ${grow}`} style={{ height: grown ? `${(m.deposits / maxMonth) * 100}%` : 0, background: g.color }} />
                  </span>
                  <span className="text-[11px] mt-1 capitalize" style={{ color: on ? 'var(--ink)' : 'var(--ink-2)', fontWeight: on ? 700 : 500 }}>{monthShort(m.key)}</span>
                  </button>
                </li>
              )
            })}
          </ol>
          {accounts > 0 && p.depositsValue > 0 && (
            <p className="text-xs mt-2 flex flex-wrap gap-x-4 gap-y-1" style={{ color: 'var(--ink-2)' }}>
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: g.color }} aria-hidden="true" />Depósitos</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: soft }} aria-hidden="true" />Cuentas, desde que las asignaste</span>
            </p>
          )}
        </div>
      )}

      {p.total > 0 && (contributed !== 0 || interest > 0) && (
        <p className="relative text-xs mt-3 tabular-nums leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          En {monthName}:{' '}
          {contributed !== 0 && <>{contributed > 0 ? 'pusiste' : 'sacaste'} <b style={{ color: 'var(--ink)' }}>{formatCLP(Math.abs(contributed))}</b>{interest > 0 && ' y '}</>}
          {interest > 0 && <>ganaste <b style={{ color: 'var(--mint-ink)' }}>{formatCLP(interest)}</b> de intereses</>}
          {p.interestTotal > interest && <>. En total, tus depósitos llevan <b style={{ color: 'var(--mint-ink)' }}>{formatCLP(p.interestTotal)}</b> ganados</>}.
        </p>
      )}

      {total > 0 ? (
        <ul className="relative mt-3">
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
          {accounts > 0 && (
            <li className="flex items-center gap-3 py-2">
              <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: soft }}>
                <Wallet className="w-4 h-4" style={{ color: 'var(--ink)' }} aria-hidden="true" />
              </span>
              <span className="flex-1 min-w-0 text-sm font-semibold" style={{ color: 'var(--ink)' }}>En tus cuentas</span>
              <span className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(accounts)}</span>
            </li>
          )}
        </ul>
      ) : (
        <p className="relative text-xs mt-3 leading-relaxed" style={{ color: 'var(--ink-2)' }}>
          Aún no tiene plata. Aporta un monto o asígnale un depósito a plazo.
        </p>
      )}
    </article>
  )
}
