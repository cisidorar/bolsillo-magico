import { registerRecurringForAllUsers } from '@/lib/auto-register-core'
import { NextResponse } from 'next/server'
import { createClient as createAdminClient, type SupabaseClient } from '@supabase/supabase-js'
import { syncTicker, readCandles } from '@/lib/price-providers'
import { analyze, positionSizeUsd, type TechnicalAnalysis, type PriceZone } from '@/lib/technical'
import { computeAndSnapshotNetWorth, reconcileClosedMonthDebt } from '@/lib/net-worth'
import { computeConviction, isActionableBuyNow, computeMarketRegime, riskRewardRatio, type ConvictionTier, type MarketRegime } from '@/lib/conviction'
import { backtestSignals, type LabelStat } from '@/lib/signal-backtest'
import { extractFlags, momentum12_1 } from '@/lib/signal-research'
import { getNowChile } from '@/lib/utils'
import { nextFomcMeeting, fedRateSentence } from '@/lib/market-week'
import { computeRatePath } from '@/lib/rate-path'
import { fetchAllMacroSeries } from '@/lib/macro-fetch'
import { invokeEdgeFunction } from '@/lib/invoke-edge-function'
import { cashFromTotals } from '@/lib/wallet-cash'
import { computeThemeExposure, checkThemeCap } from '@/lib/theme-exposure'
import { cautionStreak, cautionNote, type CautionDay } from '@/lib/caution-streak'
import { NYSE_HOLIDAYS, todayEt, isNyseTradingDay } from '@/lib/nyse-calendar'
import { planDividendEstimates, type DividendEvent, type ShareLot, type ExistingDividend } from '@/lib/dividends'

// ── Cron diario: sincroniza OHLCV + arma las señales del digest diario ───────
// Programado en vercel.json (22:30 UTC ≈ post-cierre NYSE). Protegido con
// CRON_SECRET (Vercel lo manda como Authorization: Bearer <secret>).
// Usa service role para escribir sin sesión de usuario.
//
// analyze() vive acá (Node/Next) y no en la Edge Function de Supabase (Deno) a
// propósito: es la única fuente de verdad del cálculo técnico — la Edge
// Function que envía el correo (notify-watchlist-digest) solo lee daily_signals
// y arma el HTML, no recalcula nada.

export const maxDuration = 60
// Gotcha documentado por Vercel para crons que "no aparecen" en los logs:
// sin esto Next puede servir una respuesta cacheada de una invocación
// anterior en vez de correr el handler de nuevo cada vez.
// https://vercel.com/kb/guide/troubleshooting-vercel-cron-jobs
export const dynamic = 'force-dynamic'

