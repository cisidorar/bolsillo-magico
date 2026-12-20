import { describe, it, expect } from 'vitest'
import { checkReceipt, detectKind, findAmount, findDate } from './receipt-check'

const ACCOUNT = '000111222333' // ficticias
const BUILDING = '9999999999'
const BOTH = { rent: ACCOUNT, building: BUILDING }
const water = 'Aguas\nAndinas $11.280 Fecha 07/12/2026 Comercio Pago Aguas Andinas Cl'
const power = 'Enel $28.504 Fecha 07/12/2026 Comercio Pago Enel Cl Servicio de electricidad'
const rent = `Transferencia Realizada $340.823 Destinatario Nº de cuenta ${ACCOUNT}`
const building = `Transferencia Realizada $110.129 Destinatario Edificio ${BUILDING}`

describe('checkReceipt', () => {
  it('acepta cada comprobante en su cuenta', () => {
    expect(checkReceipt('water', water, BOTH)).toBe('ok')
    expect(checkReceipt('electricity', power, BOTH)).toBe('ok')
    expect(checkReceipt('rent', rent, BOTH)).toBe('ok')
    expect(checkReceipt('gastos_comunes', building, BOTH)).toBe('ok')
  })

  it('no deja meter la luz en el agua ni al revés', () => {
    expect(checkReceipt('water', power, BOTH)).toBe('wrong')
    expect(checkReceipt('electricity', water, BOTH)).toBe('wrong')
    expect(checkReceipt('gastos_comunes', water, BOTH)).toBe('wrong')
    expect(checkReceipt('gastos_comunes', rent, BOTH)).toBe('wrong')
  })

  it('los gastos comunes exigen la cuenta del edificio', () => {
    expect(checkReceipt('gastos_comunes', power.replace('Enel', 'Otro'), BOTH)).toBe('wrong')
    expect(checkReceipt('rent', building, BOTH)).toBe('wrong')
  })

  it('el arriendo exige la cuenta completa', () => {
    expect(checkReceipt('rent', building, BOTH)).toBe('wrong')
    expect(checkReceipt('rent', rent.replace(ACCOUNT, '00-011-12223-33'), BOTH)).toBe('ok')
    expect(checkReceipt('rent', rent.replace(ACCOUNT, `9${ACCOUNT}`), BOTH)).toBe('wrong')
    expect(checkReceipt('rent', rent, { rent: '', building: '' })).toBe('unreadable')
  })

  it('distingue lo que no se pudo leer de lo que está mal', () => {
    expect(checkReceipt('water', '  ', BOTH)).toBe('unreadable')
  })
})

describe('detectKind', () => {
  it('reconoce cada cuenta', () => {
    expect(detectKind(water, BOTH)).toBe('water')
    expect(detectKind(power, BOTH)).toBe('electricity')
    expect(detectKind(rent, BOTH)).toBe('rent')
    expect(detectKind(building, BOTH)).toBe('gastos_comunes')
  })

  it('no adivina si no calza ninguna o calzan dos', () => {
    expect(detectKind('Transferencia a otra persona por $10.000', BOTH)).toBe(null)
    expect(detectKind(`${water} y ${power}`, BOTH)).toBe(null)
    expect(detectKind('', BOTH)).toBe(null)
  })
})

describe('findAmount', () => {
  it('lee el monto en pesos', () => {
    expect(findAmount('Transferencia Realizada $110.129 Fecha 17/12/2026')).toBe(110129)
    expect(findAmount('$ 11.280')).toBe(11280)
    expect(findAmount('Total $5587.')).toBe(5587)
    expect(findAmount('$340.823 Total $340.823')).toBe(340823)
  })

  it('prefiere no rellenar a rellenar mal', () => {
    expect(findAmount('$28.50')).toBe(null) // cifra cortada
    expect(findAmount('Monto $10.000 Saldo $250.000')).toBe(null)
    expect(findAmount('Nº de cuenta 1234567 Fecha 07/12/2026')).toBe(null)
  })
})

describe('findDate', () => {
  const today = '2026-12-20'
  it('lee la fecha del pago', () => {
    expect(findDate('Fecha 01/12/2026 Hora 00:37:11', today)).toBe('2026-12-01')
    expect(findDate('- 07-12-2026', today)).toBe('2026-12-07')
  })

  it('prefiere no rellenar a rellenar mal', () => {
    expect(findDate('7/12/2026', today)).toBe(null)
    expect(findDate('31/11/2026', today)).toBe(null)
    expect(findDate('25/12/2026', today)).toBe(null) // futura
    expect(findDate('07/12/2020', today)).toBe(null) // muy antigua
    expect(findDate('01/12/2026 y 05/12/2026', today)).toBe(null)
  })
})
