import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { againMail, completeMail, missingMail, monthComplete, ownerRentMail, receivedMail, remindersFor, rentMail, welcomeMail } from './tenant-mail'
import { allTenantItems, tenantHistory, tenantItems, type PortalCharge } from './tenant-portal'
import { upcomingRentPeriod, type LeaseLike } from './lease'
import { confirmUploads, sendManualReminder, type Mailbox } from './tenant-mail-server'
import type { ReceiptLike } from './receipts'

const ctx = { tenant: 'Ana', owner: 'Dueña', place: 'Depto 1', url: 'https://x.test/depto#clave' }
const charge = (id: string, kind: string, due: string, over: Partial<PortalCharge> = {}): PortalCharge =>
  ({ id, kind, direction: kind === 'rent' ? 'in' : 'out', responsible: 'tenant', due_date: due, amount: 400000, ...over })
const month = (m: string, over: Partial<PortalCharge> = {}) => [
  charge(`r${m}`, 'rent', `2027-${m}-05`, { penalty: 25000, ...over }),
  charge(`l${m}`, 'electricity', `2027-${m}-20`, { is_estimate: true, ...over }),
  charge(`a${m}`, 'water', `2027-${m}-21`, { is_estimate: true, ...over }),
]
const all = (charges: PortalCharge[], today: string, receipts: ReceiptLike[] = []) => allTenantItems(charges, receipts, today, '2026-12-20')
const types = (charges: PortalCharge[], today: string) => remindersFor(all(charges, today), today).map(r => r.ref)

describe('qué correo toca', () => {
  it('arriendo desde el día 1, el último día y nada después del plazo', () => {
    expect(types(month('01'), '2027-01-01')).toEqual(['rent:2027-01'])
    expect(types(month('01'), '2027-01-03')).toEqual(['rent:2027-01'])
    expect(types(month('01'), '2027-01-05')).toEqual(['rent_due:2027-01'])
    expect(types(month('01'), '2027-01-06')).toEqual([])
  })
  it('las cuentas desde el 16, sin las que avisó que no llegan', () => {
    expect(types(month('01'), '2027-01-16')).toEqual(['bills:2027-01'])
    const [r, l, a] = month('01')
    expect(types([r, { ...l, not_issued: true }, { ...a, not_issued: true }], '2027-01-16')).toEqual([])
  })
  it('nada si ya está todo enviado', () => {
    expect(types(month('01', { paid_date: '2027-01-04' }), '2027-01-05')).toEqual([])
    expect(types(month('01', { paid_date: '2027-01-04' }), '2027-01-20')).toEqual([])
  })
})

describe('contenido', () => {
  const items = all(month('01'), '2027-01-16')
  const rent = items[0]
  const mails = [
    welcomeMail(ctx, 5), rentMail(ctx, rent, '2027-01-02'), rentMail(ctx, rent, '2027-01-05'), missingMail(ctx, items.slice(1), [rent], '2027-01-16'),
    receivedMail(ctx, [{ ...rent, amount: 400000, paidOn: '2027-01-04' }]), completeMail(ctx, '2027-01', items, {}),
    againMail(ctx, rent, '<img src=x onerror=alert(1)>'), ownerRentMail(ctx, rent, 300000, '2027-01-04', 'https://x.test'),
  ]
  it('nunca muestra la multa', () => mails.forEach(m => expect(m.html).not.toMatch(/425\.000|25\.000|multa/i)))
  it('escapa lo que escriben las personas', () => expect(mails[6].html).not.toContain('<img src=x'))
  it('el botón abre la cuenta correcta', () => {
    expect(mails[1].html).toContain('depto#clave~rent')
    expect(mails[3].subject).toBe('Faltan 2 comprobantes de enero')
    expect(missingMail(ctx, [items[2]], [], '2027-01-16').subject).toBe('Falta el comprobante del agua de enero')
    expect(mails[7].subject).toBe('Llegó una parte del arriendo de enero')
  })
})

