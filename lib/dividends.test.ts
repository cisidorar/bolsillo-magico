import { describe, it, expect } from 'vitest'
import {
  sharesBeforeDate, estimateNetDividend, dividendTickerFromNotes, planDividendEstimates,
  type ShareLot, type ExistingDividend, type DividendEvent,
} from './dividends'

// Compras reales de KO de Cas (stock_purchases) — el caso con el que se calibró.
const KO_LOTS: ShareLot[] = [
  { ticker: 'KO', date: '2026-08-05', shares: 3.446295 },
  { ticker: 'KO', date: '2026-09-17', shares: 2.2762192 },
  { ticker: 'KO', date: '2026-09-28', shares: 1.72008934 },
  { ticker: 'KO', date: '2026-10-02', shares: 2.32991612 },
  { ticker: 'KO', date: '2026-10-06', shares: 2.95585346 },
  { ticker: 'KO', date: '2026-12-07', shares: 2.06868017 },
]

describe('estimación contra los pagos reales de Racional', () => {
  it('KO 15-dic-2026: US$0,53 por acción sobre lo que tenía antes de la fecha ex = US$5,73', () => {
    const shares = sharesBeforeDate(KO_LOTS, 'KO', '2026-11-30')
    expect(shares).toBeCloseTo(12.728, 2)           // la compra del 7-dic no cuenta
    expect(estimateNetDividend(shares, 0.53)).toBe(5.73)
  })

  it('KO 1-oct-2026: solo contaba la compra del 5-ago (las siguientes son posteriores a la fecha ex)', () => {
    const shares = sharesBeforeDate(KO_LOTS, 'KO', '2026-09-15')
    expect(shares).toBeCloseTo(3.446, 3)
    // real: 1,56 — la estimación queda a un centavo (redondeo del bróker)
    expect(estimateNetDividend(shares, 0.53)).toBeCloseTo(1.56, 1)
  })
})

describe('sharesBeforeDate', () => {
  it('las compras del mismo día de la fecha ex NO cuentan (hay que tener la acción antes)', () => {
    const lots: ShareLot[] = [{ ticker: 'X', date: '2026-10-01', shares: 5 }]
    expect(sharesBeforeDate(lots, 'X', '2026-10-01')).toBe(0)
    expect(sharesBeforeDate(lots, 'X', '2026-10-02')).toBe(5)
  })

  it('las ventas restan, y no se pasa de cero', () => {
    const lots: ShareLot[] = [
      { ticker: 'X', date: '2026-01-01', shares: 5 },
      { ticker: 'X', date: '2026-02-01', shares: -2 },
      { ticker: 'Y', date: '2026-01-01', shares: 9 },
    ]
    expect(sharesBeforeDate(lots, 'X', '2026-03-01')).toBe(3)
    expect(sharesBeforeDate([{ ticker: 'X', date: '2026-01-01', shares: -1 }], 'X', '2026-03-01')).toBe(0)
  })
})

describe('estimateNetDividend', () => {
  it('un monto bajo un centavo no se registra', () => {
    expect(estimateNetDividend(0.01, 0.1)).toBe(0)
  })
})

describe('dividendTickerFromNotes', () => {
  it('lee el ticker de las notas con que se cargan a mano', () => {
    expect(dividendTickerFromNotes('Dividendo KO')).toBe('KO')
    expect(dividendTickerFromNotes('Dividendo TSM (estimado)')).toBe('TSM')
    expect(dividendTickerFromNotes('Intereses Stock Boost')).toBeNull()
    expect(dividendTickerFromNotes(null)).toBeNull()
  })
})

