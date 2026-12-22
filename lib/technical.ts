// ── Análisis técnico de largo plazo: matemática determinista sobre velas diarias ──
// Pensado para un inversionista que decide ~1 vez por semana, no para trading:
// tendencia de fondo con persistencia, niveles con historia (toques y vigencia),
// divergencias precio/RSI, momentum vía MACD, confirmación por volumen y
// rendimiento en ventanas largas.
// Ninguna señal es recomendación de inversión: es una regla automática y explícita
// sobre indicadores públicos, no un consejo personalizado.

export interface DailyCandles {
  closes:  number[]   // cierres diarios, oldest → newest
  dates:   string[]   // 'YYYY-MM-DD' por cada punto
  highs:   number[]   // máximos diarios (soporta resistencias más precisas)
  lows:    number[]   // mínimos diarios (soporta soportes más precisos)
  volumes: number[]   // volumen diario (confirma rupturas/cruces)
}

export type SignalTone = 'mint' | 'gold' | 'coral' | 'neutral'

// Copy en lenguaje cotidiano (title/detail) generado por código — decisión jul 2026:
// el conjunto de señales es finito, así que NO se usa IA para redactar; plantillas
// deterministas cubren el 100% de los casos sin costo, latencia ni alucinaciones.
// El término técnico va en `tech` como etiqueta secundaria (se aprende de paso).
export interface TechnicalSignal {
  kind:    string
  tone:    SignalTone
  title:   string   // lenguaje simple, sin jerga
  detail:  string   // qué significa + su limitación, en cotidiano
  tech:    string   // nombre técnico del indicador (etiqueta chica en la UI)
  trigger: boolean  // true = evento reciente (cruce, divergencia, volumen…); false = estado
}

/** Nivel de soporte/resistencia con su historia. */
export interface LevelInfo {
  price:          number
  touches:        number   // cuántos pivotes formaron el nivel
  firstDate:      string   // primer toque
  lastDate:       string   // último toque
  weeksActive:    number   // semanas desde el primer toque hasta hoy
  weeksSinceLast: number   // semanas desde el ÚLTIMO toque (frescura del nivel)
  distPct:        number   // % desde el precio actual hasta el nivel (con signo)
}

export interface ChartPoint {
  date:   string
  close:  number
  sma200: number | null
}

/** Lectura técnica agregada — regla automática y explícita, NO asesoría financiera. */
export type RatingLabel = 'compra_fuerte' | 'compra' | 'neutral' | 'venta' | 'venta_fuerte'

/** P1 (roadmap largo plazo, jul 2026): "¿es buen precio hoy?" en una palabra —
 *  deriva de los mismos flags que ya arman entryPlan/buy (onSupport, stretched,
 *  inMax), no un indicador nuevo. Solo con tendencia a favor: no hay "precio
 *  conveniente" de algo que cae (ahí no hay chip — ver `analyze()`). */
export type PriceZone = 'conveniente' | 'justo' | 'caro'

export interface TechnicalRating {
  label: RatingLabel
  action: string          // etiqueta legible: "Compra fuerte", "Venta", etc.
  score:  number          // trendScore + triggerScore (~ -11 a +10)
  trendScore:   number    // estado de fondo: SMA200 (±1/±2) y castigo por mínimos anuales (−1)
  triggerScore: number    // eventos recientes: cruces, divergencia, RSI extremo, volumen, niveles
  pros:   number          // componentes puntuados a favor (incluye tendencia)
  cons:   number          // componentes puntuados en contra
  caution: boolean        // tendencia aún alcista pero presión bajista acumulada (toma de ganancias)
}

/** Tramo del plan de compra escalonado — regla determinista, pensada para
 *  quien compra ~1 vez por semana: "30% ahora · 40% si baja a ~$80 · …". */
export interface BuyTranche {
  pct:  number    // % del monto destinado a esta acción
  cond: string    // condición en cotidiano, con el precio incluido
  now:  boolean   // true = ejecutable hoy mismo
}

/** Tramo del plan de salida — para quien TIENE la posición. La regla que más
 *  suma a largo plazo: cortar perdedoras rápido, dejar correr ganadoras con
 *  alarma móvil, y escalonar la toma de ganancias en zonas calientes. */
export interface SellTranche {
  pct:  number    // % de la posición
  cond: string    // condición en cotidiano, con el precio incluido
  now:  boolean   // true = ejecutable hoy mismo
}

export interface TechnicalAnalysis {
  price:        number
  asOf:         string
  verdict:      string                 // conclusión en 1-2 frases, generada por código
  entryPlan:    string                 // qué tendría que pasar para entrar con base — directo, sin rodeos
  buy:          BuyTranche[]           // plan de compra por tramos; [] = sin zona de compra hoy
  sell:         SellTranche[]          // plan de salida por tramos si tienes la posición
  sellPlan:     string                 // el porqué del plan de salida, en una frase
  // sep 2026 (Cas: "itera sobre esta recomendacion", caso SOXL): sellPlan
  // cierra con "si vas ganando… ; si vas perdiendo…" porque analyze() NO
  // conoce el costo del usuario (ver comentario en el bloque que lo arma).
  // Pero la app SÍ lo conoce en el detalle del ticker — leer las dos ramas y
  // tener que ubicarse solo/a en cuál aplica es trabajo que la app puede
  // hacer por ti. Acá van las dos ramas por separado, para que quien tenga
  // el dato muestre solo la que corresponde; sellPlan queda intacto como
  // fallback (correo/cron, o posiciones sin costo conocido).
  sellPlanSplit: { base: string; winning: string; losing: string } | null
  alarm:        number | null          // precio de alarma de salida (estructurado, para mostrar distancia)
  priceZone:    PriceZone | null       // P1: "¿es buen precio hoy?" en una palabra — null si la tendencia no está a favor
  buyZone:      number | null          // P2: precio de la zona de retroceso razonable (mismo que arma buy[]/entryPlan), para fijar una alerta sin parsear texto
  rating:       TechnicalRating
  // Tendencia de fondo
  trend: {
    aboveSma200:  boolean | null
    weeksInState: number | null        // semanas consecutivas sobre/bajo la SMA200
    sma200Rising: boolean | null       // pendiente de la media en ~3 meses
    sma200:       number | null
    distPct:      number | null        // % del precio vs SMA200
  }
  // Momentum
  rsi14:        number | null
  // Volatilidad: rango real promedio de 14 días (base del stop chandelier)
  atr14:        number | null
  atrPct:       number | null   // ATR como % del precio — comparable entre tickers
  divergence:   'bullish' | 'bearish' | null
  macdCross:    'bullish' | 'bearish' | null
  volumeSignal: 'up' | 'down' | null
  // Niveles con historia
  supportLevels:    LevelInfo[]        // hasta 2, más cercanos bajo el precio
  resistanceLevels: LevelInfo[]        // hasta 2, más cercanos sobre el precio
  // Contexto anual
  high52:       number
  low52:        number
  distHighPct:  number
  distLowPct:   number
  returns:      { m1: number | null; m6: number | null; y1: number | null }
  // Gráfico (~12 meses, downsampled)
  chart:        ChartPoint[]
  signals:      TechnicalSignal[]
  // Radar: cosas CERCA de pasar — aviso anticipado para tener al ojo, aún no señal.
  // No puntúan en el rating; son la antesala de las señales de arriba.
  watch:        TechnicalSignal[]
  // Compatibilidad con consumidores simples
  sma20:        number | null
  sma50:        number | null
  sma200:       number | null
  supports:     number[]
  resistances:  number[]
}

// ── Indicadores base ──────────────────────────────────────────────────────────

export function smaLast(closes: number[], n: number): number | null {
  if (closes.length < n) return null
  let s = 0
  for (let i = closes.length - n; i < closes.length; i++) s += closes[i]
  return s / n
}

/** Serie completa de SMA(n), alineada con closes (null hasta tener n datos). */
export function smaSeries(closes: number[], n: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null)
  let sum = 0
  for (let i = 0; i < closes.length; i++) {
    sum += closes[i]
    if (i >= n) sum -= closes[i - n]
    if (i >= n - 1) out[i] = sum / n
  }
  return out
}

/** EMA(n) — serie completa, semillada con la SMA de los primeros n valores. */
export function emaSeries(closes: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null)
  if (closes.length < period) return out
  const k = 2 / (period + 1)
  let seed = 0
  for (let i = 0; i < period; i++) seed += closes[i]
  seed /= period
  out[period - 1] = seed
  for (let i = period; i < closes.length; i++) {
    out[i] = closes[i] * k + (out[i - 1] as number) * (1 - k)
  }
  return out
}

/** RSI de Wilder — serie completa alineada con closes. */
export function rsiSeries(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null)
  if (closes.length < period + 1) return out
  let gain = 0, loss = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d >= 0) gain += d; else loss -= d
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)
  }
  return out
}

export function rsiWilder(closes: number[], period = 14): number | null {
  const s = rsiSeries(closes, period)
  return s[s.length - 1]
}