describe('meses', () => {
  it('el arriendo siguiente aparece desde el 25; las otras cuentas no', () => {
    const cs = [...month('01'), ...month('02')]
    expect(tenantItems(cs, [], '2027-01-24', '2026-12-20').map(i => i.id)).toEqual(['r01', 'l01', 'a01'])
    expect(tenantItems(cs, [], '2027-01-25', '2026-12-20').map(i => i.id)).toEqual(['r01', 'l01', 'a01', 'r02'])
  })
  it('historial y mes completo', () => {
    const cs = [...month('01', { paid_date: '2027-01-04' }), ...month('02')]
    const list = all(cs, '2027-02-03')
    expect(tenantHistory(list, '2027-02-03')).toEqual([{ month: '2027-01', sent: 3, total: 3 }])
    expect(monthComplete(list, '2027-01')).toHaveLength(3)
    expect(monthComplete(list, '2027-02')).toBeNull()
  })
  it('no crea el arriendo siguiente antes del 25, con reajuste ese mes ni después del contrato', () => {
    const lease = { start_date: '2026-06-01', end_date: null, adjustment_kind: 'ipc', adjustment_months: 6, last_adjustment_date: '2026-12-01' } as LeaseLike
    expect(upcomingRentPeriod(lease, '2026-12-29')).toEqual({ year: 2027, month: 1 })
    expect(upcomingRentPeriod(lease, '2026-12-24')).toBeNull()
    expect(upcomingRentPeriod(lease, '2027-05-28')).toBeNull()
    expect(upcomingRentPeriod({ ...lease, end_date: '2026-12-31' }, '2026-12-29')).toBeNull()
  })
})

describe('envío', () => {
  const log = new Set<string>()
  // Lo mínimo de Supabase que usa el envío: anotar (con índice único) y borrar.
  const db = { from: () => ({
    insert: async (r: { ref_key: string }) => log.has(r.ref_key) ? { error: { code: '23505' } } : (log.add(r.ref_key), { error: null }),
    delete: () => ({ in: async (_: string, refs: string[]) => { refs.forEach(x => log.delete(x)); return {} } }),
  }) } as never
  const box = (over: Partial<Mailbox['link']> = {}): Mailbox => {
    const receipts = [
      { id: 'c1', charge_id: 'r01', link_id: 'L', amount: 400000, paid_on: '2027-01-04', created_at: new Date().toISOString(), rejected_at: null, reject_reason: null },
      { id: 'c2', charge_id: 'l01', link_id: 'L', amount: 9000, paid_on: '2027-01-04', created_at: new Date().toISOString(), rejected_at: null, reject_reason: null },
    ]
    return {
      link: { id: 'L', user_id: 'U', property_id: 'P', lease_id: 'C', created_at: '2026-12-20', revoked_at: null, emails_enabled_at: '2020-01-01', reminders_off_at: null, ...over },
      ctx, tenantEmail: 'ana@example.test', ownerEmail: 'duena@example.test', dueDay: 5, today: '2027-01-16',
      all: all(month('01'), '2027-01-16', receipts), receipts,
    }
  }
  const send = vi.fn()
  beforeEach(() => { log.clear(); send.mockReset().mockResolvedValue({ ok: true }); vi.stubGlobal('fetch', send) })
  afterEach(() => { vi.unstubAllGlobals() })
  const to = () => send.mock.calls.map(c => JSON.parse(c[1].body).to)

  it('una confirmación por tanda, aviso a la dueña, y no se repite', async () => {
    expect(await confirmUploads(db, box())).toBe(2)
    expect(to()).toEqual(['ana@example.test', 'duena@example.test'])
    expect(await confirmUploads(db, box())).toBe(0)
  })
  it('con los correos apagados no sale nada', async () => {
    expect(await confirmUploads(db, box({ emails_enabled_at: null }))).toBe(0)
    expect(send).not.toHaveBeenCalled()
  })
  it('si falla se puede reintentar', async () => {
    send.mockResolvedValue({ ok: false, status: 500 })
    expect(await confirmUploads(db, box())).toBe(0)
    send.mockResolvedValue({ ok: true })
    expect(await confirmUploads(db, box())).toBe(2)
  })
  it('un recordatorio a mano por día, y ninguno si los apagó', async () => {
    expect(await sendManualReminder(db, box())).toEqual({ ok: true })
    expect((await sendManualReminder(db, box())).ok).toBe(false)
    expect((await sendManualReminder(db, box({ reminders_off_at: '2027-01-01' }))).ok).toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
  })
})
