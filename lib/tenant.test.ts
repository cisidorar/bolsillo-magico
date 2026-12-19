import { describe, it, expect } from 'vitest'
import { makeToken, readToken } from './tenant-link'
import { detectType, stripMetadata } from './tenant-file'
import { tenantItems, uploadError, type PortalCharge } from './tenant-portal'

const id = '3f2b1c9e-0000-4000-8000-123456789abc'
const secret = 'x'.repeat(32)

describe('clave del enlace', () => {
  it('va y vuelve', () => expect(readToken(makeToken(id, secret), secret)).toBe(id))
  it('rechaza firma cambiada, otro secreto, otro id y basura', () => {
    const t = makeToken(id, secret)
    expect(readToken(t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A'), secret)).toBeNull()
    expect(readToken(t, 'y'.repeat(32))).toBeNull()
    expect(readToken(t.replace('3f', '4f'), secret)).toBeNull()
    for (const bad of ['', id, `${id}.`, `${t}.x`, null, 42]) expect(readToken(bad, secret)).toBeNull()
  })
})

const seg = (marker: number, data: number[]) => [0xff, marker, 0, data.length + 2, ...data]
const chunk = (type: string, data: number[]) =>
  [0, 0, 0, data.length, ...[...type].map(c => c.charCodeAt(0)), ...data, 0, 0, 0, 0]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

describe('archivos', () => {
  it('reconoce por contenido', () => {
    expect(detectType(new TextEncoder().encode('%PDF-1.7\n'))).toBe('pdf')
    expect(detectType(new TextEncoder().encode('<html>comprobante.pdf'))).toBeNull()
    expect(detectType(new Uint8Array(PNG))).toBe('png')
  })
  it('quita el EXIF del JPG y conserva la imagen', () => {
    const jpg = new Uint8Array([0xff, 0xd8, ...seg(0xe0, [1]), ...seg(0xe1, [9, 9, 9]), ...seg(0xda, [2]), 7, 7, 0xff, 0xd9])
    expect([...stripMetadata(jpg, 'jpg')!]).toEqual([0xff, 0xd8, ...seg(0xe0, [1]), ...seg(0xda, [2]), 7, 7, 0xff, 0xd9])
  })
  it('quita los textos del PNG y lo que venga después del final', () => {
    const png = new Uint8Array([...PNG, ...chunk('IHDR', [1]), ...chunk('tEXt', [5]), ...chunk('IEND', []), 9, 9])
    expect([...stripMetadata(png, 'png')!]).toEqual([...PNG, ...chunk('IHDR', [1]), ...chunk('IEND', [])])
  })
  it('una imagen dañada se rechaza', () => {
    expect(stripMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0, 0]), 'jpg')).toBeNull()
  })
})

const c = (over: Partial<PortalCharge> & { id: string }): PortalCharge =>
  ({ kind: 'rent', direction: 'in', responsible: 'tenant', due_date: '2027-02-05', amount: 340823, ...over })
const items = (charges: PortalCharge[]) => tenantItems(charges, [], '2027-02-10', '2027-01-15T12:00:00Z')

describe('lo que ve el arrendatario', () => {
  it('nunca los cobros de la dueña, ni lo anterior al enlace, ni lo futuro', () => {
    const list = items([
      c({ id: 'ok' }),
      c({ id: 'own', kind: 'contribuciones', responsible: 'owner', direction: 'out' }),
      c({ id: 'dep', kind: 'deposit' }),
      c({ id: 'old', due_date: '2026-12-05' }),
      c({ id: 'next', due_date: '2027-03-05' }),
      c({ id: 'jan', due_date: '2027-01-05' }),
      c({ id: 'janPaid', due_date: '2027-01-05', paid_date: '2027-01-05', paid_amount: 340823 }),
    ])
    expect(list.map(i => i.id)).toEqual(['jan', 'ok'])
    expect(list[0].overdue).toBe(true)
  })
  it('no muestra la multa ni el monto estimado de una cuenta', () => {
    const [water, rent] = items([
      c({ id: 'r', penalty: 25000 }),
      c({ id: 'w', kind: 'water', direction: 'out', is_estimate: true, due_date: '2027-02-01', amount: 6000 }),
    ])
    expect(rent.amount).toBe(340823)
    expect(water.amount).toBeNull()
    expect(Object.keys(rent)).not.toContain('notes')
  })
  it('valida el envío', () => {
    const list = items([c({ id: 'r' })])
    const ok = [{ chargeId: 'r', amount: 340823 }]
    expect(uploadError(ok, '2027-02-09', '2027-02-10', list)).toBeNull()
    expect(uploadError([{ chargeId: 'otro', amount: 1 }], '2027-02-09', '2027-02-10', list)).toMatch(/Recarga/)
    expect(uploadError([...ok, ...ok], '2027-02-09', '2027-02-10', list)).toMatch(/Recarga/)
    expect(uploadError([{ chargeId: 'r', amount: -5 }], '2027-02-09', '2027-02-10', list)).toMatch(/monto/)
    expect(uploadError(ok, '2027-02-11', '2027-02-10', list)).toMatch(/futura/)
    expect(uploadError(ok, '2027-02-30', '2027-03-10', list)).toMatch(/fecha/)
    expect(uploadError('x', '2027-02-09', '2027-02-10', list)).toMatch(/Elige/)
  })
})