// ── ATR (Average True Range) de Wilder ──────────────────────────────────────
// Mide cuánto se mueve la acción en un día "normal" (rango real promedio).
// Es la base de los stops por volatilidad: un stop a 3×ATR le da a cada
// acción el aire que SU volatilidad necesita — apretado en las tranquilas,
// holgado en las movidas — en vez de un % fijo igual para todas.

export function atrSeries(
  highs: number[], lows: number[], closes: number[], period = 14,
): (number | null)[] {
  const n = closes.length
  const out: (number | null)[] = new Array(n).fill(null)
  if (n < period + 1) return out
  const tr = (i: number): number => Math.max(
    highs[i] - lows[i],
    Math.abs(highs[i] - closes[i - 1]),
    Math.abs(lows[i]  - closes[i - 1]),
  )
  let seed = 0
  for (let i = 1; i <= period; i++) seed += tr(i)
  seed /= period
  out[period] = seed
  for (let i = period + 1; i < n; i++) {
    out[i] = ((out[i - 1] as number) * (period - 1) + tr(i)) / period
  }
  return out
}

/** Salida chandelier: máximo de las últimas ~22 ruedas − mult×ATR.
 *  Es el trailing stop clásico por volatilidad: sigue al precio de cerca
 *  cuando sube y deja de bajar cuando el precio corrige. */
export function chandelierStop(
  highs: number[], atr: number, lookback = 22, mult = 3,
): number {
  const start = Math.max(0, highs.length - lookback)
  return Math.max(...highs.slice(start)) - mult * atr
}

// ── Position sizing por riesgo ───────────────────────────────────────────────
// La regla que más pesa en el resultado de largo plazo no es qué comprar sino
// CUÁNTO: arriesgar un % fijo y chico del portafolio por posición hace que
// ninguna pérdida individual te saque del juego. monto = riesgo permitido /
// distancia al stop — stop cercano permite posición grande, stop lejano la
// achica solo.

export interface PositionSize {
  maxUsd:       number   // monto máximo sugerido para la posición
  riskUsd:      number   // lo que se pierde si el stop se ejecuta
  stopDistPct:  number   // distancia al stop en %
}

/** null si no hay stop bajo el precio o los insumos no alcanzan. */
export function positionSizeUsd(
  portfolioUsd: number,
  price:        number,
  stop:         number | null,
  riskPct = 1,
): PositionSize | null {
  if (stop === null || portfolioUsd <= 0 || price <= 0 || stop >= price) return null
  const stopDistPct = ((price - stop) / price) * 100
  const riskUsd     = portfolioUsd * (riskPct / 100)
  const maxUsd      = Math.min(riskUsd / (stopDistPct / 100), portfolioUsd)
  return {
    maxUsd:      Math.round(maxUsd * 100) / 100,
    riskUsd:     Math.round(riskUsd * 100) / 100,
    stopDistPct: Math.round(stopDistPct * 10) / 10,
  }
}

// ── MACD (12,26,9) — momentum de mediano plazo sobre velas diarias ──────────
// Un cruce reciente (histograma cambia de signo) es una de las señales de
// compra/venta más estandarizadas; en velas diarias reacciona en ~2-4 semanas,
// coherente con una decisión semanal (no es señal de day-trading).

export interface MacdResult {
  macdLine:   (number | null)[]
  signalLine: (number | null)[]
  histogram:  (number | null)[]
}

export function macd(closes: number[], fast = 12, slow = 26, signal = 9): MacdResult {
  const emaFast = emaSeries(closes, fast)
  const emaSlow = emaSeries(closes, slow)
  const macdLine: (number | null)[] = closes.map((_, i) => {
    const f = emaFast[i], s = emaSlow[i]
    return f !== null && s !== null ? f - s : null
  })

  const firstValid = macdLine.findIndex(v => v !== null)
  const signalLine: (number | null)[] = new Array(closes.length).fill(null)
  if (firstValid !== -1 && closes.length - firstValid >= signal) {
    const macdValid = macdLine.slice(firstValid) as number[]
    const emaOfMacd = emaSeries(macdValid, signal)
    emaOfMacd.forEach((v, i) => { signalLine[firstValid + i] = v })
  }

  const histogram = macdLine.map((m, i) => {
    const s = signalLine[i]
    return m !== null && s !== null ? m - s : null
  })

  return { macdLine, signalLine, histogram }
}

/** Cruce reciente de MACD (histograma cambia de signo) en los últimos `lookback` días. */
function recentMacdCross(histogram: (number | null)[], lookback = 10): 'bullish' | 'bearish' | null {
  const last = histogram.length - 1
  for (let i = last; i > last - lookback && i > 0; i--) {
    const cur = histogram[i], prev = histogram[i - 1]
    if (cur === null || prev === null) continue
    if (prev <= 0 && cur > 0) return 'bullish'
    if (prev >= 0 && cur < 0) return 'bearish'
  }
  return null
}

// ── Volumen ────────────────────────────────────────────────────────────────
// Un movimiento de precio con volumen muy superior a su promedio reciente
// tiene más probabilidad de sostenerse (más participantes detrás del giro).
// Se revisan los últimos `scanDays` días hábiles (no solo el último): quien
// entra 1 vez a la semana no debería perderse el spike del martes.

function volumeSignal(
  volumes: number[],
  closes: number[],
  avgWindow = 20,
  scanDays = 5,
): 'up' | 'down' | null {
  const last = volumes.length - 1
  if (volumes.length < avgWindow + scanDays + 1 || closes.length !== volumes.length) return null
  // Del más reciente hacia atrás: reportar el spike más nuevo
  for (let i = last; i > last - scanDays; i--) {
    const window = volumes.slice(i - avgWindow, i)
    const avgVol = window.reduce((a, b) => a + b, 0) / avgWindow
    if (!avgVol || avgVol <= 0) continue
    const chgPct = ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100
    if (volumes[i] >= avgVol * 1.8 && chgPct >= 2)  return 'up'
    if (volumes[i] >= avgVol * 1.8 && chgPct <= -2) return 'down'
  }
  return null
}

// ── Pivotes con índices (para niveles con historia y divergencias) ───────────
// Se aplica sobre la serie que corresponda: máximos diarios para resistencias,
// mínimos diarios para soportes, cierres para divergencias de RSI.

function pivotIndices(series: number[], w = 5): { lows: number[]; highs: number[] } {
  const lows: number[] = []
  const highs: number[] = []
  for (let i = w; i < series.length - w; i++) {
    let isLow = true, isHigh = true
    for (let j = i - w; j <= i + w; j++) {
      if (series[j] < series[i]) isLow = false
      if (series[j] > series[i]) isHigh = false
    }
    if (isLow) lows.push(i)
    if (isHigh) highs.push(i)
  }
  return { lows, highs }
}

/** Agrupa pivotes en niveles (<clusterPct% del promedio del grupo) conservando su historia.
 *  Comparar contra el promedio evita el "encadenado": pivotes separados 1.4% c/u
 *  que terminaban formando un nivel de 5%+ de ancho.
 *
 *  `touches` son ACERCAMIENTOS REALES: días en que el precio quedó a ±1% del
 *  nivel, agrupando visitas contiguas (gap ≤5 días) como un solo toque. Contar
 *  solo los pivotes del cluster subestimaba (todo salía "1 toque"): el precio
 *  puede rozar un nivel varias veces sin dejar pivote nuevo. */
function clusterLevels(
  idxs: number[],
  values: number[],
  dates: string[],
  lastIdx: number,
  currentPrice: number,
  scanFrom: number,
  clusterPct = 1.5,
  touchPct = 1.0,
): LevelInfo[] {
  const sorted = [...idxs].sort((a, b) => values[a] - values[b])
  const groups: { idxs: number[]; sum: number }[] = []
  for (const i of sorted) {
    const g = groups[groups.length - 1]
    const mean = g ? g.sum / g.idxs.length : null
    if (g && mean !== null && ((values[i] - mean) / mean) * 100 <= clusterPct) {
      g.idxs.push(i); g.sum += values[i]
    } else {
      groups.push({ idxs: [i], sum: values[i] })
    }
  }
  return groups.map(g => {
    const price = g.sum / g.idxs.length
    // Toques reales en toda la ventana
    let touches = 0
    let firstHit = -1, lastHit = -1
    let prevHit = -Infinity
    for (let i = Math.max(0, scanFrom); i <= lastIdx; i++) {
      if (Math.abs(values[i] - price) / price * 100 <= touchPct) {
        if (i - prevHit > 5) touches++
        prevHit = i
        if (firstHit === -1) firstHit = i
        lastHit = i
      }
    }
    if (touches === 0) {  // fallback teórico: al menos los pivotes del cluster
      touches  = g.idxs.length
      firstHit = Math.min(...g.idxs)
      lastHit  = Math.max(...g.idxs)
    }
    return {
      price,
      touches,
      firstDate:      dates[firstHit],
      lastDate:       dates[lastHit],
      weeksActive:    Math.max(1, Math.round((lastIdx - firstHit) / 5)),
      weeksSinceLast: Math.max(0, Math.round((lastIdx - lastHit) / 5)),
      distPct:        Math.round(((price - currentPrice) / currentPrice) * 1000) / 10,
    }
  })
}

