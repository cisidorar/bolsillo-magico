import { describe, it, expect } from 'vitest'
import { defaultRiskTier, effectiveRiskTier } from './risk-tiers'

describe('defaultRiskTier', () => {
  it('índice amplio diversificado → bajo riesgo', () => {
    expect(defaultRiskTier('VOO')).toBe('bajo')
  })

  it('AVUV (factor fund diversificado) → bajo riesgo, aunque sea un ETF (pedido de Cas)', () => {
    expect(defaultRiskTier('AVUV')).toBe('bajo')
  })

  it('blue-chip defensiva → bajo riesgo', () => {
    expect(defaultRiskTier('KO')).toBe('bajo')
  })

  it('acción individual de crecimiento sin lista propia → riesgo (default), no bajo ni alto', () => {
    expect(defaultRiskTier('AAPL')).toBe('medio')
    expect(defaultRiskTier('QQQ')).toBe('medio')
    expect(defaultRiskTier('GOOGL')).toBe('medio')
    expect(defaultRiskTier('MSFT')).toBe('medio')
    expect(defaultRiskTier('XLE')).toBe('medio')
  })

  it('INTC (semis en reestructuración) y ANT (IPO reciente) → riesgo alto', () => {
    expect(defaultRiskTier('INTC')).toBe('alto')
    expect(defaultRiskTier('ANT')).toBe('alto')
  })

  it('ETF apalancado (vía detectLeverage) → riesgo alto, aunque sea un ETF', () => {
    expect(defaultRiskTier('SOXL')).toBe('alto')
    expect(defaultRiskTier('TQQQ')).toBe('alto')
  })

  it('trust de cripto → riesgo alto', () => {
    expect(defaultRiskTier('IBIT')).toBe('alto')
    expect(defaultRiskTier('GBTC')).toBe('alto')
  })

  it('no distingue mayúsculas/minúsculas del ticker', () => {
    expect(defaultRiskTier('voo')).toBe('bajo')
    expect(defaultRiskTier('soxl')).toBe('alto')
  })

  it('apalancado detectado solo por nombre (fondo nuevo no listado) → riesgo alto', () => {
    expect(defaultRiskTier('XYZ', 'Some New Fund Bull 3X Shares Daily')).toBe('alto')
  })
})

describe('effectiveRiskTier', () => {
  it('sin override → usa el default curado', () => {
    expect(effectiveRiskTier('VOO', null)).toBe('bajo')
    expect(effectiveRiskTier('NVDA', undefined)).toBe('alto')
    expect(effectiveRiskTier('PFE', undefined)).toBe('bajo')
  })

  it('con override → el override manda, sin importar el default', () => {
    expect(effectiveRiskTier('IBIT', 'medio')).toBe('medio')
    expect(effectiveRiskTier('VOO', 'alto')).toBe('alto')
  })
})
