import { describe, it, expect } from 'vitest'
import { receiptSummary, summariesByCharge, type ReceiptLike } from './receipts'

const rent = { id: 'a', kind: 'rent', direction: 'in' as const, responsible: 'tenant' as const, due_date: '2027-01-05', amount: 340823 }
const water = { id: 'w', kind: 'water', direction: 'out' as const, responsible: 'tenant' as const, due_date: '2027-01-21', amount: 6000 }
const r = (amount: number, over: Partial<ReceiptLike> = {}): ReceiptLike => ({
  id: String(amount), charge_id: 'a', amount, paid_on: '2027-01-04', created_at: '2027-01-04T10:00:00Z',
  rejected_at: null, reject_reason: null, ...over,
})

describe('receiptSummary', () => {
  it('sin nada, falta', () => expect(receiptSummary(rent, []).state).toBe('falta'))

  it('arriendo completo queda por confirmar, no confirmado', () => {
    expect(receiptSummary(rent, [r(340823)]).state).toBe('por_confirmar')
  })

  it('paga sin el reajuste: incompleto con la diferencia exacta', () => {
    const s = receiptSummary(rent, [r(335000)])
    expect(s.state).toBe('incompleto')
    expect(s.missing).toBe(5823)
  })

  it('dos transferencias suman', () => {
    const s = receiptSummary(rent, [r(300000), r(40823)])
    expect(s.state).toBe('por_confirmar')
    expect(s.total).toBe(340823)
  })

  it('muestra lo pagado de más', () => expect(receiptSummary(rent, [r(350000)]).excess).toBe(9177))

  it('marcado cobrado es confirmado; si cubrió menos, incompleto', () => {
    expect(receiptSummary({ ...rent, paid_date: '2027-01-04', paid_amount: 340823 }, []).state).toBe('confirmado')
    expect(receiptSummary({ ...rent, paid_date: '2027-01-04', paid_amount: 335000 }, []).state).toBe('incompleto')
  })

  it('en una cuenta, recibir es el estado final y el monto no se compara', () => {
    const s = receiptSummary(water, [r(1000, { charge_id: 'w' })])
    expect(s.state).toBe('recibido')
    expect(s.missing).toBe(0)
  })

  it('una cuenta que no se pudo leer espera revisión, salvo que otra sí se leyera', () => {
    const unread = r(6000, { charge_id: 'w', needs_review: true })
    expect(receiptSummary(water, [unread]).state).toBe('por_confirmar')
    expect(receiptSummary(water, [unread, r(6200, { charge_id: 'w' })]).state).toBe('recibido')
  })

  it('rechazado: pedir de nuevo con el motivo, salvo que llegue otro', () => {
    const bad = r(340823, { rejected_at: '2027-01-05T00:00:00Z', reject_reason: 'Foto cortada' })
    expect(receiptSummary(rent, [bad])).toMatchObject({ state: 'pedir_nuevo', reason: 'Foto cortada' })
    expect(receiptSummary(rent, [bad, r(340000)]).state).toBe('incompleto')
  })

  it('cuenta no emitida solo aplica a las cuentas', () => {
    expect(receiptSummary({ ...water, not_issued: true }, []).state).toBe('no_emitida')
    expect(receiptSummary({ ...rent, not_issued: true }, []).state).toBe('falta')
  })

  it('no resume cobros que paga la dueña', () => {
    const own = { id: 'x', kind: 'aseo', direction: 'out' as const, responsible: 'owner' as const, due_date: '2027-04-30', amount: 1 }
    expect(Object.keys(summariesByCharge([rent, own], []))).toEqual(['a'])
  })
})
