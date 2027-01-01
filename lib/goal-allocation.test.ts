import { describe, it, expect } from 'vitest'
import { computeGoalAllocation, isGuaranteeDeposit } from './goal-allocation'

const today = '2027-01-01'
const savings = [{ balance: 1_000_000, annual_rate: 0, start_date: '2026-07-07' }]
const dep = (amount: number, notes: string | null = null) =>
  ({ amount, interest_rate: 0, start_date: '2026-12-16', maturity_date: '2027-01-20', notes })

describe('computeGoalAllocation', () => {
  it('suma cuentas y depósitos propios y resta lo asignado a metas', () => {
    const r = computeGoalAllocation(savings, [dep(500_000)], [{ current_amount: 550_000 }, { current_amount: 300_000 }], today)
    expect(r).toEqual({ own: 1_500_000, assigned: 850_000, unassigned: 650_000, guarantee: 0 })
  })
  it('deja la garantía del arrendatario fuera del ahorro propio', () => {
    const r = computeGoalAllocation(savings, [dep(340_000, 'Mes de garantía')], [], today)
    expect(r.own).toBe(1_000_000)
    expect(r.guarantee).toBe(340_000)
  })
  it('sin asignar queda negativo si las metas superan lo que hay', () => {
    expect(computeGoalAllocation(savings, [], [{ current_amount: 1_200_000 }], today).unassigned).toBe(-200_000)
  })
  it('reconoce la nota con y sin tilde', () => {
    expect(isGuaranteeDeposit({ notes: 'garantia depto' })).toBe(true)
    expect(isGuaranteeDeposit({ notes: null })).toBe(false)
  })
})
