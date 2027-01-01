import { describe, it, expect } from 'vitest'
import { pocketLevel, coinCount, crossedMilestone, contributionSuggestions } from './pocket-level'

describe('pocketLevel', () => {
  it('vacío, lleno y fuera de rango', () => {
    expect(pocketLevel(0)).toBe(0)
    expect(pocketLevel(-1)).toBe(0)
    expect(pocketLevel(NaN)).toBe(0)
    expect(pocketLevel(1.4)).toBe(1)
  })
  it('va por altura: cada cuarto queda a un cuarto exacto del alto', () => {
    for (const f of [0.25, 0.5, 0.75, 1]) expect(pocketLevel(f)).toBe(f)
  })
  it('siempre sube', () => {
    let prev = 0
    for (let f = 0.05; f <= 1; f += 0.05) { const l = pocketLevel(f); expect(l).toBeGreaterThan(prev); prev = l }
  })
})

describe('coinCount', () => {
  it('crece con el monto y tiene tope', () => {
    expect(coinCount(0)).toBe(0)
    expect(coinCount(500)).toBe(3)
    expect(coinCount(100000)).toBe(12)
    expect(coinCount(999999999)).toBe(26)
  })
})

describe('crossedMilestone', () => {
  it('devuelve el cuarto más alto que se cruzó', () => {
    expect(crossedMilestone(0, 600, 1000)).toBe(50)
    expect(crossedMilestone(400, 450, 1000)).toBeNull()
    expect(crossedMilestone(900, 1000, 1000)).toBe(100)
    expect(crossedMilestone(1000, 1200, 1000)).toBeNull()
    expect(crossedMilestone(600, 400, 1000)).toBeNull()
  })
})

describe('contributionSuggestions', () => {
  it('ordena y no repite montos', () => {
    expect(contributionSuggestions(1000000, 50000, { pct: 50, missing: 300000 })).toEqual([
      { label: '', amount: 10000 }, { label: 'Cuota del mes', amount: 50000 }, { label: 'Llegar al 50%', amount: 300000 },
    ])
  })
  it('nunca sugiere más de lo que falta', () => {
    expect(contributionSuggestions(8000, null, { pct: 100, missing: 8000 })).toEqual([{ label: 'Completarla', amount: 8000 }])
  })
})
