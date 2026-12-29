import { describe, it, expect } from 'vitest'
import { cumulativeByDay, budgetBar } from './month-curve'

describe('cumulativeByDay', () => {
  it('acumula y mantiene el total en días sin gasto', () => {
    expect(cumulativeByDay([
      { date: '2026-12-02', amount: 100 },
      { date: '2026-12-04', amount: 50 },
      { date: '2026-12-02', amount: 10 },
    ], 5)).toEqual([0, 110, 110, 160, 160])
  })
  it('un gasto posterior al corte queda en el último punto: el final es el total', () => {
    expect(cumulativeByDay([
      { date: '2026-12-01', amount: 100 },
      { date: '2026-12-30', amount: 40 },
    ], 3)).toEqual([100, 100, 140])
  })
  it('sin gastos devuelve ceros', () => {
    expect(cumulativeByDay([], 2)).toEqual([0, 0])
  })
})

describe('budgetBar', () => {
  it('dentro del límite llena según lo usado', () => {
    expect(budgetBar(39377, 50000)).toEqual({ fillPct: 79, limitPct: null, usedPct: 79 })
  })
  it('justo en el límite no está excedida', () => {
    expect(budgetBar(50000, 50000)).toEqual({ fillPct: 100, limitPct: null, usedPct: 100 })
  })
  it('pasada, distingue cuánto', () => {
    expect(budgetBar(133480, 20000)).toEqual({ fillPct: 100, limitPct: 15, usedPct: 667 })
    expect(budgetBar(102553, 85000)).toEqual({ fillPct: 100, limitPct: 83, usedPct: 121 })
  })
})
