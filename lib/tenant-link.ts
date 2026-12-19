// ── Clave del enlace del arrendatario ───────────────────────────────────────
// Solo servidor. La clave es "<id del enlace>.<HMAC del id>": no se guarda en la
// base y aun así se puede reconstruir para los correos. Viaja en el fragmento de
// la URL (/depto#clave), que el navegador no envía al pedir la página.

import { createHmac, timingSafeEqual } from 'crypto'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** null si no está configurado o es demasiado corto para ser un secreto. */
export function linkSecret(): string | null {
  const s = process.env.TENANT_LINK_SECRET
  return s && s.length >= 32 ? s : null
}

const sign = (linkId: string, secret: string) =>
  createHmac('sha256', secret).update(`tenant-link:${linkId}`).digest('base64url')

export function makeToken(linkId: string, secret: string): string {
  return `${linkId}.${sign(linkId, secret)}`
}

/** El id del enlace si la firma es válida; null en cualquier otro caso. */
export function readToken(token: unknown, secret: string): string | null {
  if (typeof token !== 'string' || token.length > 100) return null
  const [linkId, mac, extra] = token.split('.')
  if (!linkId || !mac || extra !== undefined || !UUID.test(linkId)) return null
  const expected = Buffer.from(sign(linkId, secret))
  const given = Buffer.from(mac)
  return expected.length === given.length && timingSafeEqual(expected, given) ? linkId : null
}
