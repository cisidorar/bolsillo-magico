import { describe, it, expect } from 'vitest'
import { buildGoalProgress, withGoalTotals, nextMilestone, type GoalDeposit } from './goal-progress'

const G = { id: 'g', current_amount: 916_251 }
const dep = (id: string, amount: number, rate: number, s: string, m: string, prev: string | null = null, goal: string | null = null): GoalDeposit =>
  ({ id, bank: 'Banco de Chile', amount, interest_rate: rate, start_date: s, maturity_date: m, renewed_from_id: prev, withdrawn_at: null, goal_id: goal })
// Cadenas reales: solo el último ciclo lleva la meta
const deps = [
  dep('a1', 500_000, 0.39667, '2026-09-02', '2026-10-07'),
  dep('a2', 501_983, 0.3267, '2026-10-08', '2026-11-12', 'a1'),
  dep('a3', 503_623, 0.3267, '2026-11-12', '2026-12-17', 'a2'),
  dep('a4', 505_268, 0.33823, '2026-12-17', '2027-01-21', 'a3', 'g'),
  dep('b1', 1_000_000, 0.39667, '2026-11-11', '2026-12-16'),
  dep('b2', 1_003_967, 0.33836, '2026-12-16', '2027-01-20', 'b1', 'g'),
  dep('x', 339_636, 0.34419, '2026-12-22', '2027-01-26'),
]
const open = [{ goal_id: 'g', amount: 916_251, kind: 'opening', moved_on: '2027-01-01' }]

describe('buildGoalProgress', () => {
  const p = buildGoalProgress(G, deps, open, '2027-01-01')
  it('suma cuentas y depósitos de la meta, sin los ajenos', () => {
    expect(p.total).toBe(2_427_771)
    expect(p.deposits.map(d => d.id)).toEqual(['b2', 'a4'])
  })
  it('reconstruye los meses siguiendo la cadena de renovaciones', () => {
    expect(p.months.map(m => m.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01'])
    expect(p.months[0].deposits).toBe(501_586)
    expect(p.months[3].accounts).toBe(0)
    expect(p.months[4].deposits + p.months[4].accounts).toBe(p.total)
  })
  it('el saldo inicial no cuenta como aporte del mes', () => {
    expect(p.thisMonth.contributed).toBe(0)
    expect(p.thisMonth.interest).toBeGreaterThan(0)
  })
  it('un aporte y un depósito nuevo sí cuentan', () => {
    const more = buildGoalProgress({ ...G, current_amount: 1_016_251 },
      [...deps, dep('n', 200_000, 0.3, '2027-01-10', '2027-02-14', null, 'g')],
      [...open, { goal_id: 'g', amount: 100_000, kind: 'change', moved_on: '2027-01-05' }], '2027-01-10')
    expect(more.thisMonth.contributed).toBe(300_000)
  })
  it('un depósito retirado deja de sumar', () => {
    const w = deps.map(d => d.id === 'b2' ? { ...d, withdrawn_at: '2027-01-01' } : d)
    expect(buildGoalProgress(G, w, open, '2027-01-01').total).toBe(withGoalTotals([G], w, '2027-01-01')[0].current_amount)
    expect(buildGoalProgress(G, w, open, '2027-01-01').deposits).toHaveLength(1)
  })
  it('meta vacía no tiene meses', () => {
    expect(buildGoalProgress({ id: 'z', current_amount: 0 }, deps, [], '2027-01-01')).toMatchObject({ total: 0, months: [] })
  })
})

describe('nextMilestone', () => {
  it('avanza por cuartos', () => {
    expect(nextMilestone(2_427_477, 6_000_000)).toEqual({ pct: 50, missing: 572_523 })
    expect(nextMilestone(6_000_000, 6_000_000)).toBeNull()
  })
})