function fmtUSD(n: number): string {
  return 'US$' + n.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// ── Días hábiles NYSE ─────────────────────────────────────────────────────────
// Sin esto, un cron que corre todos los días (fines de semana incluidos)
// termina reescribiendo daily_signals con el precio de cierre del viernes bajo
// la fecha del sábado/domingo — y el digest manda un correo con "novedades"
// que en realidad son de dos días atrás. Se corta acá, antes de sincronizar
// nada: ni se gastan cupos de las APIs de precios ni se generan señales.
// La lista de feriados vive en lib/nyse-calendar.ts (sep 2026: antes estaba
// duplicada acá — ver ese archivo para el porqué, incluye el bug real que
// motivó unificarla). Actualizar ESE archivo antes de cada año nuevo.
function isTradingDay(): boolean {
  const dateStr = todayEt()
  const y = Number(dateStr.slice(0, 4))
  if (!NYSE_HOLIDAYS[y]) {
    console.error(`[cron/sync-prices] ⚠ Sin feriados NYSE cargados para ${y}: el cron correrá también en feriados y el digest puede reportar "novedades" viejas. Actualizar lib/nyse-calendar.ts.`)
    return true
  }
  return isNyseTradingDay(dateStr)
}

interface WatchlistRow {
  id:               string
  user_id:          string
  ticker:           string
  target_price:     number | null
  target_direction: 'above' | 'below' | null
  target_notified:  boolean
}

interface SignalRow {
  user_id:    string
  ticker:     string
  kind:       'buy' | 'sell' | 'caution' | 'target' | 'hold'
  message:    string
  price:      number
  change_pct: number
  strong:     boolean
  watch:      boolean
  // Convicción/zona de precio (jul 2026): mismo número y misma etiqueta que
  // ConvictionChip/PriceZoneChip en la app — antes el digest solo mandaba el
  // gatillo técnico puro (kind='buy') sin este contexto, y un ticker con
  // gatillo pero convicción baja ("Caro") se veía en el correo con el mismo
  // peso que la mejor compra del día real. Se llenan después de armar la fila
  // (computeDailySignals), quedan null si por lo que sea no se pudo calcular.
  conviction_score?: number | null
  conviction_tier?:  ConvictionTier | null
  price_zone?:       PriceZone | null
}

/** Frase corta de estado para tickers en neutral — para "el resto de tu lista"
 *  del digest, que ahora muestra TODA la watchlist, no solo lo accionable. */
function holdLabel(analysis: TechnicalAnalysis): string {
  if (analysis.signals.some(s => s.kind === 'range_squeeze'))   return 'dentro de rango'
  if (analysis.signals.some(s => s.kind === 'near_support'))    return 'cerca de soporte'
  if (analysis.signals.some(s => s.kind === 'near_resistance')) return 'cerca de resistencia'
  if (analysis.trend.aboveSma200 === true)  return 'tendencia estable'
  if (analysis.trend.aboveSma200 === false) return 'consolidando'
  return 'lateral'
}

/** Descripción larga (título + detalle, ya en lenguaje cotidiano) del gatillo
 *  técnico más relevante detrás de una señal de compra/venta — para que el
 *  digest y "Para revisar hoy" digan POR QUÉ, no solo repitan la palabra
 *  "Compra"/"Venta" que ya está en el badge. Antes esto solo se llamaba para
 *  señales "fuertes"; una señal normal (compra/venta sin "fuerte") mostraba
 *  literalmente `analysis.rating.action` — el mismo texto del badge de
 *  arriba, cero información nueva (detectado por Cas con un correo real:
 *  "SEÑAL DE VENTA" seguido de "Venta" abajo). Cae a la etiqueta corta del
 *  rating solo si de verdad no hay ningún gatillo con el tono esperado. */
function signalDetail(analysis: TechnicalAnalysis, tone: 'mint' | 'coral'): string {
  const sig = analysis.signals.find(s => s.trigger && s.tone === tone) ?? analysis.signals.find(s => s.tone === tone)
  return sig ? `${sig.title}. ${sig.detail}` : analysis.rating.action
}

/** Señales de rating (compra/venta/toma de ganancias/mantener) + precio
 *  objetivo, para un ticker ya analizado, cruzado contra cada fila de
 *  watchlist que lo sigue. Genera SIEMPRE una fila "primaria" por ticker
 *  (buy/sell/caution/hold, mutuamente excluyentes) — el digest ahora muestra
 *  la watchlist completa, no solo lo accionable — más una fila 'target'
 *  aparte si corresponde (evento independiente, puede coexistir con la primaria). */
function buildSignals(
  analysis:  TechnicalAnalysis,
  wlRows:    WatchlistRow[],
  ownedByUser: Set<string>,   // `${user_id}:${ticker}`
  changePct: number,
  // ago 2026 (bug reportado por Cas con capturas: INTC/SOXL con "SEÑAL DE
  // COMPRA" en el correo mientras la app mostraba el chip "Toma de
  // ganancias" para el MISMO ticker el MISMO día — "en una parte dice
  // vende y en el correo compra"). La causa: este correo decidía 'buy'
  // mirando solo analysis.rating.label (gatillo técnico puro), mientras
  // Radar.tsx (actionFlag) decide 'buy' con isActionableBuyNow(conviction,
  // regime) y 'caution' con analysis.sell.some(t => t.now) — el hotZone
  // completo (RSI sobrecomprado, distancia a la media, divergencia bajista,
  // no solo `caution`). Dos criterios distintos para la misma pregunta. Se
  // alinea acá al criterio de la app — mismo ticker, mismo día, misma
  // respuesta en los dos canales.
  conviction: ReturnType<typeof computeConviction> | null,
  marketRegime: MarketRegime | null,
): { signals: SignalRow[]; notifiedIds: string[] } {
  const signals: SignalRow[] = []
  const notifiedIds: string[] = []

  const l = analysis.rating.label
  const isBuy   = conviction !== null && isActionableBuyNow(analysis, conviction, marketRegime)
  const isSell  = l === 'venta' || l === 'venta_fuerte'
  const sellNow = analysis.sell.some(t => t.now)

  for (const row of wlRows) {
    const owned = ownedByUser.has(`${row.user_id}:${row.ticker}`)
    const base = { user_id: row.user_id, ticker: row.ticker, price: analysis.price, change_pct: changePct }

    // Mismo orden de prioridad que actionFlag() en Radar.tsx: buy > sell > caution > hold.
    if (isBuy) {
      const strong = conviction!.tier === 'compra_fuerte'
      signals.push({ ...base, kind: 'buy', strong, watch: false, message: signalDetail(analysis, 'mint') })
    } else if (owned && isSell) {
      const strong = l === 'venta_fuerte'
      signals.push({ ...base, kind: 'sell', strong, watch: false, message: signalDetail(analysis, 'coral') })
    } else if (owned && sellNow) {
      signals.push({ ...base, kind: 'caution', strong: false, watch: true, message: `Débil · ${holdLabel(analysis)}` })
    } else {
      signals.push({ ...base, kind: 'hold', strong: false, watch: analysis.watch.length > 0, message: holdLabel(analysis) })
    }

    // Precio objetivo: evento único — se avisa una vez y se marca target_notified.
    if (row.target_price !== null && !row.target_notified) {
      const dir     = row.target_direction ?? (owned ? 'above' : 'below')
      const reached = dir === 'above' ? analysis.price >= row.target_price : analysis.price <= row.target_price
      if (reached) {
        const verbo = dir === 'above' ? 'subió' : 'bajó'
        signals.push({
          ...base, kind: 'target', strong: true, watch: false,
          message: `Llegó a tu precio de ${owned ? 'salida' : 'entrada'}: ${verbo} a ${fmtUSD(row.target_price)}`,
        })
        notifiedIds.push(row.id)
      }
    }
  }

  return { signals, notifiedIds }
}

// ── FX USD/CLP para el snapshot de patrimonio ────────────────────────────────
// Antes, USDCLP en price_cache solo se refrescaba cuando un usuario abría
// /inversiones (vía /api/stock-price) — si el snapshot corre desde el cron
// sin que nadie haya abierto la app ese día, usaba un FX potencialmente viejo
// o inexistente y las acciones quedaban sin valorizar (stocksPriced=false).
//
// ago 2026 (Cas, "Acciones no sumadas" permanente en Patrimonio pese a
// clickear "Actualizar precios ahora" una y otra vez): la causa real es que
// Frankfurter usa las tasas de referencia del BCE, que NO publican CLP —
// `d.rates?.CLP` siempre venía undefined, esta función (y su gemela en
// /api/stock-price) llevaban desde que existen fallando en silencio y
// price_cache nunca tuvo una fila 'USDCLP'. Se cambia a mindicador.cl/api/dolar
// (dólar observado, Banco Central de Chile) — mismo proveedor sin API key que
// ya usa lib/cl-indicators.ts para UF/IPC, y de paso es la tasa "oficial"
// chilena en vez de una cruzada vía EUR.
//
// Dic 2026 (21 y 22-dic: FUNCTION_INVOCATION_TIMEOUT, sin precios, gráfico ni
// señales ese día): este fetch era el PRIMER paso del cron y no tenía techo de
// tiempo. Cuando mindicador.cl no responde, la llamada queda colgada hasta que
// Vercel mata la función a los 60s — sin que corra nada de lo que viene después
// (el try/catch no ayuda: no hay excepción, solo espera). /api/stock-price ya
// tenía este mismo techo (FX_TIMEOUT); acá se había quedado afuera. Con 5s, el
// peor caso es perder el refresco del dólar de ese día (se reintenta mañana).
const USDCLP_TIMEOUT_MS = 5_000

async function refreshUsdClp(supabase: SupabaseClient): Promise<void> {
  try {
    const r = await fetch('https://mindicador.cl/api/dolar', { cache: 'no-store', signal: AbortSignal.timeout(USDCLP_TIMEOUT_MS) })
    if (!r.ok) return
    const d = await r.json()
    const price = d?.serie?.[0]?.valor as number | undefined
    if (!price) return
    const { error } = await supabase.from('price_cache').upsert(
      { ticker: 'USDCLP', price, change_pct: 0, name: 'USD/CLP', history7d: null, fetched_at: new Date().toISOString() },
      { onConflict: 'ticker' },
    )
    if (error) console.error('[sync-prices] usdclp cache error:', error.message)
  } catch (err) {
    console.error('[sync-prices] refreshUsdClp falló:', err)
  }
}

// ── Aviso "la Fed decide tasas en 7 días" (a pedido de Cas, jul 2026) ────────
// Corre TODOS los días, no solo días hábiles NYSE (a diferencia del resto de
// este cron) — el calendario de la Fed no respeta el mercado de acciones, y
// el aviso tiene que existir 7 días antes sin importar si eso cae un fin de
// semana. Barato: nextFomcMeeting() es aritmética de fechas, y
// fetchAllMacroSeries() ya cachea 24h en price_cache.
//
// Se persiste (no se manda el correo desde acá): notify-fomc-reminder (Edge
// Function, Deno) lee esta fila y arma el HTML — mismo split que
// weekly_reports/daily_decisions, porque Deno no puede importar
// lib/market-week.ts ni lib/rate-path.ts.
async function updateFomcAlert(supabase: SupabaseClient): Promise<{ meetingDate: string } | null> {
  try {
    const { dateStr: todayCL } = getNowChile()
    const meetingDate = nextFomcMeeting(todayCL, 7)
    if (!meetingDate) return null

    const macro   = await fetchAllMacroSeries(supabase)
    const dffObs  = macro.DFF?.observations ?? []
    const dgs2Obs = macro.DGS2?.observations ?? []
    if (dffObs.length === 0) return null   // sin FRED_API_KEY o sin datos: no hay frase que mandar

    const ratePath = dgs2Obs.length > 0
      ? computeRatePath(dgs2Obs[dgs2Obs.length - 1].value, dffObs[dffObs.length - 1].value)
      : null
    const sentence = fedRateSentence(dffObs, ratePath)
    if (!sentence) return null

    const { error } = await supabase.from('fomc_alerts').upsert({
      meeting_date:  meetingDate,
      sentence,
      direction:     ratePath?.direction ?? 'estable',
      implied_moves: ratePath?.impliedMoves ?? 0,
      computed_at:   new Date().toISOString(),
    }, { onConflict: 'meeting_date' })
    if (error) { console.error('[sync-prices] fomc_alerts upsert error:', error.message); return null }

    return { meetingDate }
  } catch (err) {
    console.error('[sync-prices] updateFomcAlert falló:', err)
    return null
  }
}

// ── Dividendos estimados (dic 2026) ──────────────────────────────────────────
// Racional abona los dividendos a la billetera y cada uno había que cargarlo a
// mano. Acá se registran como estimados (acciones antes de la fecha ex ×
// dividendo por acción × 0,85 — ver lib/dividends.ts) y se reemplazan solos
// cuando el usuario carga el real. Va ANTES del snapshot de cartera: el saldo
// de billetera de ese snapshot ya los incluye. Nunca debe frenar el cron.
async function registerEstimatedDividends(supabase: SupabaseClient): Promise<{ inserted: number; removed: number }> {
  try {
    const today = todayEt()
    const since = new Date(new Date(today + 'T12:00:00').getTime() - 90 * 86_400_000).toISOString().slice(0, 10)
    const [{ data: evRows }, { data: buyRows }, { data: sellRows }, { data: divRows }] = await Promise.all([
      supabase.from('dividend_events').select('ticker, ex_date, amount_per_share').gte('ex_date', since),
      supabase.from('stock_purchases').select('user_id, ticker, shares, purchase_date'),
      supabase.from('stock_sales').select('user_id, ticker, shares_sold, sale_date'),
      supabase.from('usd_purchases').select('id, user_id, purchase_date, notes, estimated, dividend_ticker, dividend_ex_date').eq('kind', 'dividend'),
    ])
    const events: DividendEvent[] = (evRows ?? []).map(r => ({
      ticker: r.ticker as string, ex_date: r.ex_date as string, amount_per_share: Number(r.amount_per_share),
    }))
    if (events.length === 0) return { inserted: 0, removed: 0 }

    const lotsByUser = new Map<string, ShareLot[]>()
    const push = (u: string, l: ShareLot) => { const a = lotsByUser.get(u) ?? []; a.push(l); lotsByUser.set(u, a) }
    for (const r of buyRows ?? []) push(r.user_id as string, { ticker: r.ticker as string, date: r.purchase_date as string, shares: Number(r.shares) })
    for (const r of sellRows ?? []) push(r.user_id as string, { ticker: r.ticker as string, date: r.sale_date as string, shares: -Number(r.shares_sold) })

    const existingByUser = new Map<string, ExistingDividend[]>()
    for (const r of divRows ?? []) {
      const a = existingByUser.get(r.user_id as string) ?? []
      a.push({
        id: r.id as string, date: r.purchase_date as string, notes: (r.notes as string | null) ?? null,
        estimated: Boolean(r.estimated), dividend_ticker: (r.dividend_ticker as string | null) ?? null,
        dividend_ex_date: (r.dividend_ex_date as string | null) ?? null,
      })
      existingByUser.set(r.user_id as string, a)
    }

    let inserted = 0, removed = 0
    for (const [userId, lots] of lotsByUser) {
      const plan = planDividendEstimates({ events, lots, existing: existingByUser.get(userId) ?? [], today })
      if (plan.deleteIds.length > 0) {
        const { error } = await supabase.from('usd_purchases').delete().in('id', plan.deleteIds).eq('user_id', userId).eq('estimated', true)
        if (error) console.error('[sync-prices] borrar dividendos estimados falló:', error.message)
        else removed += plan.deleteIds.length
      }
      if (plan.inserts.length > 0) {
        const { error } = await supabase.from('usd_purchases').upsert(
          plan.inserts.map(i => ({
            user_id: userId, kind: 'dividend', usd_amount: i.usd_amount, total_paid_clp: null,
            purchase_date: i.date, notes: i.notes, estimated: true,
            dividend_ticker: i.ticker, dividend_ex_date: i.ex_date,
          })),
          { onConflict: 'user_id,dividend_ticker,dividend_ex_date', ignoreDuplicates: true },
        )
        if (error) console.error('[sync-prices] registrar dividendos estimados falló:', error.message)
        else inserted += plan.inserts.length
      }
    }
    return { inserted, removed }
  } catch (err) {
    console.error('[sync-prices] dividendos estimados falló:', err instanceof Error ? err.message : err)
    return { inserted: 0, removed: 0 }
  }
}

// ── P1/F4 fix: snapshot de patrimonio neto desde el cron (no depende de que
// el usuario abra /analisis). Corre TODOS los días (a diferencia del sync de
// precios, que se salta fines de semana/feriados NYSE) porque el usuario
// puede agregar ahorros, depósitos o pagar cuotas cualquier día — y cada día
// sin snapshot es historia perdida para siempre (los meses pasados quedan
// congelados). computeAndSnapshotNetWorth ya protege el caso sin precio/FX
// en caché (no persiste un mes subvalorado).
async function snapshotAllNetWorths(supabase: SupabaseClient): Promise<{ ok: number; failed: number }> {
  const [{ data: stockUsers }, { data: savingsUsers }, { data: depositUsers }, { data: usdUsers }] = await Promise.all([
    supabase.from('stock_positions').select('user_id'),
    supabase.from('savings_accounts').select('user_id'),
    supabase.from('term_deposits').select('user_id'),
    supabase.from('usd_purchases').select('user_id'),
  ])
  const userIds = new Set<string>([
    ...(stockUsers ?? []).map(r => r.user_id as string),
    ...(savingsUsers ?? []).map(r => r.user_id as string),
    ...(depositUsers ?? []).map(r => r.user_id as string),
    ...(usdUsers ?? []).map(r => r.user_id as string),
  ])

  const { now } = getNowChile()
  let ok = 0, failed = 0
  for (const userId of userIds) {
    try {
      await computeAndSnapshotNetWorth(supabase, userId, now)
      // Ventana de gracia: el usuario carga gastos ~1 vez por semana, fechados
      // al día real — la última semana de un mes puede no estar cargada al
      // cierre. Corrige debt_clp/net_clp del mes recién cerrado durante los
      // primeros días del mes siguiente, sin tocar los activos ya congelados.
      await reconcileClosedMonthDebt(supabase, userId, now)
      ok++
    } catch (err) {
      failed++
      console.error(`[sync-prices] snapshot patrimonio falló para user ${userId}:`, err)
    }
  }
  return { ok, failed }
}

// ── Curva diaria del valor de la cartera (pedido de Cas, ago 2026) ──────────
// A diferencia de computePortfolioHistory (lib/portfolio-history.ts), que
// RECONSTRUYE el pasado con las posiciones de HOY hacia atrás, esto guarda el
// valor REAL del día: posiciones al cierre de HOY + saldo de billetera
// disponible HOY. Mismo cálculo que "Valor del portafolio"/"Billetera" en
// Radar.tsx (portfolioValueUsd = totalValueUsd + max(0, walletAvailable)) —
// portado acá porque ese cálculo vive en un client component con `quotes` en
// vivo, y el cron necesita la versión server-side con el cierre del día.
// Corre solo en días hábiles NYSE (después del sync de precios de este mismo
// run, así `price_history` ya tiene el cierre de hoy) — no tiene sentido
// duplicar el mismo punto en fines de semana/feriados, cuando nada cambió.
async function snapshotAllPortfolioValues(supabase: SupabaseClient, syncedTickers: string[]): Promise<{ ok: number; failed: number }> {
  const [{ data: posRows }, { data: usdRows }, { data: buyRows }] = await Promise.all([
    supabase.from('stock_positions').select('user_id, ticker, shares, avg_cost_usd, wallet_cost_usd'),
    supabase.from('usd_purchases').select('user_id, usd_amount, kind'),
    supabase.from('stock_purchases').select('user_id, total_paid_usd'),
  ])
  const positions = (posRows ?? []) as { user_id: string; ticker: string; shares: number; avg_cost_usd: number; wallet_cost_usd: number | null }[]
  if (positions.length === 0) return { ok: 0, failed: 0 }

  const userIds = [...new Set(positions.map(p => p.user_id))]

  // Cierre más reciente por ticker — ya sincronizado arriba en este mismo run,
  // se lee de price_history en vez de price_cache porque este último solo se
  // actualiza para tickers en watchlist (computeDailySignals), no para todas
  // las posiciones de todos los usuarios.
  const { data: priceRows } = await supabase
    .from('price_history')
    .select('ticker, date, close')
    .in('ticker', syncedTickers)
    .order('date', { ascending: false })
  const priceByTicker = new Map<string, number>()
  for (const r of (priceRows ?? []) as { ticker: string; close: number }[]) {
    if (!priceByTicker.has(r.ticker)) priceByTicker.set(r.ticker, Number(r.close))
  }

  const walletByUser = new Map<string, number>()
  for (const r of (usdRows ?? []) as { user_id: string; usd_amount: number }[]) {
    walletByUser.set(r.user_id, (walletByUser.get(r.user_id) ?? 0) + Number(r.usd_amount))
  }
  // Lo GASTADO en compras — ver lib/wallet-cash.ts. Restar el costo de las
  // posiciones abiertas (lo que hacía antes) dejaba de descontar apenas se
  // cerraba una posición, e inflaba el efectivo guardado en el snapshot.
  const spentByUser = new Map<string, number>()
  for (const r of (buyRows ?? []) as { user_id: string; total_paid_usd: number }[]) {
    spentByUser.set(r.user_id, (spentByUser.get(r.user_id) ?? 0) + Number(r.total_paid_usd))
  }

  const { dateStr: today } = getNowChile()
  const rows: { user_id: string; snapshot_date: string; stocks_value_usd: number; wallet_usd: number; total_usd: number; cost_basis_usd: number }[] = []
  let failed = 0

  for (const userId of userIds) {
    try {
      const userPositions = positions.filter(p => p.user_id === userId)
      const stocksValueUsd = userPositions.reduce((s, p) => s + Number(p.shares) * (priceByTicker.get(p.ticker) ?? Number(p.avg_cost_usd)), 0)
      // sep 2026 (Cas: "me gustaría que la línea gris fuera lo invertido"): lo
      // que costaron las posiciones abiertas hoy. Se guarda día a día porque
      // NO se puede reconstruir hacia atrás — hay posiciones legacy sin fila
      // en stock_purchases, así que sumar compras menos ventas da muy por
      // debajo del costo real (ver la migración 20260903).
      const costBasisUsd   = userPositions.reduce((s, p) => s + Number(p.shares) * Number(p.avg_cost_usd), 0)
      const walletUsdBase  = walletByUser.get(userId) ?? 0
      const walletAvailable = cashFromTotals(walletUsdBase, spentByUser.get(userId) ?? 0)
      const walletUsd = Math.max(0, walletAvailable ?? 0)
      rows.push({
        user_id: userId,
        snapshot_date: today,
        stocks_value_usd: Math.round(stocksValueUsd * 100) / 100,
        wallet_usd:       Math.round(walletUsd * 100) / 100,
        total_usd:        Math.round((stocksValueUsd + walletUsd) * 100) / 100,
        cost_basis_usd:   Math.round(costBasisUsd * 100) / 100,
      })
    } catch (err) {
      failed++
      console.error(`[sync-prices] portfolio snapshot falló para user ${userId}:`, err)
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase.from('portfolio_snapshots').upsert(rows, { onConflict: 'user_id,snapshot_date' })
    if (error) { console.error('[sync-prices] portfolio_snapshots upsert error:', error.message); return { ok: 0, failed: rows.length } }
  }
  return { ok: rows.length, failed }
}

// ── Trailing stop por posición (ratchet: solo sube) ─────────────────────────
// El alarm del análisis se recalcula cada día y puede BAJAR si bajan sus
// insumos (soportes/SMA50/chandelier). Para proteger ganancias de verdad, el
// trailing persistido en stock_positions.trail_stop_usd toma el máximo entre
// lo guardado y el alarm del día: nunca retrocede mientras la posición viva.
// (Se resetea al comprar más — eso lo hace el cliente, no este cron.)
async function updateTrailingStops(supabase: SupabaseClient): Promise<{ updated: number; skipped: number }> {
  const { data: pos } = await supabase
    .from('stock_positions')
    .select('id, ticker, trail_stop_usd')
  const rows = (pos ?? []) as { id: string; ticker: string; trail_stop_usd: number | null }[]
  if (rows.length === 0) return { updated: 0, skipped: 0 }

  const alarmByTicker = new Map<string, number | null>()
  for (const ticker of new Set(rows.map(r => r.ticker))) {
    try {
      const candles = await readCandles(supabase, ticker)
      if (candles.closes.length < 30) { alarmByTicker.set(ticker, null); continue }
      alarmByTicker.set(ticker, analyze(candles).alarm)
    } catch (err) {
      console.error(`[sync-prices] trailing stop: analyze() falló para ${ticker}:`, err)
      alarmByTicker.set(ticker, null)
    }
  }

  let updated = 0, skipped = 0
  for (const row of rows) {
    const alarm = alarmByTicker.get(row.ticker) ?? null
    if (alarm === null) { skipped++; continue }
    const current = row.trail_stop_usd !== null ? Number(row.trail_stop_usd) : null
    const next = current !== null ? Math.max(current, alarm) : alarm
    if (current !== null && next <= current + 0.005) { skipped++; continue }   // sin cambio: no escribir
    const { error } = await supabase
      .from('stock_positions')
      .update({ trail_stop_usd: Math.round(next * 100) / 100 })
      .eq('id', row.id)
    if (error) { console.error(`[sync-prices] trail_stop update error (${row.ticker}):`, error.message); skipped++ }
    else updated++
  }
  return { updated, skipped }
}

async function appendCautionStreaks(supabase: SupabaseClient, signals: SignalRow[]): Promise<void> {
  try {
    const cautions = signals.filter(r => r.kind === 'caution')
    if (cautions.length === 0) return
    const { dateStr: today } = getNowChile()
    const since = new Date(new Date(today + 'T12:00:00').getTime() - 75 * 86_400_000).toISOString().slice(0, 10)
    const { data } = await supabase
      .from('daily_signals')
      .select('user_id, ticker, signal_date, price')
      .eq('kind', 'caution')
      .gte('signal_date', since)
      .lt('signal_date', today)
      .in('user_id', [...new Set(cautions.map(r => r.user_id))])
    const prior = new Map<string, CautionDay[]>()
    for (const r of (data ?? []) as { user_id: string; ticker: string; signal_date: string; price: number }[]) {
      const k = `${r.user_id}:${r.ticker}`
      const arr = prior.get(k) ?? []
      arr.push({ date: r.signal_date, price: Number(r.price) })
      prior.set(k, arr)
    }
    for (const row of cautions) {
      const note = cautionNote(cautionStreak(prior.get(`${row.user_id}:${row.ticker}`) ?? [], today, row.price))
      if (note) row.message = `${row.message}. ${note}`
    }
  } catch (err) {
    console.error('[sync-prices] appendCautionStreaks falló:', err)
  }
}

// ── Splits (nov 2026, caso SNDK 8×1) ─────────────────────────────────────────
// syncTicker() recarga el historial ajustado y deja un marcador `{SYM}_SPLIT` en
// price_cache (factor en `price`, fecha del primer día post-split en `name`).
// apply_stock_split() ajusta acciones/costo/alarma de cada usuario una sola
// vez por (ticker, fecha): llamarla de nuevo con el mismo marcador no hace nada.
async function applyPendingSplits(supabase: SupabaseClient): Promise<{ applied: number }> {
  try {
    const { data } = await supabase.from('price_cache').select('ticker, price, name').like('ticker', '%_SPLIT')
    let applied = 0
    for (const m of (data ?? []) as { ticker: string; price: number; name: string | null }[]) {
      if (!m.ticker.endsWith('_SPLIT') || !m.name || !(Number(m.price) > 0)) continue
      const { data: n, error } = await supabase.rpc('apply_stock_split', {
        p_ticker: m.ticker.slice(0, -'_SPLIT'.length), p_date: m.name, p_factor: Number(m.price),
      })
      if (error) { console.error(`[sync-prices] apply_stock_split ${m.ticker}:`, error.message); continue }
      if (Number(n) > 0) { applied += Number(n); console.log(`[sync-prices] split ${m.ticker} (${m.price}×): ${n} posiciones ajustadas`) }
    }
    return { applied }
  } catch (err) {
    console.error('[sync-prices] applyPendingSplits falló:', err)
    return { applied: 0 }
  }
}

async function computeDailySignals(supabase: SupabaseClient) {
  const [{ data: wl }, { data: pos }] = await Promise.all([
    supabase.from('watchlist').select('id, user_id, ticker, target_price, target_direction, target_notified'),
    supabase.from('stock_positions').select('user_id, ticker'),
  ])
  const wlRows = (wl ?? []) as WatchlistRow[]
  const ownedByUser = new Set((pos ?? []).map(p => `${p.user_id}:${p.ticker}`))

  // Un ticker puede seguirlo más de un usuario — analyze() se corre 1 sola vez por ticker.
  const tickers = [...new Set(wlRows.map(r => r.ticker))]

  const allSignals: SignalRow[] = []
  const allNotifiedIds: string[] = []
  // Se reutiliza para la decisión de portafolio (computeDailyDecisions) — evita
  // recalcular analyze() por segunda vez para los mismos tickers.
  const analysesByTicker = new Map<string, TechnicalAnalysis>()
  // Para sincronizar price_cache con los precios de cierre EOD después del loop
  const changePctByTicker = new Map<string, number>()
  const mom12_1ByTicker = new Map<string, number | null>()
  // D1 (roadmap de calidad de decisión): track record por ticker, calculado
  // UNA vez por ticker por día acá (no por usuario) y reutilizado en
  // computeDailyDecisions — antes ese 20% del score se pasaba en null en
  // TODO lado porque backtestSignals() es caro y solo corría on-demand.
  const statsByTicker = new Map<string, LabelStat[]>()
  const statRows: {
    ticker: string; label: string; count: number
    hit_rate_20: number | null; avg_return_20: number | null; avg_return_60: number | null; avg_excess_20: number | null
  }[] = []

  // sep 2026 (Cas: "es posible correr el análisis?" — daily_signals llevaba 2
  // días sin actualizarse): este loop era secuencial — un `await readCandles`
  // (ida y vuelta a Supabase) por ticker, uno detrás de otro. Con ~24 tickers
  // en watchlist, esa latencia de red sumada sola ya se comía una parte
  // importante del presupuesto que SYNC_BUDGET_MS (más arriba) dejaba
  // reservado para este paso — confirmado con un FUNCTION_INVOCATION_TIMEOUT
  // real en producción incluso DESPUÉS de acotar el paso de sincronización.
  // readCandles es I/O (red), no CPU — corre en paralelo igual que el paso de
  // sync de tickers, en vez de pagar esa latencia 24 veces seguidas.
  // Nov 2026: el track record se mide contra SPY (¿le ganó al mercado?), no
  // contra cero — se lee una sola vez y se comparte entre todos los tickers.
  const spyCandles = await readCandles(supabase, 'SPY').catch(() => null)

  const perTicker = await Promise.all(tickers.map(async (ticker) => {
    try {
      const candles = await readCandles(supabase, ticker)
      if (candles.closes.length < 30) return null   // sin historia suficiente, no se puede opinar
      const analysis = analyze(candles)
      const closes = candles.closes
      const changePct = closes.length >= 2
        ? Math.round(((closes[closes.length - 1] - closes[closes.length - 2]) / closes[closes.length - 2]) * 1000) / 10
        : 0

      // Track record: solo tiene sentido con suficiente historia para el
      // backtest (MIN_HISTORY de lib/signal-backtest.ts, ~260 ruedas) — con
      // menos, backtestSignals() ya devuelve stats vacíos, así que se salta
      // el cómputo (CPU) directamente en vez de gastarlo para nada.
      let stats: LabelStat[] | null = null
      const statRowsForTicker: typeof statRows = []
      if (candles.closes.length >= 260) {
        try {
          const { stats: s } = backtestSignals(candles, ticker === 'SPY' ? null : spyCandles)
          if (s.length > 0) {
            stats = s
            for (const row of s) {
              statRowsForTicker.push({
                ticker, label: row.label, count: row.count,
                hit_rate_20: row.hitRate20, avg_return_20: row.avgReturn20, avg_return_60: row.avgReturn60, avg_excess_20: row.avgExcess20 ?? null,
              })
            }
          }
        } catch (err) {
          console.error(`[sync-prices] backtestSignals() falló para ${ticker}:`, err)
        }
      }
      return { ticker, analysis, changePct, stats, statRowsForTicker, mom12_1: momentum12_1(closes, closes.length - 1) }
    } catch (err) {
      console.error(`[sync-prices] analyze() falló para ${ticker}:`, err)
      return null
    }
  }))

  for (const r of perTicker) {
    if (!r) continue
    analysesByTicker.set(r.ticker, r.analysis)
    changePctByTicker.set(r.ticker, r.changePct)
    mom12_1ByTicker.set(r.ticker, r.mom12_1)
    if (r.stats) {
      statsByTicker.set(r.ticker, r.stats)
      statRows.push(...r.statRowsForTicker)
    }
  }

  // Convicción/zona de precio por ticker (jul 2026) — se calcula UNA vez por
  // ticker (no por usuario: computeConviction solo depende de analysis/stats/
  // spyReturn6m, ninguno de los tres es específico de un usuario) y se pega a
  // cada fila de daily_signals ya armada, antes del upsert. Mismo cálculo que
  // usa computeDailyDecisions más abajo — se comparte vía convictionByTicker
  // para no recalcularlo por usuario también ahí.
  const { spyReturn6m, marketRegime } = await computeSpyContext(supabase, analysesByTicker)
  const convictionByTicker = new Map<string, ReturnType<typeof computeConviction>>()
  for (const [ticker, analysis] of analysesByTicker) {
    convictionByTicker.set(ticker, computeConviction(analysis, statsByTicker.get(ticker) ?? null, spyReturn6m))
  }

  await recordSignalSnapshots(supabase, analysesByTicker, convictionByTicker, marketRegime, mom12_1ByTicker)

  // buildSignals corre DESPUÉS de tener convictionByTicker/marketRegime (no
  // en el loop de arriba) porque 'buy' ahora depende de isActionableBuyNow,
  // que necesita la convicción — mismo criterio que usa Radar.tsx (actionFlag)
  // para el chip de la app. Antes 'buy' se decidía solo con el gatillo técnico
  // crudo (analysis.rating.label), sin convicción ni régimen de mercado.
  for (const [ticker, analysis] of analysesByTicker) {
    const rowsForTicker = wlRows.filter(r => r.ticker === ticker)
    const { signals, notifiedIds } = buildSignals(
      analysis, rowsForTicker, ownedByUser, changePctByTicker.get(ticker) ?? 0,
      convictionByTicker.get(ticker) ?? null, marketRegime,
    )
    allSignals.push(...signals)
    allNotifiedIds.push(...notifiedIds)
  }

  // Precaución que se repite (nov 2026, lib/caution-streak.ts): un mismo mensaje
  // 31 días seguidos no informa; cuánto lleva y qué hizo el precio, sí.
  await appendCautionStreaks(supabase, allSignals)

  for (const row of allSignals) {
    const c = convictionByTicker.get(row.ticker)
    const a = analysesByTicker.get(row.ticker)
    row.conviction_score = c?.score ?? null
    row.conviction_tier  = c?.tier  ?? null
    row.price_zone       = a?.priceZone ?? null
  }

  if (allSignals.length > 0) {
    const { error } = await supabase.from('daily_signals').upsert(allSignals, {
      onConflict: 'user_id,ticker,kind,signal_date',
      ignoreDuplicates: true,   // ya se avisó hoy — no pisar/duplicar
    })
    if (error) console.error('[sync-prices] daily_signals upsert error:', error.message)
  }
  if (allNotifiedIds.length > 0) {
    const { error } = await supabase.from('watchlist').update({ target_notified: true }).in('id', allNotifiedIds)
    if (error) console.error('[sync-prices] target_notified update error:', error.message)
  }

  // ── Sincronizar price_cache con precios de cierre EOD ─────────────────────
  // La app lee price_cache (actualizado cuando el usuario abre la watchlist).
  // Si el usuario la abrió a mediodía, price_cache queda con precios intraday,
  // distintos al cierre. Al correr este cron ya tenemos el precio de cierre
  // para cada ticker en analysesByTicker — lo pisamos para que la app y el
  // correo muestren el mismo número.
  // Solo se actualiza price y change_pct; name/domain/history7d los maneja
  // /api/stock-price para no duplicar llamadas a la API de perfil.
  if (analysesByTicker.size > 0) {
    const priceRows = [...analysesByTicker.entries()].map(([ticker, a]) => ({
      ticker,
      price:      a.price,
      change_pct: changePctByTicker.get(ticker) ?? 0,
      fetched_at: new Date().toISOString(),
    }))
    const { error } = await supabase.from('price_cache').upsert(priceRows, { onConflict: 'ticker' })
    if (error) console.error('[sync-prices] price_cache sync error:', error.message)
  }
  if (statRows.length > 0) {
    const { error } = await supabase.from('signal_stats').upsert(statRows, { onConflict: 'ticker,label' })
    if (error) console.error('[sync-prices] signal_stats upsert error:', error.message)
  }

  const decisions = await computeDailyDecisions(supabase, wlRows, analysesByTicker, spyReturn6m, marketRegime, convictionByTicker)

  return { signals: allSignals.length, targetsReached: allNotifiedIds.length, decisions: decisions.decisions, signalStats: statRows.length }
}

// ── Registro diario del motor (nov 2026, docs/PLAN_MOTOR_PREDICCION.md) ─────
// Una fila por ticker por día con lo que el motor leyó; fill_signal_outcomes()
// completa después cuánto rindió vs SPY. Es la prueba fuera de muestra real:
// sin esto, "¿el motor sirve?" solo se puede contestar con backtests, que son
// fáciles de sobreajustar. Nunca debe frenar el resto del cron.
async function recordSignalSnapshots(
  supabase: SupabaseClient,
  analysesByTicker: Map<string, TechnicalAnalysis>,
  convictionByTicker: Map<string, ReturnType<typeof computeConviction>>,
  marketRegime: MarketRegime | null,
  mom12_1ByTicker: Map<string, number | null>,
): Promise<void> {
  try {
    const rows = [...analysesByTicker.entries()].map(([ticker, a]) => {
      const c = convictionByTicker.get(ticker) ?? null
      return {
        ticker,
        snapshot_date:    a.asOf,
        price:            a.price,
        rating_label:     a.rating.label,
        rating_score:     a.rating.score,
        trend_score:      a.rating.trendScore,
        trigger_score:    a.rating.triggerScore,
        conviction_score: c?.score ?? null,
        conviction_tier:  c?.tier ?? null,
        price_zone:       a.priceZone,
        actionable_buy:   c ? isActionableBuyNow(a, c, marketRegime) : false,
        market_regime:    marketRegime,
        flags:            extractFlags(a),
        mom12_1:          mom12_1ByTicker.get(ticker) ?? null,
      }
    })
    if (rows.length > 0) {
      // ignoreDuplicates: si el cron corre dos veces el mismo día, la primera
      // lectura queda (no se pisan retornos ya medidos)
      const { error } = await supabase.from('signal_snapshots').upsert(rows, { onConflict: 'ticker,snapshot_date', ignoreDuplicates: true })
      if (error) console.error('[sync-prices] signal_snapshots upsert error:', error.message)
    }
    const { error: fillErr } = await supabase.rpc('fill_signal_outcomes')
    if (fillErr) console.error('[sync-prices] fill_signal_outcomes error:', fillErr.message)
  } catch (err) {
    console.error('[sync-prices] recordSignalSnapshots falló:', err)
  }
}

// Fuerza relativa vs SPY + régimen de mercado — compartido entre el enriquecido
// de daily_signals (convicción por ticker) y computeDailyDecisions (antes cada
// uno lo calculaba por su cuenta). Se reutiliza si SPY ya se analizó (siempre
// se sincroniza); si nadie la sigue en watchlist, se calcula aparte.
async function computeSpyContext(
  supabase: SupabaseClient,
  analysesByTicker: Map<string, TechnicalAnalysis>,
): Promise<{ spyReturn6m: number | null; marketRegime: MarketRegime | null }> {
  let spyAnalysis = analysesByTicker.get('SPY') ?? null
  if (spyAnalysis === null) {
    try {
      const spyCandles = await readCandles(supabase, 'SPY')
      if (spyCandles.closes.length >= 30) spyAnalysis = analyze(spyCandles)
    } catch { /* sin SPY el score simplemente pesa sin ese componente y el régimen queda null */ }
  }
  return {
    spyReturn6m:  spyAnalysis?.returns.m6 ?? null,
    marketRegime: computeMarketRegime(spyAnalysis?.trend ?? null),
  }
}

// ── Decisión diaria de portafolio (Fase 5.4 del roadmap) ─────────────────────
// El digest listaba señales ticker por ticker sin decir explícitamente "esto
// es lo que harías hoy". Esta función corre el mismo ranking de convicción
// del panel "¿Qué comprar hoy?" (lib/conviction.ts) para CADA usuario, sobre
// SU watchlist, y guarda una sola fila con el veredicto — que el correo lee
// para abrir con la decisión en vez de con la lista completa.
async function computeDailyDecisions(
  supabase: SupabaseClient,
  wlRows: WatchlistRow[],
  analysesByTicker: Map<string, TechnicalAnalysis>,
  spyReturn6m: number | null,
  marketRegime: MarketRegime | null,
  convictionByTicker: Map<string, ReturnType<typeof computeConviction>>,
): Promise<{ decisions: number }> {
  if (wlRows.length === 0) return { decisions: 0 }

  const userIds = [...new Set(wlRows.map(r => r.user_id))]
  const [{ data: posRows }, { data: usdRows }, { data: buyRows }] = await Promise.all([
    supabase.from('stock_positions').select('user_id, ticker, shares, avg_cost_usd').in('user_id', userIds),
    supabase.from('usd_purchases').select('user_id, usd_amount').in('user_id', userIds),
    supabase.from('stock_purchases').select('user_id, total_paid_usd').in('user_id', userIds),
  ])

  const positionsByUser = new Map<string, { ticker: string; shares: number; avgCost: number }[]>()
  for (const p of posRows ?? []) {
    const uid = p.user_id as string
    const list = positionsByUser.get(uid) ?? []
    list.push({ ticker: p.ticker as string, shares: Number(p.shares), avgCost: Number(p.avg_cost_usd) })
    positionsByUser.set(uid, list)
  }
  // Efectivo = lo que entró − lo que se gastó en compras (lib/wallet-cash.ts).
  // Nov 2026, bug real: aquí se usaba solo Σ movimientos, SIN restar las
  // compras — con US$10.906 aportados y US$10.405 ya invertidos, el correo
  // sugería "compra US$9.897 de MU" teniendo ~US$500 de efectivo real. El
  // comentario que había decía que restaba el costo de las posiciones; no lo
  // hacía (y esa fórmula tampoco servía: ver el encabezado de wallet-cash.ts).
  const walletMovByUser = new Map<string, number>()
  for (const r of usdRows ?? []) {
    const uid = r.user_id as string
    walletMovByUser.set(uid, (walletMovByUser.get(uid) ?? 0) + Number(r.usd_amount))
  }
  const spentByUser = new Map<string, number>()
  for (const r of buyRows ?? []) {
    const uid = r.user_id as string
    spentByUser.set(uid, (spentByUser.get(uid) ?? 0) + Number(r.total_paid_usd))
  }

  const decisionRows: {
    user_id: string; ticker: string | null; tier: string | null; score: number
    suggested_usd: number | null; verdict: string; reasons: string[]
  }[] = []

  for (const userId of userIds) {
    const userTickers = [...new Set(wlRows.filter(r => r.user_id === userId).map(r => r.ticker))]
    const candidates = userTickers
      .map(ticker => {
        const a = analysesByTicker.get(ticker)
        const c = convictionByTicker.get(ticker)
        // La convicción ya se calculó una vez por ticker más arriba (compartida
        // con el enriquecido de daily_signals) — acá solo se reusa, no se
        // vuelve a calcular por usuario.
        return a && c ? { ticker, a, conviction: c } : null
      })
      .filter((c): c is { ticker: string; a: TechnicalAnalysis; conviction: ReturnType<typeof computeConviction> } => c !== null)
      // Ago 2026: mismo desempate que Radar.tsx (lib/conviction.ts#riskRewardRatio)
      // — sin esto, un empate de score (ej. NVDA/INTC 70/100, ambos con
      // gatillo) lo ganaba el que apareciera primero en userTickers, no el de
      // mejor relación riesgo/recompensa. Un solo criterio en los dos lugares
      // que arman este ranking (acá y el panel en vivo).
      .sort((x, y) => (y.conviction.score - x.conviction.score)
        || ((riskRewardRatio(y.a) ?? -Infinity) - (riskRewardRatio(x.a) ?? -Infinity)))

    if (candidates.length === 0) continue
    const top = candidates[0]
    // Convicción alta no basta: si el gráfico no da gatillo hoy (a.buy sin
    // tramo "now"), el detalle del ticker en la app va a decir "no compres
    // hoy" — este correo/decisión no puede contradecirlo (fix jul 2026).
    //
    // Segunda vuelta del mismo bug (jul 2026, a pedido de Cas): esto solo
    // miraba si el #1 por SCORE (top) tenía gatillo hoy — si no, mandaba
    // "no compres nada" aunque otro ticker más abajo en el ranking SÍ tuviera
    // gatillo activo (mismo caso que el panel "¿Qué comprar hoy?" de la app,
    // que tiene el mismo fix). candidates ya viene ordenado por score desc,
    // así que el primer accionable sigue siendo el de mayor convicción entre
    // los que de verdad tienen entrada hoy.
    //
    // Nov 2026: además, el tema no puede estar ya en el tope (lib/theme-exposure.ts)
    // — mismo criterio que el panel de la app. Seis acciones de semis/IA son
    // UNA apuesta; el motor no puede seguir sugiriendo sumarle más.
    const userPositions = positionsByUser.get(userId) ?? []
    const walletCash = Math.max(0, cashFromTotals(walletMovByUser.get(userId) ?? 0, spentByUser.get(userId) ?? 0) ?? 0)
    const userPortfolioUsd = userPositions.reduce((s, p) => s + p.shares * (analysesByTicker.get(p.ticker)?.price ?? p.avgCost), 0) + walletCash
    const exposures = computeThemeExposure(
      userPositions.map(p => ({ ticker: p.ticker, valueUsd: p.shares * (analysesByTicker.get(p.ticker)?.price ?? p.avgCost) })),
      userPortfolioUsd,
    )
    const capOf = (ticker: string) => checkThemeCap(ticker, exposures, userPortfolioUsd)
    const actionable = candidates.filter(c => isActionableBuyNow(c.a, c.conviction, marketRegime))
    const bestActionable = actionable.find(c => !capOf(c.ticker)?.blocked) ?? null
    const themeSkipped = actionable.find(c => capOf(c.ticker)?.blocked) ?? null
    const isBuy = bestActionable !== null
    const picked = bestActionable ?? top

    let suggestedUsd: number | null = null
    if (isBuy && picked) {
      const portfolioValueUsd = userPortfolioUsd
      // Sin efectivo no hay monto que sugerir. Antes `walletCash || maxUsd`
      // caía al tope por riesgo justo cuando el efectivo era 0.
      if (portfolioValueUsd > 0 && walletCash > 0) {
        const sizing = positionSizeUsd(portfolioValueUsd, picked.a.price, picked.a.alarm)
        // Además del riesgo, no sugerir más de lo que realmente hay disponible
        if (sizing) {
          const themeRoom = capOf(picked.ticker)?.maxAddUsd ?? Infinity
          suggestedUsd = Math.round(Math.min(sizing.maxUsd, walletCash, themeRoom) * 100) / 100
        }
      }
    }

    decisionRows.push({
      user_id: userId,
      ticker:  isBuy ? picked.ticker : null,
      tier:    isBuy ? picked.conviction.tier : null,
      score:   picked.conviction.score,
      suggested_usd: suggestedUsd,
      verdict: isBuy
        ? picked.conviction.verdict
        : themeSkipped !== null
          ? `Hoy no sumes más a ${capOf(themeSkipped.ticker)?.label}: ${themeSkipped.ticker} tiene entrada, pero ese tema ya es ${Math.round(capOf(themeSkipped.ticker)?.pct ?? 0)}% de tu cartera (tope ${capOf(themeSkipped.ticker)?.capPct}%).`
          : `Ni ${top.ticker}, tu mejor candidata (${top.conviction.score}/100), tiene caso suficiente para comprar hoy.`,
      reasons: picked.conviction.reasons.slice(0, 3),
    })
  }

  if (decisionRows.length > 0) {
    const { error } = await supabase.from('daily_decisions').upsert(decisionRows, { onConflict: 'user_id,decision_date' })
    if (error) console.error('[sync-prices] daily_decisions upsert error:', error.message)
  }
  return { decisions: decisionRows.length }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const auth   = request.headers.get('authorization')
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return NextResponse.json({ error: 'Supabase env faltante' }, { status: 503 })
  const supabase = createAdminClient(url, key)

  // Ago 2026 (bug reportado por Cas: 3 días sin análisis nuevo, sin forma de
  // ver por qué porque su plan de Vercel no retiene logs tan atrás). Antes
  // nada acá abajo tenía una red de seguridad: una excepción sin capturar en
  // CUALQUIER paso (network blip, timeout de un proveedor, lo que sea)
  // tumbaba la función entera con un 500 genérico — sin log claro y sin que
  // los pasos de MÁS ABAJO (daily_signals, que es lo que la UI lee para
  // "análisis de hoy") llegaran a correr. Ahora el cuerpo completo queda
  // envuelto: si algo revienta, se loguea con un prefijo grepeable y la
  // respuesta HTTP trae el motivo explícito en vez de una página en blanco.
  try {
    // P1/F4: snapshot de patrimonio SIEMPRE corre, incluso fines de semana o
    // feriados NYSE (a diferencia del sync de precios) — el usuario puede
    // ahorrar, pagar cuotas o depositar cualquier día, y un mes sin snapshot
    // es historia perdida para siempre (los meses pasados quedan congelados).
    await refreshUsdClp(supabase)
    const netWorthSnapshots = await snapshotAllNetWorths(supabase)
    // Gastos recurrentes automáticos: se registran aunque nadie abra la app
    // (oct 2026, ADT llegó a registrarse con 11 días de retraso). Idempotente
    // con el auto-registro de la app. Un fallo acá no debe frenar el resto del cron.
    //
    // Va DESPUÉS de los correos en días de trading (ver abajo), no antes del
    // sync de precios: el cron tiene 60s duros y los pasos de inversiones
    // (señales + correo) no pueden pagar el tiempo de este. Oct 2026: el día 27
    // price_history quedó actualizado pero no daily_signals ni el correo —
    // el cron murió por timeout con este paso corriendo primero.
    const runRecurring = async () => {
      try {
        return await registerRecurringForAllUsers(supabase)
      } catch (err) {
        console.error('[sync-prices] auto-registro de recurrentes falló:', err instanceof Error ? err.message : err)
        return null as { users: number; registered: number; failed: number } | null
      }
    }
    const fomcAlert = await updateFomcAlert(supabase)

    if (!isTradingDay()) {
      // Sin presión de tiempo (no hay sync de precios ni correos): corre acá.
      const recurringRegistered = await runRecurring()
      return NextResponse.json({ skipped: 'non-trading day (fin de semana o feriado NYSE)', netWorthSnapshots, fomcAlert, recurringRegistered })
    }

    // Tickers en uso: watchlist ∪ posiciones (todos los usuarios) ∪ SPY.
    // SPY se sincroniza SIEMPRE, la sigas o no: es el benchmark contra el que
    // se compara el rendimiento del portafolio ("¿le ganaste al mercado?"),
    // así que necesita historia propia aunque nadie la tenga en watchlist.
    const [{ data: wl }, { data: pos }] = await Promise.all([
      supabase.from('watchlist').select('ticker'),
      supabase.from('stock_positions').select('ticker'),
    ])
    const tickers = [...new Set([
      'SPY',
      ...(wl ?? []).map(r => r.ticker as string),
      ...(pos ?? []).map(r => r.ticker as string),
    ])]

    // Sincronizar TODOS los tickers en paralelo, no uno por uno: en serie, si
    // varios caen a la cadena de fallbacks (hasta ~7s por proveedor × 4
    // proveedores), la función entera puede superar el límite de 60s de Vercel
    // — y como las señales del digest se calculan DESPUÉS de sincronizar todo,
    // un corte a mitad de camino deja daily_signals vacía esa noche aunque
    // price_history ya tenga lo que alcanzó a guardar antes del corte. En
    // paralelo, el tiempo total lo marca el ticker más lento, no la suma de
    // todos — y Tiingo permite 50 req/hora, muy por encima de este volumen.
    //
    // allSettled, no all (mismo bug de fondo que el try/catch de arriba): un
    // solo ticker que revienta (no solo "sin datos", sino una excepción real)
    // ya no puede tumbar la sincronización de los demás ni cortar el paso de
    // daily_signals más abajo.
    //
    // Paralelo NO alcanza solo: acota el tiempo al ticker MÁS LENTO, pero ese
    // ticker más lento puede solo, él solito, agotar más de medio maxDuration
    // (4 proveedores en cascada × 7s de TIMEOUT, y yahoo prueba 2 URLs — hasta
    // ~35s para UN ticker sin datos en ningún proveedor). Bug real (sep 2026,
    // Cas: "sabes por que no llego correo de acciones de inversiones hoy?"):
    // el cron murió por el límite duro de 60s de Vercel DENTRO de este paso,
    // antes de llegar a invokeEdgeFunction más abajo — sin eso, el correo
    // nunca se manda, y como el kill es a nivel de plataforma (no una
    // excepción de JS), ni el try/catch de arriba lo ve para loguearlo.
    // SYNC_BUDGET_MS deja el resto del presupuesto (señales + trailing stops +
    // los dos correos) protegido: si algún ticker no llega a tiempo, esta
    // corrida sigue sin él — se pone al día solo mañana — en vez de arriesgar
    // el cron completo por un solo proveedor lento.
    //
    // 30s y no 35s (sep 2026, ajustado tras un FUNCTION_INVOCATION_TIMEOUT
    // real con 35s): el resto del pipeline (señales, snapshot de cartera,
    // trailing stops, los dos correos) recién quedó liviano después de
    // paralelizar el loop de computeDailySignals más abajo — antes de eso
    // ese resto solo podía costar unos segundos y aun así el cron se pasó de
    // los 60s. Más margen acá es más colchón para ese resto.
    const SYNC_BUDGET_MS = 30_000
    const settled = await Promise.race([
      Promise.allSettled(tickers.map(t => syncTicker(supabase, t))),
      new Promise<null>(resolve => setTimeout(() => resolve(null), SYNC_BUDGET_MS)),
    ])
    const results = settled === null
      ? tickers.map(ticker => ({ ticker, inserted: 0, source: null, reasons: ['presupuesto de sincronización agotado (35s) — se reintenta mañana'] }))
      : settled.map((r, i) => r.status === 'fulfilled'
        ? r.value
        : { ticker: tickers[i], inserted: 0, source: null, reasons: [`excepción: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`] })

    // Splits detectados (por este sync o por /api/technical): ajusta las
    // posiciones de los usuarios ANTES del snapshot de cartera y de las señales.
    const splits = await applyPendingSplits(supabase)

    const ok     = results.filter(r => r.source !== null).length
    const failed = results.filter(r => r.source === null)
    console.log(`[sync-prices] ${ok}/${tickers.length} ok`, failed.map(f => `${f.ticker}: ${f.reasons.join('·')}`))

    // Curva diaria del valor de la cartera (pedido de Cas, ago 2026) — corre
    // para TODOS los usuarios con posiciones, no solo los que tienen
    // watchlist, así que va independiente del gate de computeDailySignals.
    const dividends = await registerEstimatedDividends(supabase)
    const portfolioSnapshots = await snapshotAllPortfolioValues(supabase, tickers)

    // Señales del digest diario — solo tiene sentido si hay favoritos con historia
    const digest = wl && wl.length > 0 ? await computeDailySignals(supabase) : { signals: 0, targetsReached: 0, decisions: 0 }

    // Trailing stops de posiciones: ratchet diario post-sync (solo sube)
    const trailingStops = await updateTrailingStops(supabase)

    // ── Disparar los correos ──────────────────────────────────────────────
    // Recién acá, con daily_signals / daily_decisions / fomc_alerts ya
    // persistidos: las Edge Functions solo LEEN esas tablas, así que llamarlas
    // antes mandaría el correo de ayer. Ver lib/invoke-edge-function.ts para el
    // bug que motivó esto (ninguna de las dos se llamaba nunca).
    const digestEmail = wl && wl.length > 0
      ? await invokeEdgeFunction(url, key, 'notify-watchlist-digest')
      : { ok: true, body: { skipped: 'sin watchlist' } }

    // El recordatorio de FOMC solo tiene sentido si updateFomcAlert() encontró
    // una reunión vigente y dejó la fila del día; si no hay nada que leer, la
    // Edge Function saldría en vacío igual, pero nos ahorramos la llamada.
    const fomcEmail = fomcAlert
      ? await invokeEdgeFunction(url, key, 'notify-fomc-reminder')
      : { ok: true, body: { skipped: 'sin reunión FOMC vigente' } }

    // Último paso: lo menos urgente. Si el tiempo se acaba acá, ya salieron los correos.
    const recurringRegistered = await runRecurring()

    return NextResponse.json({
      synced: ok,
      total:  tickers.length,
      splits,
      failed: failed.map(f => ({ ticker: f.ticker, reasons: f.reasons })),
      digest,
      digestEmail,
      fomcEmail,
      trailingStops,
      netWorthSnapshots,
      portfolioSnapshots,
      dividends,
      fomcAlert,
      recurringRegistered,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[sync-prices] ⚠ corte inesperado, daily_signals puede haber quedado sin actualizar:', message)
    return NextResponse.json({ error: 'sync-prices falló', detail: message }, { status: 500 })
  }
}
