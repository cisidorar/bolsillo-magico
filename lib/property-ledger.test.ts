import { describe, expect, it } from 'vitest'
import { groupByMonth, ledgerStatus, matchesFilter, publicRef, yearTotals, type LedgerCharge } from './property-ledger'

const c = (o: Partial<LedgerCharge>): LedgerCharge => ({
  kind: 'electricity', direction: 'out', responsible: 'tenant', due_date: '2026-12-20',
  amount: 10000, penalty: 0, inflation_adj: 0, paid_date: null, paid_amount: null, ...o,
} as LedgerCharge)
const today = '2026-12-29'

describe('libro de cobros', () => {
  it('esconde las llaves internas y deja los números de boleta', () => {
    for (const ref of ['rent-2026-12', 'bill-gastos_comunes-2026-11', 'est-water-2026-12', 'aseo-2026-Q3', null]) {
      expect(publicRef(ref)).toBeNull()
    }
    expect(publicRef('2502874-0')).toBe('2502874-0')
  })
  it('no alarma por atrasos de quien arrienda, sí por lo tuyo', () => {
    expect(ledgerStatus(c({}), today)).toEqual({ text: 'Sin comprobante · venció el 20 dic', tone: 'plain' })
    expect(ledgerStatus(c({ kind: 'aseo', responsible: 'owner' }), today).tone).toBe('late')
    expect(ledgerStatus(c({ is_estimate: true }), today).text).toBe('Falta la boleta · venció el 20 dic')
  })
  it('agrupa por mes, lo nuevo arriba y el arriendo primero', () => {
    const groups = groupByMonth([c({ due_date: '2026-11-20' }), c({}), c({ kind: 'rent', direction: 'in', due_date: '2026-12-05' })])
    expect(groups.map(g => g.monthKey)).toEqual(['2026-12', '2026-11'])
    expect(groups[0].charges[0].kind).toBe('rent')
  })
  it('separa arriendo, cuentas y lo tuyo', () => {
    const rent = c({ kind: 'rent', direction: 'in', responsible: 'owner' })
    expect([matchesFilter(rent, 'arriendo'), matchesFilter(rent, 'tuyos'), matchesFilter(c({}), 'cuentas')]).toEqual([true, false, true])
  })
  it('suma el año por fecha de pago', () => {
    const totals = yearTotals([
      c({ kind: 'rent', direction: 'in', responsible: 'owner', paid_date: '2026-10-05', paid_amount: 300000 }),
      c({ kind: 'aseo', responsible: 'owner', paid_date: '2026-09-04', amount: 14000 }),
      c({ kind: 'aseo', responsible: 'owner', paid_date: '2025-12-30', amount: 9000 }),
      c({ paid_date: '2026-11-15' }),
    ], 2026, today)
    expect(totals).toEqual({ rent: 300000, paid: 14000, due: 0 })
  })
})