describe('planDividendEstimates', () => {
  const ev: DividendEvent = { ticker: 'KO', ex_date: '2026-11-30', amount_per_share: 0.53 }
  const base = { events: [ev], lots: KO_LOTS, existing: [] as ExistingDividend[] }

  it('crea la estimación cuando ya pasó la fecha de abono estimada (ex + 14 días)', () => {
    const plan = planDividendEstimates({ ...base, today: '2026-12-15' })
    expect(plan.inserts).toHaveLength(1)
    expect(plan.inserts[0]).toMatchObject({ ticker: 'KO', date: '2026-12-14', usd_amount: 5.73, notes: 'Dividendo KO (estimado)' })
    expect(plan.deleteIds).toEqual([])
  })

  it('antes de la fecha de abono todavía no registra nada', () => {
    expect(planDividendEstimates({ ...base, today: '2026-12-10' }).inserts).toEqual([])
  })

  it('es idempotente: con la estimación ya creada no vuelve a crearla', () => {
    const existing: ExistingDividend[] = [{
      id: 'e1', date: '2026-12-14', notes: 'Dividendo KO (estimado)',
      estimated: true, dividend_ticker: 'KO', dividend_ex_date: '2026-11-30',
    }]
    const plan = planDividendEstimates({ ...base, existing, today: '2026-12-16' })
    expect(plan).toEqual({ inserts: [], deleteIds: [] })
  })

  it('si el usuario carga el dividendo real, la estimación se borra y no se suma doble', () => {
    const existing: ExistingDividend[] = [
      { id: 'e1', date: '2026-12-14', notes: 'Dividendo KO (estimado)', estimated: true, dividend_ticker: 'KO', dividend_ex_date: '2026-11-30' },
      { id: 'r1', date: '2026-12-15', notes: 'Dividendo KO', estimated: false, dividend_ticker: null, dividend_ex_date: null },
    ]
    const plan = planDividendEstimates({ ...base, existing, today: '2026-12-16' })
    expect(plan.deleteIds).toEqual(['e1'])
    expect(plan.inserts).toEqual([])
  })

  it('si el real ya está cargado, nunca se crea la estimación', () => {
    const existing: ExistingDividend[] = [
      { id: 'r1', date: '2026-12-15', notes: 'Dividendo KO', estimated: false, dividend_ticker: null, dividend_ex_date: null },
    ]
    expect(planDividendEstimates({ ...base, existing, today: '2026-12-16' })).toEqual({ inserts: [], deleteIds: [] })
  })

  it('un dividendo real de OTRO ticker no reemplaza la estimación', () => {
    const existing: ExistingDividend[] = [
      { id: 'e1', date: '2026-12-14', notes: 'Dividendo KO (estimado)', estimated: true, dividend_ticker: 'KO', dividend_ex_date: '2026-11-30' },
      { id: 'r1', date: '2026-12-15', notes: 'Dividendo AVUV', estimated: false, dividend_ticker: null, dividend_ex_date: null },
    ]
    expect(planDividendEstimates({ ...base, existing, today: '2026-12-16' }).deleteIds).toEqual([])
  })

  it('un dividendo real del trimestre anterior no cuenta para este evento', () => {
    const existing: ExistingDividend[] = [
      { id: 'r0', date: '2026-10-01', notes: 'Dividendo KO', estimated: false, dividend_ticker: null, dividend_ex_date: null },
    ]
    expect(planDividendEstimates({ ...base, existing, today: '2026-12-16' }).inserts).toHaveLength(1)
  })

  it('sin acciones antes de la fecha ex no hay dividendo', () => {
    const lots: ShareLot[] = [{ ticker: 'KO', date: '2026-12-07', shares: 2 }]
    expect(planDividendEstimates({ events: [ev], lots, existing: [], today: '2026-12-20' }).inserts).toEqual([])
  })

  it('eventos viejos (más de 60 días) no se estiman', () => {
    const old: DividendEvent = { ticker: 'KO', ex_date: '2026-09-15', amount_per_share: 0.53 }
    expect(planDividendEstimates({ events: [old], lots: KO_LOTS, existing: [], today: '2026-12-20' }).inserts).toEqual([])
  })
})
