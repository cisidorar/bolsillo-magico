import { describe, it, expect } from 'vitest'
import { projectYearEnd } from './year-projection'

const year = (v: Record<number, number>) => Array.from({ length: 12 }, (_, i) => v[i + 1] ?? 0)

describe('projectYearEnd', () => {
  it('suma lo gastado y el promedio de los meses que faltan', () => {
    expect(projectYearEnd(year({ 1: 100, 2: 300, 3: 50 }), 3)).toBe(100 + 300 + 200 + 200 * 9)
  })
  it('no inventa gasto en los meses anteriores al primer registro', () => {
    expect(projectYearEnd(year({ 10: 100, 11: 100, 12: 20 }), 12)).toBe(300)
  })
  it('usa el mes en curso si ya superó el promedio', () => {
    expect(projectYearEnd(year({ 10: 100, 11: 100, 12: 500 }), 12)).toBe(700)
  })
  it('es null con menos de dos meses completos', () => {
    expect(projectYearEnd(year({ 1: 100, 2: 50 }), 2)).toBeNull()
  })
})