/** Cruce reciente entre SMAs (dorado/muerte) en los últimos `lookback` días.
 *  Recorre día a día (como recentMacdCross): comparar solo los extremos de la
 *  ventana perdía cruces de ida y vuelta o los reportaba al revés. */
function recentCross(closes: number[], fast: number, slow: number, lookback = 10): 'golden' | 'death' | null {
  if (closes.length < slow + lookback + 1) return null
  const smaAt = (endIdx: number, n: number): number => {
    let s = 0
    for (let i = endIdx - n + 1; i <= endIdx; i++) s += closes[i]
    return s / n
  }
  const last = closes.length - 1
  let result: 'golden' | 'death' | null = null
  let prevDiff = smaAt(last - lookback, fast) - smaAt(last - lookback, slow)
  for (let i = last - lookback + 1; i <= last; i++) {
    const diff = smaAt(i, fast) - smaAt(i, slow)
    if (prevDiff <= 0 && diff > 0) result = 'golden'   // se queda con el más reciente
    if (prevDiff >= 0 && diff < 0) result = 'death'
    prevDiff = diff
  }
  return result
}

// ── Divergencia precio/RSI ────────────────────────────────────────────────────
// Alcista: el precio hace un mínimo MÁS BAJO pero el RSI uno MÁS ALTO (el
// impulso vendedor se debilita). Bajista: máximo más alto con RSI más bajo.
// Solo se reporta si el segundo pivote es reciente (últimos ~20 días).

function detectDivergence(
  closes: number[],
  rsi: (number | null)[],
  windowDays = 90,
): 'bullish' | 'bearish' | null {
  const start = Math.max(0, closes.length - windowDays)
  const seg   = closes.slice(start)
  const { lows, highs } = pivotIndices(seg, 4)
  const recentLimit = seg.length - 20

  const lowsAbs  = lows.map(i => i + start)
  const highsAbs = highs.map(i => i + start)

  if (lowsAbs.length >= 2) {
    const [i1, i2] = lowsAbs.slice(-2)
    const r1 = rsi[i1], r2 = rsi[i2]
    if (i2 - start >= recentLimit && r1 !== null && r2 !== null
      && closes[i2] < closes[i1] * 0.995 && r2 > r1 + 2) return 'bullish'
  }
  if (highsAbs.length >= 2) {
    const [i1, i2] = highsAbs.slice(-2)
    const r1 = rsi[i1], r2 = rsi[i2]
    if (i2 - start >= recentLimit && r1 !== null && r2 !== null
      && closes[i2] > closes[i1] * 1.005 && r2 < r1 - 2) return 'bearish'
  }
  return null
}

// ── Análisis completo ────────────────────────────────────────────────────────

