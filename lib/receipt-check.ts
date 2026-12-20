// ── ¿El comprobante es de la cuenta que dice? ───────────────────────────────
// Puro: recibe el texto ya leído del archivo. El agua tiene que nombrar a Aguas
// Andinas, la luz a Enel, el arriendo la cuenta de la dueña y los gastos comunes
// la del edificio. Las cuentas llegan desde el servidor, no van en el código.

export type ReceiptCheck = 'ok' | 'wrong' | 'unreadable'

export interface Accounts { rent: string; building: string }

/** Menos que esto es que no se pudo leer (foto borrosa, PDF sin texto). */
const MIN_TEXT = 25

const WATER = /\baguas\s*andinas\b/
const POWER = /\benel\b/

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
}

/** La cuenta como número completo, con o sin guiones, puntos o espacios. */
function namesAccount(text: string, account: string): boolean {
  const wanted = account.replace(/\D/g, '').replace(/^0+/, '')
  if (!wanted) return false
  const runs = text.match(/\d(?:[ .-]?\d)*/g) ?? []
  return runs.some(r => r.replace(/\D/g, '').replace(/^0+/, '') === wanted)
}

/** Lo que se le dice al arrendatario. No muestra los números de cuenta. */
export const WRONG_MESSAGE: Record<string, string> = {
  water:          'Este comprobante no dice Aguas Andinas. Revisa que sea el del agua.',
  electricity:    'Este comprobante no dice Enel. Revisa que sea el de la luz.',
  rent:           'Este comprobante no muestra la cuenta del arriendo. Revisa que sea esa transferencia.',
  gastos_comunes: 'Este comprobante no muestra la cuenta del edificio. Revisa que sea el de gastos comunes.',
}

export function checkReceipt(kind: string, raw: string, accounts: Accounts): ReceiptCheck {
  const text = normalize(raw)
  if (text.length < MIN_TEXT) return 'unreadable'
  if (kind === 'water') return WATER.test(text) ? 'ok' : 'wrong'
  if (kind === 'electricity') return POWER.test(text) ? 'ok' : 'wrong'
  const account = kind === 'rent' ? accounts.rent : kind === 'gastos_comunes' ? accounts.building : ''
  if (!account) return 'unreadable' // sin cuenta configurada no se puede afirmar nada
  return namesAccount(text, account) ? 'ok' : 'wrong'
}

/** De qué cuenta es, para marcarla solo. null = ninguna o más de una calza. */
export function detectKind(raw: string, accounts: Accounts): string | null {
  const found = Object.keys(WRONG_MESSAGE).filter(k => checkReceipt(k, raw, accounts) === 'ok')
  return found.length === 1 ? found[0] : null
}

/**
 * El monto pagado, en pesos: el único «$…» que aparece. null si no hay o hay
 * varios distintos; es mejor dejar el campo vacío que rellenarlo mal.
 */
export function findAmount(text: string): number | null {
  const found = Array.from(text.matchAll(/\$\s{0,2}(\d{1,3}(?:\.\d{3})+|\d{3,8})(?![\d.,]*\d)/g), m => Number(m[1].replace(/\./g, '')))
  const values = Array.from(new Set(found.filter(v => v >= 100 && v < 100_000_000)))
  return values.length === 1 ? values[0] : null
}

/**
 * La fecha del pago (YYYY-MM-DD): la única «dd/mm/aaaa» del último año que no
 * sea futura. Exige dos cifras en día y mes; una sola suele ser una mal leída.
 */
export function findDate(text: string, today: string): string | null {
  const limit = new Date(today + 'T12:00:00')
  limit.setFullYear(limit.getFullYear() - 1)
  const found = Array.from(text.matchAll(/(?<!\d)(\d{2})[/-](\d{2})[/-](\d{4})(?!\d)/g), ([, d, m, y]) => {
    const iso = `${y}-${m}-${d}`
    const date = new Date(iso + 'T12:00:00')
    const real = !Number.isNaN(date.getTime()) && date.getDate() === Number(d)
    return real && iso <= today && date >= limit ? iso : null
  })
  const values = Array.from(new Set(found.filter((v): v is string => v !== null)))
  return values.length === 1 ? values[0] : null
}
