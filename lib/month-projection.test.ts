import { describe, it, expect } from 'vitest'
import { fixedStillDue, projectMonthEnd, type ProjectionRecurring } from './month-projection'

const rec = (over: Partial<ProjectionRecurring>): ProjectionRecurring => ({
  id: 'r', amount: 1000, billing_month: null, interval_months: 1, total_installments: null,
  created_at: '2026-01-10T00:00:00Z', ...over,
})
const due = (r: ProjectionRecurring, history: { recurring_expense_id: string; date: string }[] = [], posted: string[] = []) =>
  fixedStillDue([r], history, new Set(posted), '2026-12-15')

describe('fixedStillDue', () => {
  it('suma el mensual sin registrar y omite el ya registrado', () => {
    expect(due(rec({}))).toBe(1000)
    expect(due(rec({}), [], ['r'])).toBe(0)
  })
  it('anual: solo en su mes', () => {
    expect(due(rec({ billing_month: 12 }))).toBe(1000)
    expect(due(rec({ billing_month: 3 }))).toBe(0)
  })
  it('cuotas terminadas según el historial no suman', () => {
    const history = [{ recurring_expense_id: 'r', date: '2026-10-05' }, { recurring_expense_id: 'r', date: '2026-11-05' }]
    expect(due(rec({ total_installments: 2 }), history)).toBe(0)
    expect(due(rec({ total_installments: 3 }), history)).toBe(1000)
  })
  it('cada N meses: solo si vence este mes o está atrasado', () => {
    const at = (date: string) => due(rec({ interval_months: 2 }), [{ recurring_expense_id: 'r', date }])
    expect(at('2026-10-20')).toBe(1000)  // vence el 20 de diciembre
    expect(at('2026-09-01')).toBe(1000)  // atrasado
    expect(at('2026-11-20')).toBe(0)     // vence en enero
  })
})

describe('projectMonthEnd', () => {
  it('prorratea solo lo variable', () => {
    expect(projectMonthEnd({ variableSpent: 100000, recurringSpent: 50000, stillDue: 20000, day: 10, daysInPeriod: 30 })).toBe(370000)
  })
  it('null en los primeros 3 días', () => {
    expect(projectMonthEnd({ variableSpent: 1, recurringSpent: 0, stillDue: 0, day: 3, daysInPeriod: 30 })).toBeNull()
  })
})
