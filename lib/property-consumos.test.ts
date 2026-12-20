import { describe, it, expect } from 'vitest'
import { usualRise, billTrend, type EstadoCharge } from './property-estado'

const bill = (id: string, month: string, amount: number, over: Partial<EstadoCharge> = {}): EstadoCharge => ({
  id, kind: 'water', direction: 'out', responsible: 'tenant', due_date: `${month}-21`, amount, ...over,
})
const history = [bill('a', '2027-01', 8000), bill('b', '2027-02', 1000), bill('c', '2027-03', 9000)]

describe('usualRise', () => {
  it('avisa cuando sube más de 20% sobre el promedio', () => {
    const now = bill('d', '2027-04', 12000)
    expect(usualRise([...history, now], now)).toEqual({ diff: 6000, pct: 100 })
  })
  it('no avisa si sube poco, si es estimado o si falta historia', () => {
    const small = bill('d', '2027-04', 7000)
    expect(usualRise([...history, small], small)).toBeNull()
    const est = bill('d', '2027-04', 30000, { is_estimate: true })
    expect(usualRise([...history, est], est)).toBeNull()
    const alone = bill('d', '2027-04', 30000)
    expect(usualRise([history[0], alone], alone)).toBeNull()
  })
})

describe('billTrend', () => {
  it('deja huecos en los meses sin boleta y marca los estimados', () => {
    const rows = [history[0], history[2], bill('d', '2027-04', 6000, { is_estimate: true })]
    expect(billTrend(rows, 'water', ['2027-01', '2027-02', '2027-03', '2027-04']).map(p => [p.amount, p.estimate]))
      .toEqual([[8000, false], [null, false], [9000, false], [6000, true]])
  })
})
