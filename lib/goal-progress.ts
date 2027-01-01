// ── Avance de una meta: depósitos + plata en cuentas (ene 2027) ─────────────
// El total de una meta es lo que valen hoy sus DAP (capital + interés) más
// savings_goals.current_amount, la parte que está en cuentas y se anota a mano.
// La meta de un depósito es la del ÚLTIMO ciclo de su cadena de renovaciones.
import { earnedToDate, withoutSuperseded, type DepositLike, type RenewableLike } from './term-deposits'

export interface GoalDeposit extends DepositLike, RenewableLike {
  bank:     string
  goal_id?: string | null
  notes?:   string | null
}
export interface GoalMovement { goal_id: string; amount: number; kind: string; moved_on: string }

/** Valor hoy de los depósitos vigentes de una meta. */
export function goalDepositsValue(goalId: string, deposits: GoalDeposit[], today: string): number {
  return withoutSuperseded(deposits)
    .filter(d => d.goal_id === goalId)
    .reduce((s, d) => s + d.amount + earnedToDate(d, today), 0)
}

/** Reemplaza current_amount por el total de la meta (cuentas + depósitos). */
export function withGoalTotals<G extends { id: string; current_amount: number }>(goals: G[], deposits: GoalDeposit[], today: string): G[] {
  return goals.map(g => ({ ...g, current_amount: g.current_amount + goalDepositsValue(g.id, deposits, today) }))
}

export interface GoalMonthPoint { key: string; deposits: number; accounts: number }
export interface GoalProgress {
  total:    number
  accounts: number
  deposits: { id: string; bank: string; value: number; earned: number; maturity_date: string }[]
  depositsValue: number
  /** Interés ganado por sus depósitos desde el primer ciclo. */
  interestTotal: number
  /** Lo que sumaron de interés sus depósitos desde ayer. */
  interestToday: number
  /** Cierre de cada mes, hasta 6, desde el primero con plata. El último es hoy. */
  months:   GoalMonthPoint[]
  thisMonth: { contributed: number; interest: number }
}

function monthEnd(y: number, m: number): string {   // m: 1-12
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

export function buildGoalProgress(
  goal: { id: string; current_amount: number }, all: GoalDeposit[], movements: GoalMovement[], today: string,
): GoalProgress {
  const byId = new Map(all.map(d => [d.id, d]))
  const replaced = new Set(all.map(d => d.renewed_from_id).filter((x): x is string => !!x))
  // Incluye los retirados: ya no suman hoy, pero sí en los meses en que estuvieron
  const chains = all.filter(d => d.goal_id === goal.id && !replaced.has(d.id)).map(tip => {
    const cycles = [tip]
    const seen = new Set([tip.id])
    let prev = tip.renewed_from_id ? byId.get(tip.renewed_from_id) : undefined
    while (prev && !seen.has(prev.id)) {
      cycles.push(prev); seen.add(prev.id)
      prev = prev.renewed_from_id ? byId.get(prev.renewed_from_id) : undefined
    }
    return { tip, cycles }   // del más nuevo al más antiguo
  })

  const chainAt = ({ tip, cycles }: (typeof chains)[number], date: string) => {
    if (tip.withdrawn_at && tip.withdrawn_at <= date) return 0
    const c = cycles.find(x => x.start_date <= date)
    return c ? c.amount + earnedToDate(c, date) : 0
  }
  const depositsAt = (date: string) => chains.reduce((s, c) => s + chainAt(c, date), 0)
  const interestUntil = (date: string) =>
    chains.reduce((s, c) => s + c.cycles.reduce((t, x) => t + (x.start_date <= date ? earnedToDate(x, date) : 0), 0), 0)
  const mine = movements.filter(m => m.goal_id === goal.id)
  const accountsAt = (date: string) => Math.max(0, mine.filter(m => m.moved_on <= date).reduce((s, m) => s + m.amount, 0))

  const [y, m] = today.split('-').map(Number)
  const points: GoalMonthPoint[] = []
  for (let i = 5; i >= 0; i--) {
    const end = monthEnd(y, m - i)
    points.push({
      key: end.slice(0, 7),
      deposits: depositsAt(i === 0 ? today : end),
      accounts: i === 0 ? goal.current_amount : accountsAt(end),
    })
  }
  const first = points.findIndex(p => p.deposits + p.accounts > 0)

  const prevEnd = monthEnd(y, m - 1)
  const interest = interestUntil(today) - interestUntil(prevEnd)
  const moved = mine.filter(x => x.kind !== 'opening' && x.moved_on > prevEnd && x.moved_on <= today).reduce((s, x) => s + x.amount, 0)

  const live = chains.filter(c => !c.tip.withdrawn_at)
  const depositsValue = live.reduce((s, c) => s + c.tip.amount + earnedToDate(c.tip, today), 0)
  return {
    total: goal.current_amount + depositsValue,
    accounts: goal.current_amount,
    deposits: live.map(({ tip }) => {
      const earned = earnedToDate(tip, today)
      return { id: tip.id, bank: tip.bank, value: tip.amount + earned, earned, maturity_date: tip.maturity_date }
    }).sort((a, b) => a.maturity_date.localeCompare(b.maturity_date)),
    depositsValue,
    interestTotal: interestUntil(today),
    interestToday: Math.max(0, interestUntil(today) - interestUntil(new Date(Date.UTC(y, m - 1, Number(today.slice(8)) - 1)).toISOString().slice(0, 10))),
    months: first === -1 ? [] : points.slice(first),
    thisMonth: { interest, contributed: depositsAt(today) - depositsAt(prevEnd) - interest + moved },
  }
}

/** Próximo cuarto de la meta (25, 50, 75, 100%) y cuánto falta. null si ya se cumplió. */
export function nextMilestone(total: number, target: number): { pct: number; missing: number } | null {
  for (const pct of [25, 50, 75, 100]) {
    const at = Math.ceil(target * pct / 100)
    if (total < at) return { pct, missing: at - total }
  }
  return null
}
