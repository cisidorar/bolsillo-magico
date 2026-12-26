// ── Dividendos estimados (dic 2026) ──────────────────────────────────────────
// Racional abona los dividendos a la billetera USD y cada uno había que cargarlo
// a mano. Acá se calcula la estimación; el cron la registra (ver
// registerEstimatedDividends en app/api/cron/sync-prices/route.ts).
//
// Fórmula, calibrada contra los pagos reales de Cas:
//     neto = acciones que tenías ANTES de la fecha ex × dividendo bruto por acción × 0,85
//
//   KO 15-dic-2026: 12,728 acciones × US$0,53 × 0,85 = 5,73  (real: 5,73)
//   KO  1-oct-2026:  3,446 acciones × US$0,53 × 0,85 = 1,55  (real: 1,56)
//
// Los dos pagos de KO dan 15% de retención con el mismo dividendo por acción,
// así que el 0,85 no es una suposición: sale de su propio historial. Lo que sí
// es aproximado es la fecha de abono (el proveedor da la fecha ex, no la de
// pago) y los centavos de redondeo del bróker — por eso queda marcado
// «estimado» y el dividendo real lo reemplaza.

/** Parte del dividendo bruto que llega a la billetera (retención del 15%). */
export const DIVIDEND_NET_FACTOR = 0.85

/** Días entre la fecha ex y el abono. En los pagos de Cas va de ~6 (AAPL) a ~27
 *  (TSM), y la mayoría cae entre 14 y 16 (KO, QQQ). Se usa 14: el monto es lo
 *  que importa, y la ventana de reemplazo (45 días) absorbe cualquier fecha real. */
export const DIVIDEND_CREDIT_LAG_DAYS = 14

/** Un dividendo real cargado hasta tantos días DESPUÉS de la fecha ex se
 *  entiende como el pago de ese evento y reemplaza a la estimación. */
export const DIVIDEND_MATCH_WINDOW_DAYS = 45

/** Eventos más viejos que esto no se estiman: ya los cargó el usuario o ya no vale la pena. */
export const DIVIDEND_MAX_AGE_DAYS = 60

export interface DividendEvent {
  ticker:           string
  ex_date:          string    // YYYY-MM-DD
  amount_per_share: number    // bruto, por acción
}

/** Un movimiento de acciones del usuario: compra (+) o venta (−). */
export interface ShareLot {
  ticker: string
  date:   string              // YYYY-MM-DD (fecha de ejecución)
  shares: number              // + compra, − venta
}

/** Movimiento de billetera que ya existe y es de tipo dividendo. */
export interface ExistingDividend {
  id:               string
  date:             string
  notes:            string | null
  estimated:        boolean
  dividend_ticker:  string | null
  dividend_ex_date: string | null
}

export interface DividendInsert {
  ticker:     string
  ex_date:    string
  date:       string          // fecha de abono estimada
  usd_amount: number
  shares:     number
  notes:      string
}

export interface DividendPlan {
  inserts:   DividendInsert[]
  deleteIds: string[]         // estimaciones que el dividendo real ya reemplazó
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

/** Acciones que tenías al empezar la fecha ex (compras ANTERIORES a esa fecha). */
export function sharesBeforeDate(lots: ShareLot[], ticker: string, exDate: string): number {
  let total = 0
  for (const l of lots) if (l.ticker === ticker && l.date < exDate) total += l.shares
  return Math.max(0, Math.round(total * 1e8) / 1e8)
}

/** Dividendo neto estimado en USD (2 decimales), o 0 si no llega ni a un centavo. */
export function estimateNetDividend(shares: number, amountPerShare: number): number {
  const net = Math.round(shares * amountPerShare * DIVIDEND_NET_FACTOR * 100) / 100
  return net >= 0.01 ? net : 0
}

/** Ticker de un dividendo cargado a mano: "Dividendo KO", "Dividendo TSM (…)". */
export function dividendTickerFromNotes(notes: string | null | undefined): string | null {
  const m = notes?.match(/Dividendo\s+([A-Z][A-Z0-9.\-]{0,9})/)
  return m ? m[1] : null
}

/**
 * Decide qué estimaciones crear y cuáles borrar para UN usuario.
 *
 *  - Crea una estimación por evento cuando ya pasó la fecha de abono, el usuario
 *    tenía acciones antes de la fecha ex y no hay ya un movimiento para ese pago.
 *  - Borra una estimación si el usuario cargó el dividendo real de ese ticker
 *    dentro de la ventana — nunca quedan los dos sumando.
 *  - Idempotente: correrlo de nuevo con el mismo estado no cambia nada.
 */
export function planDividendEstimates(args: {
  events:   DividendEvent[]
  lots:     ShareLot[]
  existing: ExistingDividend[]
  today:    string
}): DividendPlan {
  const { events, lots, existing, today } = args
  const inserts: DividendInsert[] = []
  const deleteIds: string[] = []
  const oldest = addDays(today, -DIVIDEND_MAX_AGE_DAYS)

  const real = existing.filter(e => !e.estimated)
  const estimates = existing.filter(e => e.estimated)

  for (const ev of events) {
    if (ev.ex_date < oldest) continue

    const windowEnd = addDays(ev.ex_date, DIVIDEND_MATCH_WINDOW_DAYS)
    const hasReal = real.some(r =>
      dividendTickerFromNotes(r.notes) === ev.ticker && r.date >= ev.ex_date && r.date <= windowEnd)

    const mine = estimates.filter(e => e.dividend_ticker === ev.ticker && e.dividend_ex_date === ev.ex_date)
    if (hasReal) {
      for (const e of mine) deleteIds.push(e.id)
      continue
    }
    if (mine.length > 0) continue

    const credit = addDays(ev.ex_date, DIVIDEND_CREDIT_LAG_DAYS)
    if (credit > today) continue

    const shares = sharesBeforeDate(lots, ev.ticker, ev.ex_date)
    if (shares <= 0) continue
    const net = estimateNetDividend(shares, ev.amount_per_share)
    if (net <= 0) continue

    inserts.push({
      ticker: ev.ticker, ex_date: ev.ex_date, date: credit, usd_amount: net, shares,
      notes: `Dividendo ${ev.ticker} (estimado)`,
    })
  }
  return { inserts, deleteIds }
}