export function analyze(candles: DailyCandles): TechnicalAnalysis {
  const { closes, dates, highs, lows, volumes } = candles
  const lastIdx = closes.length - 1
  const price = closes[lastIdx]
  const asOf  = dates[lastIdx]

  // 52 semanas ≈ 252 días hábiles — rango desde máximos/mínimos diarios reales,
  // no solo cierres (el low intradía de pánico también cuenta como piso anual)
  const start252 = Math.max(0, closes.length - 252)
  const high52 = Math.max(...highs.slice(start252))
  const low52  = Math.min(...lows.slice(start252))
  const distHighPct = Math.round(((price - high52) / high52) * 1000) / 10
  const distLowPct  = Math.round(((price - low52) / low52) * 1000) / 10

  const sma20  = smaLast(closes, 20)
  const sma50  = smaLast(closes, 50)
  const sma200Full = smaSeries(closes, 200)
  const sma200 = sma200Full[lastIdx]
  const rsiAll = rsiSeries(closes, 14)
  const rsi14  = rsiAll[lastIdx]
  const atrAll = atrSeries(highs, lows, closes, 14)
  const atr14  = atrAll[lastIdx]
  const atrPct = atr14 !== null ? Math.round((atr14 / price) * 1000) / 10 : null

  // ── Tendencia de fondo con persistencia ───────────────────────────────────
  // Dic 2026 (caso PFE, reportado por Cas): el estado era el cierre de HOY
  // contra la media, sin confirmación. PFE cerró 0.7% bajo su SMA200 un solo
  // día y la tendencia saltó de +2 a −1 (3 puntos) — suficiente para pasar de
  // "Compra fuerte" el lunes a "Venta" el martes con un movimiento de 0.7% en
  // la media que define todo el estado. El resto del motor ya exige
  // confirmación para no reaccionar a sustos de un día (la alarma de salida
  // pide "2 cierres"); la tendencia de fondo, que es lo MENOS volátil del
  // análisis, no la exigía.
  //
  // Ahora el estado solo cambia si el quiebre se confirma: dos cierres
  // seguidos del nuevo lado, o uno solo pero amplio (≥1.5%, un quiebre
  // violento no necesita esperar). Es simétrico: tampoco convierte un rebote
  // de un día por encima de la media en "tendencia alcista".
  //
  // Se recorre la serie completa en vez de mirar solo los dos últimos cierres:
  // con el precio bailando alrededor de la media, "ayer estuvo del otro lado"
  // se cumple TODOS los días y el estado terminaría invirtiéndose en vez de
  // quedarse quieto, que es justo lo contrario de lo que busca la regla.
  const SMA200_CONFIRM_PCT = 1.5
  let aboveSma200: boolean | null = null
  let weeksInState: number | null = null
  let sma200Rising: boolean | null = null
  let distPct: number | null = null
  /** Cerró del otro lado de la SMA200 hoy, pero sin confirmar: el estado sigue siendo el anterior. */
  let sma200Unconfirmed = false
  if (sma200 !== null) {
    const rawSide = (i: number): boolean | null => {
      const m = sma200Full[i]
      return m === null || m === undefined ? null : closes[i] >= m
    }
    let state: boolean | null = null
    let sinceIdx = lastIdx            // día en que el estado actual empezó
    for (let i = 0; i <= lastIdx; i++) {
      const raw = rawSide(i)
      if (raw === null) continue
      if (state === null) { state = raw; sinceIdx = i; continue }
      if (raw === state) continue
      const m = sma200Full[i]!
      const wide    = Math.abs((closes[i] - m) / m) * 100 >= SMA200_CONFIRM_PCT
      const twoDays = rawSide(i - 1) === raw
      if (wide || twoDays) { state = raw; sinceIdx = i }
    }
    aboveSma200 = state
    sma200Unconfirmed = state !== null && rawSide(lastIdx) !== state
    distPct = Math.round(((price - sma200) / sma200) * 1000) / 10
    weeksInState = Math.max(1, Math.round((lastIdx - sinceIdx + 1) / 5))
    // Pendiente de la media en ~3 meses (63 días hábiles)
    const before = sma200Full[lastIdx - 63]
    if (before !== null && before !== undefined) sma200Rising = sma200 > before
  }

  // ── Niveles con historia (soporte desde mínimos diarios, resistencia desde
  // máximos diarios — más preciso que usar solo el cierre) ──────────────────
  const lowSeries252  = lows.slice(start252)
  const highSeries252 = highs.slice(start252)
  const { lows: lowPivots }   = pivotIndices(lowSeries252, 5)
  const { highs: highPivots } = pivotIndices(highSeries252, 5)
  const lowLevels  = clusterLevels(lowPivots.map(i => i + start252),  lows,  dates, lastIdx, price, start252)
  const highLevels = clusterLevels(highPivots.map(i => i + start252), highs, dates, lastIdx, price, start252)
  const supportLevels    = lowLevels.filter(l => l.price < price).sort((a, b) => b.price - a.price).slice(0, 2)
  const resistanceLevels = highLevels.filter(l => l.price > price).sort((a, b) => a.price - b.price).slice(0, 2)

  // ── Rendimiento en ventanas largas ────────────────────────────────────────
  const ret = (daysBack: number): number | null => {
    const i = lastIdx - daysBack
    if (i < 0) return null
    return Math.round(((price - closes[i]) / closes[i]) * 1000) / 10
  }
  const returns = { m1: ret(21), m6: ret(126), y1: ret(252) }

  // ── Divergencia ───────────────────────────────────────────────────────────
  const divergence = detectDivergence(closes, rsiAll)

  // ── Momentum: MACD y volumen ───────────────────────────────────────────────
  const { histogram } = macd(closes)
  const macdCross    = recentMacdCross(histogram)
  const volSignal    = volumeSignal(volumes, closes)

  // ── Señales ───────────────────────────────────────────────────────────────
  const signals: TechnicalSignal[] = []
  const pctDiff = (a: number, b: number) => Math.abs((a - b) / b) * 100

  if (divergence === 'bullish') signals.push({
    kind: 'divergence_bullish', tone: 'mint', trigger: true,
    title: 'La caída está perdiendo fuerza',
    detail: 'El precio marcó un nuevo mínimo, pero con menos impulso vendedor que la vez anterior — como una pelota que rebota cada vez con menos ganas de caer. Muchas veces anticipa un rebote, aunque no lo garantiza.',
    tech: 'Divergencia alcista precio/RSI',
  })
  if (divergence === 'bearish') signals.push({
    kind: 'divergence_bearish', tone: 'coral', trigger: true,
    title: 'La subida está perdiendo fuerza',
    detail: 'El precio marcó un nuevo máximo, pero con menos impulso comprador que la vez anterior: la subida se está quedando sin combustible. Suele anticipar una pausa o un retroceso.',
    tech: 'Divergencia bajista precio/RSI',
  })

  if (rsi14 !== null) {
    if (rsi14 <= 30) signals.push({
      kind: 'rsi_oversold', tone: 'mint', trigger: true,
      title: 'Cayó muy rápido en poco tiempo',
      detail: 'El termómetro de impulso está muy abajo: la caída se ve sobre-exagerada y a veces rebota desde aquí. Ojo: también puede seguir cayendo.',
      tech: `RSI en ${Math.round(rsi14)} — ya bajo 30, la zona de "cayó de más"`,
    })
    else if (rsi14 >= 70) signals.push({
      kind: 'rsi_overbought', tone: 'gold', trigger: true,
      title: 'Subió muy rápido en poco tiempo',
      detail: 'El termómetro de impulso está muy arriba: la subida se ve sobre-exagerada y aumenta la probabilidad de una pausa o un retroceso.',
      tech: `RSI en ${Math.round(rsi14)} — ya sobre 70, la zona de "subió de más"`,
    })
  }

  const cross = recentCross(closes, 50, 200)
  if (cross === 'golden') signals.push({
    kind: 'golden_cross', tone: 'mint', trigger: true,
    title: 'La tendencia está girando al alza',
    detail: 'El promedio de precio de los últimos meses acaba de superar al promedio de largo plazo — una de las señales clásicas de que el viento cambió a favor.',
    tech: 'Cruce dorado (SMA50 sobre SMA200)',
  })
  if (cross === 'death') signals.push({
    kind: 'death_cross', tone: 'coral', trigger: true,
    title: 'La tendencia está girando a la baja',
    detail: 'El promedio de precio de los últimos meses acaba de caer bajo el promedio de largo plazo — una de las señales clásicas de que el viento cambió en contra.',
    tech: 'Cruce de la muerte (SMA50 bajo SMA200)',
  })

  if (macdCross === 'bullish') signals.push({
    kind: 'macd_bullish', tone: 'mint', trigger: true,
    title: 'El impulso de mediano plazo mejora',
    detail: 'En las últimas ~2 semanas el movimiento del precio giró al alza según un indicador que compara sus promedios recientes. No es tendencia confirmada todavía, pero es el primer paso.',
    tech: 'Cruce alcista de MACD',
  })
  if (macdCross === 'bearish') signals.push({
    kind: 'macd_bearish', tone: 'coral', trigger: true,
    title: 'El impulso de mediano plazo se debilita',
    detail: 'En las últimas ~2 semanas el movimiento del precio giró a la baja según un indicador que compara sus promedios recientes. Puede ser solo una pausa — o el inicio de un retroceso.',
    tech: 'Cruce bajista de MACD',
  })

  if (volSignal === 'up') signals.push({
    kind: 'volume_up', tone: 'mint', trigger: true,
    title: 'Subida con muchos más compradores de lo normal',
    detail: 'En los últimos días se movió bastante más dinero que de costumbre junto a una subida fuerte. Cuando hay tanta gente detrás, el movimiento tiende a sostenerse más.',
    tech: 'Volumen ≥1.8× su promedio de 20 días',
  })
  if (volSignal === 'down') signals.push({
    kind: 'volume_down', tone: 'coral', trigger: true,
    title: 'Caída con muchos más vendedores de lo normal',
    detail: 'En los últimos días se movió bastante más dinero que de costumbre junto a una caída fuerte. Cuando hay tanta gente detrás, el movimiento tiende a sostenerse más.',
    tech: 'Volumen ≥1.8× su promedio de 20 días',
  })

  // Señales de nivel solo con ≥2 toques: un nivel de 1 toque es demasiado débil
  // para anunciar "está tocando un piso que la frenó antes" (frenó UNA vez).
  // Si piso Y techo están ambos a ≤3%, el precio está atrapado en un rango
  // estrecho: decirlo por separado ("muchos compran aquí" + "muchos venden
  // aquí") es contradictorio — se fusiona en una sola señal de rango.
  const nearSup = supportLevels.length > 0 && supportLevels[0].touches >= 2 && pctDiff(price, supportLevels[0].price) <= 3
  const nearRes = resistanceLevels.length > 0 && resistanceLevels[0].touches >= 2 && pctDiff(price, resistanceLevels[0].price) <= 3
  if (nearSup && nearRes) {
    const s = supportLevels[0], r = resistanceLevels[0]
    signals.push({
      kind: 'range_squeeze', tone: 'neutral', trigger: true,
      title: `Atrapada en un rango estrecho (${fmtLevel(s.price)} – ${fmtLevel(r.price)})`,
      detail: 'Tiene un piso muy cerca por abajo y un techo muy cerca por arriba. En estos casos lo habitual es esperar a ver hacia qué lado rompe: hacia arriba suele leerse como fuerza, hacia abajo como debilidad — anticiparse es apostar.',
      tech: `Soporte ${fmtLevel(s.price)} y resistencia ${fmtLevel(r.price)} simultáneos`,
    })
  } else if (nearSup) {
    const l = supportLevels[0]
    signals.push({
      kind: 'near_support', tone: 'mint', trigger: true,
      title: `Está tocando un piso que ya la frenó ${l.touches} ${l.touches !== 1 ? 'veces' : 'vez'}`,
      detail: `Cerca de ${fmtLevel(l.price)} el precio dejó de caer ${l.touches} ${l.touches !== 1 ? 'veces' : 'vez'} desde ${fmtDateShort(l.firstDate)}: es zona de compra. Pero si esta vez lo atraviesa hacia abajo, ese piso deja de servir — sal si eso pasa.`,
      tech: `Soporte en ${fmtLevel(l.price)}`,
    })
  } else if (nearRes) {
    const l = resistanceLevels[0]
    signals.push({
      kind: 'near_resistance', tone: 'gold', trigger: true,
      title: `Está frente a un techo que ya la frenó ${l.touches} ${l.touches !== 1 ? 'veces' : 'vez'}`,
      detail: `Cerca de ${fmtLevel(l.price)} el precio dejó de subir ${l.touches} ${l.touches !== 1 ? 'veces' : 'vez'} desde ${fmtDateShort(l.firstDate)}: no compres justo aquí, espera. Si lo supera con decisión, ahí sí es señal de fuerza para entrar.`,
      tech: `Resistencia en ${fmtLevel(l.price)}`,
    })
  }

  if (distHighPct >= -2) signals.push({
    kind: 'near_52w_high', tone: 'gold', trigger: false,
    title: 'Está en su punto más alto del año',
    detail: 'A menos de 2% de su máximo de los últimos 12 meses. Comprar en máximos no es un error en sí — las acciones fuertes marcan máximos muchas veces seguidas — pero el retroceso de corto plazo es más probable: compra por partes o espera un respiro para repartir ese riesgo.',
    tech: 'Máximo de 52 semanas',
  })
  // Sobre-extensión: el espejo del "cuchillo cayendo", en dos tramos.
  // ≥40% sobre el promedio es zona de euforia/parábola (caso INTC +100%):
  // las caídas violentas de un día son típicas ahí y el castigo plano de −1
  // se quedaba corto.
  if (distPct !== null && distPct >= 40) signals.push({
    kind: 'overextended_extreme', tone: 'coral', trigger: false,
    title: 'En zona de euforia — subida vertical',
    detail: `Va ${distPct}% por encima de su promedio de largo plazo: una subida así de vertical vive de la euforia, y las caídas violentas de un día son típicas aquí. Entrar a este precio es comprarle el riesgo a otro.`,
    tech: `Precio +${distPct}% sobre la SMA200 (extremo: ≥40%)`,
  })
  else if (distPct !== null && distPct >= 15) signals.push({
    kind: 'overextended', tone: 'gold', trigger: false,
    title: 'Está muy estirada por encima de su promedio',
    detail: `Va ${distPct}% por encima de su promedio de largo plazo. Después de estirones así es común que el precio descanse o retroceda hacia el promedio — espera ese retroceso antes de comprar.`,
    tech: `Precio +${distPct}% sobre la SMA200`,
  })

  // Sin red cercana: en tendencia alcista pero sin ningún piso probado (≥2
  // toques) a menos de 12% — típico tras subidas verticales. Si empieza a
  // caer, no tiene dónde afirmarse: dato clave para quien busca entrar seguro.
  const hasNearStrongSupport = supportLevels.some(l => l.touches >= 2 && Math.abs(l.distPct) <= 12)
  if (aboveSma200 === true && !hasNearStrongSupport) signals.push({
    kind: 'no_safety_net', tone: 'gold', trigger: false,
    title: 'No hay piso con historia cerca',
    // Dos casos distintos (fix caso SNDK): piso DÉBIL (pocos toques) vs piso
    // PROBADO pero lejano — el texto anterior los mezclaba y confundía.
    detail: supportLevels.length === 0
      ? 'Subió tan rápido que no dejó pisos probados en el último año: si empieza a caer, no hay zona clara donde suela afirmarse.'
      : supportLevels[0].touches >= 2
        ? `Hay un piso probado (${fmtLevel(supportLevels[0].price)}, ${supportLevels[0].touches} toques) pero queda lejos: entre el precio y esa zona hay un vacío — si cae, puede caer de corrido hasta allá.`
        : `El piso más cercano (${fmtLevel(supportLevels[0].price)}) tiene 1 solo toque y no alcanza como red probada. Subió tan rápido que no dejó zonas de compra afirmadas: si cae, puede caer de corrido.`,
    tech: 'Sin soporte de ≥2 toques a menos de 12%',
  })
  // Quiebre de la media larga sin confirmar (ver SMA200_CONFIRM_PCT arriba):
  // el estado de tendencia todavía no cambió, pero el usuario tiene que
  // enterarse hoy, no mañana. No puntúa — si puntuara, volvería el salto de
  // "Compra fuerte" a "Venta" en un día que esta confirmación vino a evitar.
  if (sma200Unconfirmed && sma200 !== null) signals.push({
    kind: 'sma200_unconfirmed', tone: 'gold', trigger: true,
    title: aboveSma200 === true
      ? `Hoy cerró bajo su promedio largo (${fmtLevel(sma200)}) por primera vez`
      : `Hoy cerró sobre su promedio largo (${fmtLevel(sma200)}) por primera vez`,
    detail: aboveSma200 === true
      ? 'Un solo cierre apenas por debajo todavía no cambia la tendencia de fondo: pasa seguido y se revierte al día siguiente. Si mañana vuelve a cerrar abajo, ahí sí cambia la lectura — hoy es para mirar, no para actuar.'
      : 'Un solo cierre apenas por encima todavía no confirma que la tendencia giró a favor. Si mañana aguanta, ahí sí cambia la lectura — comprar por este primer cierre es anticiparse.',
    tech: `Cierre al otro lado de la SMA200 por menos de ${SMA200_CONFIRM_PCT}% — falta confirmación`,
  })
  if (distLowPct <= 5) signals.push({
    kind: 'near_52w_low', tone: 'coral', trigger: false,
    title: 'Está en su punto más bajo del año',
    detail: 'A menos de 5% de su precio mínimo de los últimos 12 meses. Que esté "barata" no siempre significa oportunidad: a veces sigue cayendo.',
    tech: 'Mínimo de 52 semanas',
  })

  // Integridad de datos: un cambio diario de ±40% suele ser un split no
  // ajustado del proveedor (o una noticia extrema). Si es split, promedios,
  // rango anual y retornos quedan distorsionados — hay que decirlo (caso
  // SNDK: "+3675% en un año").
  let dataJump: { date: string; pct: number } | null = null
  for (let i = Math.max(1, start252); i <= lastIdx; i++) {
    const chg = ((closes[i] - closes[i - 1]) / closes[i - 1]) * 100
    if (Math.abs(chg) >= 40 && (dataJump === null || Math.abs(chg) > Math.abs(dataJump.pct))) {
      dataJump = { date: dates[i], pct: Math.round(chg * 10) / 10 }
    }
  }
  if (dataJump) signals.push({
    kind: 'data_jump', tone: 'neutral', trigger: false,
    title: 'Ojo: hay un salto brusco en la historia de precios',
    detail: `El ${fmtDateShort(dataJump.date)} el precio saltó ${dataJump.pct > 0 ? '+' : ''}${dataJump.pct}% en un día. Puede ser una noticia extrema — o un split/ajuste que el proveedor de datos no aplicó. Si es lo segundo, los promedios, el rango anual y los retornos de esta ficha están distorsionados: tómalos con pinzas.`,
    tech: `Cambio diario de ${dataJump.pct > 0 ? '+' : ''}${dataJump.pct}% el ${dataJump.date}`,
  })

  // ── Radar: cerca de pasar (aviso anticipado, pensado para quien compra) ────
  // La antesala de las señales: nada de esto puntúa en el rating, pero le dice
  // al usuario semanal qué acciones conviene tener al ojo los próximos días.
  const watch: TechnicalSignal[] = []

  // Acercándose a un piso confiable (3-8% por encima; ≤3% ya es señal).
  // Solo si el precio VIENE CAYENDO: "se acerca a un piso" subiendo en
  // máximos anuales no tiene sentido (caso KO +1.6% en máximos).
  const fallingWeek = lastIdx >= 5 && closes[lastIdx] < closes[lastIdx - 5]
  const supStrong = supportLevels.find(l => l.touches >= 2)
  if (supStrong && fallingWeek && !signals.some(s => s.kind === 'near_support')) {
    const d = Math.abs(supStrong.distPct)
    if (d > 3 && d <= 8) watch.push({
      kind: 'watch_support', tone: 'mint', trigger: false,
      title: `Se acerca a un piso que la frenó ${supStrong.touches} veces (${fmtLevel(supStrong.price)})`,
      detail: `Está a ${d}% de ese piso. Si sigue bajando hasta ahí, es la zona donde otros suelen comprar — y quienes compran por partes la usan como referencia para escalonar la entrada.`,
      tech: `Soporte en ${fmtLevel(supStrong.price)}, a ${supStrong.distPct}%`,
    })
  }

  // Cerca de intentar romper un techo, con tendencia a favor (3-6% por debajo).
  // Gateado: con divergencia bajista o MACD bajista activos no se anuncia
  // "confirmación para comprar" — contradecía a la lectura "Venta" (caso INTC).
  // ...ni en euforia (≥40% sobre el promedio): "confirmación para comprar"
  // no puede convivir con "entrar es comprarle el riesgo a otro".
  const resStrong = resistanceLevels.find(l => l.touches >= 2)
  if (resStrong && aboveSma200 === true && divergence !== 'bearish' && macdCross !== 'bearish'
      && (distPct === null || distPct < 40)
      && !signals.some(s => s.kind === 'near_resistance')) {
    const d = resStrong.distPct
    if (d > 3 && d <= 6) watch.push({
      kind: 'watch_breakout', tone: 'mint', trigger: false,
      title: `Cerca de intentar romper un techo (${fmtLevel(resStrong.price)})`,
      detail: `Está a +${d}% de un techo que la frenó ${resStrong.touches} veces, con la tendencia larga a favor. Si lo supera con decisión, muchos lo leen como confirmación para comprar.`,
      tech: `Resistencia en ${fmtLevel(resStrong.price)}, a +${d}%`,
    })
  }

  // Impulso enfriándose hacia la zona de rebote (RSI 30-40, aún sin señal)
  if (rsi14 !== null && rsi14 > 30 && rsi14 <= 40) watch.push({
    kind: 'watch_rsi_low', tone: 'mint', trigger: false,
    title: 'Viene cayendo rápido — se acerca a la zona donde suele rebotar',
    detail: 'La caída de estos días se está acercando al punto donde normalmente se frena y rebota, aunque todavía no llega. En simple: si te interesa esta acción, mírala estos días — puede estar cerca de un precio más conveniente.',
    tech: `RSI en ${Math.round(rsi14)} — recién bajo 30 se considera "cayó de más" (aún no llega)`,
  })
  // Impulso calentándose hacia sobrecompra (RSI 62-70) — útil para quien tiene la acción
  if (rsi14 !== null && rsi14 >= 62 && rsi14 < 70) watch.push({
    kind: 'watch_rsi_high', tone: 'gold', trigger: false,
    title: 'Subió con fuerza estos días — puede venir una pausa',
    detail: 'La subida de estos días se está acercando al punto donde normalmente descansa, aunque todavía no llega. En simple: comprar justo después de un estirón suele salir más caro — espera unos días a que se calme o baje un poco.',
    tech: `RSI en ${Math.round(rsi14)} — recién sobre 70 se considera "subió de más" (aún no llega)`,
  })

  // MACD por cruzar: histograma acercándose a cero con racha de 3+ días
  if (macdCross === null && histogram.length >= 4) {
    const [h4, h3, h2, h1] = histogram.slice(-4)
    if (h1 !== null && h2 !== null && h3 !== null && h4 !== null) {
      if (h1 < 0 && h1 > h2 && h2 > h3 && h3 > h4) watch.push({
        kind: 'watch_macd_up', tone: 'mint', trigger: false,
        title: 'El impulso se está dando vuelta al alza',
        detail: 'Lleva varios días seguidos recuperando fuerza, aunque todavía no confirma el giro. Si la mejora continúa, en los próximos días podría aparecer la señal de cruce.',
        tech: 'Histograma MACD subiendo hacia cero',
      })
      if (h1 > 0 && h1 < h2 && h2 < h3 && h3 < h4) watch.push({
        kind: 'watch_macd_down', tone: 'gold', trigger: false,
        title: 'El impulso se está desinflando',
        detail: 'Lleva varios días seguidos perdiendo fuerza, aunque todavía no confirma el giro a la baja. Atenta si tienes la acción: puede ser la antesala de un retroceso.',
        tech: 'Histograma MACD cayendo hacia cero',
      })
    }
  }

  // Cruce dorado por formarse: SMA50 bajo la SMA200 pero subiendo y a <1.5%
  if (cross === null && sma50 !== null && sma200 !== null && sma50 < sma200) {
    const gapPct = ((sma200 - sma50) / sma200) * 100
    const sma50Prev = smaLast(closes.slice(0, closes.length - 10), 50)
    if (gapPct <= 1.5 && sma50Prev !== null && sma50 > sma50Prev) watch.push({
      kind: 'watch_golden', tone: 'mint', trigger: false,
      title: 'A punto de confirmar un giro de tendencia al alza',
      detail: 'Su promedio de los últimos meses viene subiendo y está a punto de superar al de largo plazo — la señal clásica de cambio de tendencia podría confirmarse en las próximas semanas.',
      tech: `SMA50 a ${Math.round(gapPct * 10) / 10}% de cruzar la SMA200`,
    })
  }

  // ── Veredicto en 1-2 frases, en lenguaje cotidiano ────────────────────────
  const wks = `${weeksInState} semana${weeksInState !== 1 ? 's' : ''}`
  let verdict: string
  if (aboveSma200 === null) {
    verdict = 'Todavía no hay historia suficiente para evaluar hacia dónde va en el largo plazo (se necesitan ~10 meses de datos).'
  } else if (aboveSma200 && distPct !== null && distPct >= 40) {
    // La euforia manda sobre la "tendencia sana": +145% sobre el promedio no
    // se presenta como "subiendo de forma sostenida" (caso SNDK)
    verdict = `Subida vertical: lleva ${wks} sobre su promedio de largo plazo, pero va ${distPct}% por encima — eso ya no es tendencia sana, es euforia.`
  } else if (aboveSma200 && sma200Rising !== false) {
    verdict = `Viene subiendo de forma sostenida: lleva ${wks} por encima de su promedio de largo plazo${sma200Rising ? ', y ese promedio también apunta hacia arriba' : ''}.`
  } else if (!aboveSma200 && sma200Rising === false) {
    verdict = `Viene cayendo de forma sostenida: lleva ${wks} por debajo de su promedio de largo plazo, que también apunta hacia abajo.`
  } else {
    verdict = `Está en zona de cambio: hace ${wks} que va ${aboveSma200 ? 'por encima' : 'por debajo'} de su promedio de largo plazo, y ese promedio ${sma200Rising ? 'empieza a subir' : 'se está aplanando'}.`
  }
  // Bug real (ago 2026, reportado por Cas vía el informe semanal): esta
  // segunda frase solo cubría divergence/macdCross/range/support/resistance —
  // golden_cross, death_cross, rsi_oversold y rsi_overbought SÍ generan una
  // fila en `signals` (trigger:true) pero no tenían rama acá. Como el correo
  // semanal muestra por separado el primer elemento de esa lista
  // (weekSignals[0], ver notify-weekly-report), un ticker con death_cross Y
  // macd_bullish a la vez mostraba "La tendencia está girando a la baja"
  // (el bullet, tomado de weekSignals[0]) justo debajo de un veredicto que
  // decía "El impulso de las últimas semanas giró al alza" (esta frase,
  // que solo miraba macdCross) — dos lecturas contradictorias en la misma
  // tarjeta. El orden de abajo ahora replica EXACTO el orden en que se
  // empujan a `signals` más arriba (divergence → rsi → cross → macd →
  // volumen → rango/soporte/resistencia), así la frase siempre describe lo
  // mismo que weekSignals[0], nunca algo distinto.
  if (divergence === 'bullish')      verdict += ' Además, la caída muestra señales de agotamiento — a veces anticipa un rebote.'
  else if (divergence === 'bearish') verdict += ' Además, la subida muestra señales de agotamiento — puede venir una pausa.'
  else if (rsi14 !== null && rsi14 <= 30) verdict += ' Cayó muy rápido en poco tiempo — puede rebotar desde aquí, aunque también puede seguir cayendo.'
  else if (rsi14 !== null && rsi14 >= 70) verdict += ' Subió muy rápido en poco tiempo — aumenta la probabilidad de una pausa o un retroceso.'
  else if (cross === 'golden') verdict += ' La tendencia de fondo acaba de girar al alza.'
  else if (cross === 'death')  verdict += ' La tendencia de fondo acaba de girar a la baja.'
  else if (macdCross === 'bullish')  verdict += ' El impulso de las últimas semanas giró al alza.'
  else if (macdCross === 'bearish')  verdict += ' El impulso de las últimas semanas se está debilitando.'
  else if (volSignal === 'up')   verdict += ' Se movió con bastante más volumen comprador de lo normal.'
  else if (volSignal === 'down') verdict += ' Se movió con bastante más volumen vendedor de lo normal.'
  else if (signals.some(s => s.kind === 'range_squeeze'))   verdict += ' Está atrapada entre un piso y un techo muy cercanos: atenta a hacia qué lado rompe.'
  else if (signals.some(s => s.kind === 'near_support'))    verdict += ' Ahora mismo está tocando un piso que antes la frenó.'
  else if (signals.some(s => s.kind === 'near_resistance')) verdict += ' Ahora mismo está frente a un techo que antes la frenó.'
  else verdict += ' Esta semana no pasó nada fuera de lo normal.'

  // ── Lectura técnica agregada (regla automática y explícita, no asesoría) ──
  // Dos sumas separadas:
  //   trendScore   = ESTADO de fondo (SMA200, mínimos anuales) — contexto persistente
  //   triggerScore = EVENTOS recientes (cruces, divergencia, RSI, volumen, niveles)
  // Compra/venta exigen al menos un gatillo alineado: estar en tendencia alcista
  // por sí solo ya NO produce "Compra" permanente semana tras semana.
  const components: number[] = []
  const addComp = (pts: number) => { components.push(pts); return pts }

  let trendScore = 0
  if (aboveSma200 === true)  trendScore += addComp(sma200Rising === true  ? 2 : 1)
  if (aboveSma200 === false) trendScore += addComp(sma200Rising === false ? -2 : -1)
  if (distLowPct <= 5)       trendScore += addComp(-1)   // "cuchillo cayendo": mínimos anuales restan
  if (distPct !== null && distPct >= 40)      trendScore += addComp(-2)   // euforia/parábola: castigo doble
  else if (distPct !== null && distPct >= 15) trendScore += addComp(-1)   // sobre-extendida: comprar el estirón resta

  let triggerScore = 0
  // Nov 2026 (docs/INVESTIGACION_SENALES.md): divergencia alcista y cruce
  // dorado pesaban +2 (el doble que el resto) pero en ~9 años y 65 tickers
  // rindieron PEOR que el promedio a 1 mes, en ambas mitades del período y
  // también sin la watchlist. No alcanza para decir que restan (|t|<2), sí
  // para quitarles el peso doble. El lado vendedor queda en −2: proteger
  // capital no necesita la misma vara de evidencia.
  if (divergence === 'bullish') triggerScore += addComp(1)
  if (divergence === 'bearish') triggerScore += addComp(-2)
  if (cross === 'golden') triggerScore += addComp(1)
  if (cross === 'death')  triggerScore += addComp(-2)
  if (macdCross === 'bullish') triggerScore += addComp(1)
  if (macdCross === 'bearish') triggerScore += addComp(-1)
  if (volSignal === 'up')   triggerScore += addComp(1)
  if (volSignal === 'down') triggerScore += addComp(-1)
  if (rsi14 !== null && rsi14 <= 30) triggerScore += addComp(1)
  if (rsi14 !== null && rsi14 >= 70) triggerScore += addComp(-1)
  if (signals.some(s => s.kind === 'near_support'))    triggerScore += addComp(1)
  if (signals.some(s => s.kind === 'near_resistance')) triggerScore += addComp(-1)

  const score = trendScore + triggerScore
  // pros/cons cuentan los MISMOS componentes que forman el score (incluida la
  // tendencia): antes el banner podía decir "Compra · 0 a favor · 0 en contra".
  const pros = components.filter(p => p > 0).length
  const cons = components.filter(p => p < 0).length

  let label: RatingLabel
  if (score >= 5 && triggerScore >= 2)        label = 'compra_fuerte'
  else if (score >= 2 && triggerScore >= 1)   label = 'compra'
  else if (score <= -5 && triggerScore <= -2) label = 'venta_fuerte'
  else if (score <= -2 && triggerScore <= -1) label = 'venta'
  else                                        label = 'neutral'

  // Presión bajista con tendencia aún alcista: no alcanza para "Venta" (el
  // estado la compensa), pero para quien TIENE la acción es el aviso útil de
  // considerar toma de ganancias — llega antes de perder la SMA200.
  const caution = aboveSma200 === true && triggerScore <= -3

  const actionText: Record<RatingLabel, string> = {
    compra_fuerte: 'Compra fuerte',
    compra:        'Compra',
    neutral:       'Neutral — esperar',
    venta:         'Venta',
    venta_fuerte:  'Venta fuerte',
  }

  const rating: TechnicalRating = { score, trendScore, triggerScore, pros, cons, caution, label, action: actionText[label] }

  // ── Plan de entrada: directo y accionable, generado por código ────────────
  // Solo precios de niveles (no distancias) para que no envejezca intradía.
  const supRef = supportLevels.find(l => l.touches >= 2) ?? supportLevels[0] ?? null
  const resRef = resistanceLevels.find(l => l.touches >= 2) ?? resistanceLevels[0] ?? null
  const inMax     = distHighPct >= -2
  const stretched = (distPct !== null && distPct >= 15) || (rsi14 !== null && rsi14 >= 62)
  const inSqueeze = signals.some(s => s.kind === 'range_squeeze')
  const onSupport = signals.some(s => s.kind === 'near_support')
  // Zona de retroceso razonable en tendencia alcista: lo más alto entre el
  // piso fuerte más cercano y la SMA50 (el "respiro" clásico del comprador
  // semanal suele llegar antes al promedio de 50 que al piso)
  const pullbackRef = (() => {
    const cands: number[] = []
    if (supRef && supRef.price < price) cands.push(supRef.price)
    if (sma50 !== null && sma50 < price) cands.push(sma50)
    return cands.length > 0 ? Math.max(...cands) : null
  })()

  // ── P1 (roadmap largo plazo): semáforo de precio — mismos flags de arriba,
  // sin recalcular nada. 'conveniente' = está en la zona de un piso probado;
  // 'caro' = estirada o en máximos; 'justo' = ni una cosa ni la otra.
  const priceZone: PriceZone | null = aboveSma200 === true
    ? (onSupport ? 'conveniente' : (stretched || inMax) ? 'caro' : 'justo')
    : null

  let entryPlan: string
  if (aboveSma200 === false) {
    entryPlan = 'No compres. Sin base mientras siga bajo su promedio largo: espera un cruce alcista de MACD o una divergencia alcista antes de considerar entrar — hasta entonces, fuera del radar de compra.'
  } else if (label === 'compra' || label === 'compra_fuerte') {
    // Coherencia (caso AAPL): si el contexto dice "estirada/en máximos", el
    // plan no puede decir "adelante" a secas — y un stop a −8% con el próximo
    // techo a +2% es una relación que hay que decir en voz alta.
    const riskPct   = supRef ? Math.round(Math.abs(supRef.distPct)) : null
    const rewardPct = resRef && resRef.distPct > 0 ? resRef.distPct : null
    let plan = (inMax || stretched)
      ? `Compra, pero por partes: estarías comprando ${inMax ? 'en máximos' : 'estirada'} — no entres todo de una vez.`
      : 'Compra: los gatillos están a favor.'
    if (supRef) {
      plan += ` Línea de salida: ${fmtLevel(supRef.price)}${riskPct !== null && riskPct > 6 ? ` — ojo, queda ~${riskPct}% abajo (stop caro); un retroceso antes de entrar lo abarata` : ''}.`
    } else {
      plan += ' No hay piso probado cerca: define tu precio de salida ANTES de entrar.'
    }
    if (riskPct !== null && rewardPct !== null && rewardPct < riskPct) {
      plan += ` Además el próximo techo está a +${rewardPct}% y tu salida a −${riskPct}%: la relación no te favorece aquí — piénsalo dos veces.`
    }
    entryPlan = plan
  } else if (label === 'venta' || label === 'venta_fuerte' || caution || (distPct !== null && distPct >= 40)) {
    const waits: string[] = []
    if (supRef) waits.push(`un retroceso a ${fmtLevel(supRef.price)} que aguante 2-3 cierres`)
    if (resRef) waits.push(`una ruptura de ${fmtLevel(resRef.price)} con volumen`)
    entryPlan = waits.length > 0
      ? `No compres hoy: no hay base para entrar. Lo que la crearía: ${waits.join(', o ')}.`
      : 'No compres hoy: no hay base para entrar — deja que se enfríe y que construya un piso primero.'
  } else if (inSqueeze && resRef && supRef) {
    entryPlan = `Espera: atrapada en rango. Compra recién si rompe ${fmtLevel(resRef.price)} hacia arriba con volumen, o si rebota con fuerza desde ${fmtLevel(supRef.price)} — antes de eso, entrar es adivinar el lado.`
  } else if (onSupport && supRef) {
    entryPlan = `Compra si respeta el piso probado (${fmtLevel(supRef.price)}) un par de cierres — es de las entradas con más base. Si lo pierde, no entres: se cae la razón.`
  } else {
    entryPlan = 'Espera: tendencia sana pero sin gatillo todavía. Compra recién en un retroceso a un piso o con una señal del radar — comprar sin gatillo es pagar por impaciencia.'
  }

  // ── Plan de compra por tramos (%), regla determinista ─────────────────────
  // Para el comprador semanal que pregunta "¿cuánto y dónde?":
  //   bajista → nada · euforia → solo condicionado (retroceso/ruptura) ·
  //   rango → 50/50 en los bordes · compra limpia → 60 ahora / 40 respiro ·
  //   compra estirada/en máximos → 30/40/30 escalonado · en el piso → 70/30 ·
  //   sin gatillo → 100 en el respiro. Los % suman 100 de lo destinado.
  const tr = (pct: number, cond: string, now = false): BuyTranche => ({ pct, cond, now })
  let buy: BuyTranche[]
  if (aboveSma200 !== true) {
    buy = []
  } else if (distPct !== null && distPct >= 40) {
    // Euforia: nada "ahora"; entrar solo con el precio corregido o confirmado
    buy = supRef === null ? [] : resRef !== null
      ? [
          tr(60, `si retrocede a ${fmtLevel(supRef.price)} y aguanta 2-3 cierres`),
          tr(40, `solo si rompe ${fmtLevel(resRef.price)} con volumen`),
        ]
      : [tr(100, `si retrocede a ${fmtLevel(supRef.price)} y aguanta 2-3 cierres`)]
  } else if (inSqueeze && resRef && supRef) {
    buy = [
      tr(50, `si rompe ${fmtLevel(resRef.price)} con volumen`),
      tr(50, `si rebota con fuerza en ${fmtLevel(supRef.price)}`),
    ]
  } else if ((label === 'compra' || label === 'compra_fuerte') && !inMax && !stretched) {
    buy = pullbackRef !== null
      ? [tr(60, `ahora (${fmtLevel(price)})`, true), tr(40, `si baja a ~${fmtLevel(pullbackRef)}`)]
      : [tr(100, `ahora (${fmtLevel(price)})`, true)]
  } else if (label === 'compra' || label === 'compra_fuerte') {
    // Estirada o en máximos: escalonado 30/40/30
    if (pullbackRef !== null && supRef !== null && supRef.price < pullbackRef * 0.99) {
      buy = [
        tr(30, `ahora (${fmtLevel(price)})`, true),
        tr(40, `si baja a ~${fmtLevel(pullbackRef)}`),
        tr(30, `si toca el piso ${fmtLevel(supRef.price)} y aguanta`),
      ]
    } else if (pullbackRef !== null) {
      buy = [tr(30, `ahora (${fmtLevel(price)})`, true), tr(70, `si baja a ~${fmtLevel(pullbackRef)}`)]
    } else {
      buy = [tr(30, `ahora (${fmtLevel(price)})`, true), tr(70, 'espera un respiro de unos días para el resto')]
    }
  } else if (onSupport && supRef) {
    // Dic 2026 (casos PFE y MSFT, reportados por Cas): esta rama se alcanza
    // solo cuando la lectura NO es de compra (las de compra salen arriba), y
    // aun así marcaba now=true — "compra ahora, está en la zona del piso" con
    // rating Neutral o Venta. Peor: el propio entryPlan de esta misma rama
    // dice "Compra SI respeta el piso un par de cierres". El texto pedía
    // confirmación y el tramo decía "ahora": dos lecturas opuestas del mismo
    // dato. En el log real (signal_snapshots) esto produjo 8 de 19 señales de
    // "comprar hoy" en 3 semanas — MSFT cinco días seguidos mientras caía
    // −8.7pp contra el SPY, y PFE el 11 y el 14 de diciembre, un día antes de
    // que perdiera el piso. Estar CERCA de un piso no es que el piso aguantó.
    const nextFloor = supportLevels.find(l => l.price < supRef.price * 0.99) ?? null
    buy = nextFloor
      ? [
          tr(70, `si aguanta ${fmtLevel(supRef.price)} un par de cierres`),
          tr(30, `si baja al siguiente piso ${fmtLevel(nextFloor.price)}`),
        ]
      : [tr(100, `si aguanta ${fmtLevel(supRef.price)} un par de cierres`)]
  } else {
    buy = pullbackRef !== null ? [tr(100, `si baja a ~${fmtLevel(pullbackRef)}`)] : []
  }

  // ── Plan de salida por tramos (%), para quien TIENE la posición ───────────
  // Maximizar no es vender arriba una vez: es cortar perdedoras rápido, dejar
  // correr ganadoras con alarma móvil (max entre piso fuerte y SMA50, con 2
  // cierres para evitar sustos intradía) y escalonar en zonas calientes.
  const str = (pct: number, cond: string, now = false): SellTranche => ({ pct, cond, now })
  const hotZone = caution || (rsi14 !== null && rsi14 >= 70) || (distPct !== null && distPct >= 40) || divergence === 'bearish'
  // Referencia de SALIDA: lo más alto entre el nivel estructural (piso/SMA50)
  // y el stop chandelier por volatilidad (máximo de ~22 ruedas − 3×ATR). El
  // chandelier sube junto al precio: tras un estirón fuerte protege la
  // ganancia mucho antes de que el precio vuelva hasta un piso viejo — y al
  // estar hecho de la volatilidad PROPIA del ticker, no ahoga a las movidas
  // ni les da aire de más a las tranquilas. Solo salidas: las entradas siguen
  // usando pisos con historia.
  const exitRef = (() => {
    const cands: number[] = []
    if (pullbackRef !== null) cands.push(pullbackRef)
    if (atr14 !== null) {
      const ch = chandelierStop(highs, atr14)
      if (ch < price) cands.push(ch)
    }
    return cands.length > 0 ? Math.max(...cands) : null
  })()
  let sell: SellTranche[]
  let sellPlan: string
  // Ver el comentario del campo en TechnicalAnalysis: solo los dos casos que
  // hoy cierran con "si vas ganando… / si vas perdiendo…" lo llenan; el
  // resto queda en null porque su texto no depende de tu costo.
  let sellPlanSplit: TechnicalAnalysis['sellPlanSplit'] = null
  // Alarma estructurada (mismo precio que va en el texto de los tramos):
  // permite mostrar "a X% de la alarma" en tablas sin parsear strings
  let alarm: number | null = null
  if (aboveSma200 === false) {
    // Ojo con la redacción: el análisis no conoce TU costo — puedes ir ganando
    // aunque la acción esté en tendencia bajista (compraste más abajo). El
    // texto cubre ambos casos; el % personal se ve al lado en la misma tarjeta.
    sell = [str(100, 'en el próximo rebote — la tendencia ya no la sostiene', true)]
    // Este SÍ es el caso "sal de verdad" — cambio de tendencia de fondo, no
    // toma de ganancia parcial. Texto explícito para que no se confunda con
    // el trim de hotZone de abajo (a pedido de Cas, ago 2026: quería un
    // "rojo ultra fuerte" bien diferenciado del "vende una parte pero
    // mantén para largo plazo").
    sellPlanSplit = {
      base:    'Vende: la tendencia de largo plazo se dio vuelta — esto ya no es "aguanta, es de largo plazo", técnicamente no hay razón para seguir adentro.',
      winning: 'Vas ganando: vende ahora y protege esa ganancia antes de que se achique.',
      losing:  'Vas perdiendo: no esperes a "quedar a mano" — ahí es donde más plata se pierde. Salir con esta pérdida y poner esa plata en algo con tendencia a favor recupera más rápido que esperar a que ESTA vuelva.',
    }
    sellPlan = 'Vende: la tendencia de largo plazo se dio vuelta — esto ya no es "aguanta, es de largo plazo", técnicamente no hay razón para seguir adentro. Si vas ganando, vende ahora y protege esa ganancia antes de que se achique; si vas perdiendo, no esperes a "quedar a mano" — ahí es donde más plata se pierde.'
  } else if (hotZone) {
    sell = exitRef !== null
      ? [
          str(40, `ahora (${fmtLevel(price)}) — reduce riesgo en zona caliente`, true),
          str(60, `si pierde ${fmtLevel(exitRef)} en 2 cierres`),
        ]
      : [str(40, `ahora (${fmtLevel(price)}) — reduce riesgo en zona caliente`, true), str(60, 'con la alarma de salida que definas')]
    // Neutral respecto de TU costo: el análisis no lo conoce. Vender una parte
    // en zona caliente es gestión de riesgo hacia adelante — asegura ganancia
    // si vas arriba, achica el golpe si vas abajo. A pedido de Cas (ago 2026):
    // esto NO es señal de salida — deja explícito que la tendencia de fondo
    // sigue viva y la posición de largo plazo no cambia, para que no se
    // confunda con el caso de arriba (tendencia realmente dada vuelta).
    sellPlanSplit = {
      base:    'Vende una parte para asegurar la ganancia — no es señal de salida, la tendencia de fondo sigue viva: es solo un respiro después de una subida fuerte, y estas zonas calientes suelen tener caídas violentas.',
      winning: 'Vas ganando: esa parte protege ganancia real. Deja correr el resto con la alarma puesta — tu posición de largo plazo sigue en pie.',
      losing:  'Vas perdiendo: esa parte achica el golpe si la caída sigue. Deja correr el resto con la alarma puesta — tu posición de largo plazo sigue en pie.',
    }
    sellPlan = 'Vende una parte para asegurar la ganancia — no es señal de salida, la tendencia de fondo sigue viva: es solo un respiro después de una subida fuerte, y estas zonas calientes suelen tener caídas violentas. Si vas ganando, esa parte protege ganancia real; si vas perdiendo, achica el golpe. Deja correr el resto con la alarma puesta — tu posición de largo plazo sigue en pie.'
    alarm = exitRef
  } else if (inSqueeze && supRef) {
    sell = [str(100, `solo si rompe ${fmtLevel(supRef.price)} hacia abajo con claridad`)]
    sellPlan = 'No vendas todavía: en rango estrecho el propio rango define la salida — mientras el piso aguante, espera.'
    alarm = supRef.price
  } else {
    sell = exitRef !== null
      ? [str(100, `solo si pierde ${fmtLevel(exitRef)} dos cierres seguidos`)]
      : [str(100, 'define tu alarma: el % que estás dispuesto a devolver')]
    sellPlan = resRef !== null && resRef.price > price
      ? `No vendas: déjala correr, las ganadoras se venden lo más tarde posible. Si llega a ${fmtLevel(resRef.price)} con el impulso ya caliente, ahí sí evalúa asegurar una parte.`
      : 'No vendas: déjala correr. Las ganadoras se venden lo más tarde posible — la alarma móvil hace el trabajo de vigilar por ti.'
    alarm = exitRef
  }

  // ── Gráfico 12 meses (downsampled a ~130 puntos) ─────────────────────────
  const chartStart = start252
  const chartLen   = closes.length - chartStart
  const step       = Math.max(1, Math.ceil(chartLen / 130))
  const chart: ChartPoint[] = []
  for (let i = chartStart; i < closes.length; i += step) {
    chart.push({ date: dates[i], close: closes[i], sma200: sma200Full[i] })
  }
  if (chart[chart.length - 1]?.date !== asOf) {
    chart.push({ date: asOf, close: price, sma200 })
  }

  return {
    price, asOf, verdict, entryPlan, buy, sell, sellPlan, sellPlanSplit, alarm, priceZone, buyZone: pullbackRef, rating,
    trend: { aboveSma200, weeksInState, sma200Rising, sma200, distPct },
    rsi14, atr14, atrPct, divergence, macdCross, volumeSignal: volSignal,
    supportLevels, resistanceLevels,
    high52, low52, distHighPct, distLowPct, returns,
    chart, signals, watch,
    sma20, sma50, sma200,
    supports:    supportLevels.map(l => l.price),
    resistances: resistanceLevels.map(l => l.price),
  }
}

function fmtLevel(v: number): string {
  return '$' + v.toLocaleString('es-CL', { maximumFractionDigits: v >= 100 ? 0 : 2 })
}

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
function fmtDateShort(dateStr: string): string {
  const [y, m] = dateStr.split('-').map(Number)
  return `${MONTHS_ES[m - 1]} ${String(y).slice(2)}`
}
