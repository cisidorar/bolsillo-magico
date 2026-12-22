import { describe, it, expect } from 'vitest'
import {
  analyze, smaLast, smaSeries, rsiWilder, macd,
  atrSeries, chandelierStop, positionSizeUsd,
  type DailyCandles,
} from './technical'

// ── Fixtures sintéticas ───────────────────────────────────────────────────────
// Series construidas a mano cuyas propiedades conocemos con certeza. La meta
// NO es validar cada número, sino CONGELAR las reglas de decisión que ya
// calibramos (casos reales KO/SNDK/INTC/MELI): que una iteración futura no
// vuelva a introducir "Compra permanente en uptrend", "asegura ganancia" en
// euforia comprable, planes de compra en tendencia bajista, etc.

/** Días hábiles consecutivos desde 2025-01-06 (lunes). */
function tradingDates(n: number): string[] {
  const out: string[] = []
  const d = new Date('2025-01-06T12:00:00Z')
  while (out.length < n) {
    const dow = d.getUTCDay()
    if (dow !== 0 && dow !== 6) out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

function toCandles(closes: number[], volumes?: number[]): DailyCandles {
  return {
    closes,
    dates:   tradingDates(closes.length),
    highs:   closes.map(c => c * 1.01),
    lows:    closes.map(c => c * 0.99),
    volumes: volumes ?? closes.map(() => 1_000_000),
  }
}

/** Tendencia alcista suave (+~0.1%/día) con oscilación para RSI moderado. */
function uptrendCloses(n = 320): number[] {
  return Array.from({ length: n }, (_, i) => 100 * Math.pow(1.001, i) + Math.sin(i / 4) * 1.5)
}

/** Plano 200 días y luego parabólico +1.5%/día — euforia tipo SNDK. */
function euphoricCloses(): number[] {
  const flat = Array.from({ length: 220 }, (_, i) => 100 + Math.sin(i / 4))
  const boom = Array.from({ length: 100 }, (_, i) => 100 * Math.pow(1.015, i + 1))
  return [...flat, ...boom]
}

/** Tendencia bajista sostenida (−~0.15%/día) con oscilación. */
function downtrendCloses(n = 320): number[] {
  return Array.from({ length: n }, (_, i) => 150 * Math.pow(0.9985, i) + Math.sin(i / 4) * 1.2)
}

// ── Indicadores puros ─────────────────────────────────────────────────────────

describe('indicadores', () => {
  it('smaLast promedia los últimos n', () => {
    expect(smaLast([1, 2, 3, 4, 5], 5)).toBe(3)
    expect(smaLast([1, 2, 3], 5)).toBeNull()
  })

  it('smaSeries queda alineada con closes', () => {
    const s = smaSeries([2, 4, 6, 8], 2)
    expect(s).toHaveLength(4)
    expect(s[0]).toBeNull()
    expect(s[1]).toBe(3)
    expect(s[3]).toBe(7)
  })

  it('rsiWilder respeta los extremos', () => {
    const allUp   = Array.from({ length: 30 }, (_, i) => 100 + i)
    const allDown = Array.from({ length: 30 }, (_, i) => 100 - i)
    expect(rsiWilder(allUp)).toBe(100)
    expect(rsiWilder(allDown)).toBe(0)
  })

  it('macd devuelve series alineadas', () => {
    const closes = uptrendCloses(100)
    const { macdLine, signalLine, histogram } = macd(closes)
    expect(macdLine).toHaveLength(100)
    expect(signalLine).toHaveLength(100)
    expect(histogram).toHaveLength(100)
  })

  it('atrSeries: rango constante da ATR igual al rango', () => {
    const n = 40
    const closes = Array.from({ length: n }, () => 100)
    const highs  = closes.map(c => c + 1)
    const lows   = closes.map(c => c - 1)
    const atr = atrSeries(highs, lows, closes, 14)
    expect(atr[n - 1]).toBeCloseTo(2, 5)   // TR = high − low = 2 todos los días
    expect(atr[13]).toBeNull()             // alineación: null hasta tener period+1 datos
  })

  it('chandelierStop queda bajo el máximo reciente por mult×ATR', () => {
    const highs = Array.from({ length: 30 }, (_, i) => 100 + i)   // máximo = 129
    expect(chandelierStop(highs, 2, 22, 3)).toBe(129 - 6)
  })

  it('positionSizeUsd: la regla del 1% dimensiona por distancia al stop', () => {
    // Portafolio $10.000, riesgo 1% = $100; stop a −5% → posición máx $2.000
    const s = positionSizeUsd(10_000, 100, 95, 1)
    expect(s).not.toBeNull()
    expect(s!.riskUsd).toBe(100)
    expect(s!.stopDistPct).toBe(5)
    expect(s!.maxUsd).toBe(2000)
  })

  it('positionSizeUsd: nunca sugiere más que el portafolio completo', () => {
    // Stop pegado al precio (−0.5%): sin tope sería 2× el portafolio
    const s = positionSizeUsd(10_000, 100, 99.5, 1)
    expect(s!.maxUsd).toBeLessThanOrEqual(10_000)
  })

  it('positionSizeUsd: sin stop bajo el precio no hay sugerencia', () => {
    expect(positionSizeUsd(10_000, 100, null)).toBeNull()
    expect(positionSizeUsd(10_000, 100, 101)).toBeNull()
    expect(positionSizeUsd(0, 100, 95)).toBeNull()
  })
})

// ── Escenario 1: uptrend sano sin gatillos ────────────────────────────────────

describe('uptrend sano', () => {
  const a = analyze(toCandles(uptrendCloses()))

  it('detecta la tendencia de fondo', () => {
    expect(a.trend.aboveSma200).toBe(true)
    expect(a.trend.sma200Rising).toBe(true)
  })

  it('nunca lee Venta con tendencia sana', () => {
    expect(['venta', 'venta_fuerte']).not.toContain(a.rating.label)
  })

  it('el plan de salida es "dejar correr": nada ejecutable hoy y con alarma', () => {
    expect(a.sell.some(t => t.now)).toBe(false)
    expect(a.alarm).not.toBeNull()
    expect(a.alarm!).toBeLessThan(a.price)
  })

  it('expone la volatilidad (ATR) y la alarma respeta el aire de 3×ATR o el nivel estructural', () => {
    expect(a.atr14).not.toBeNull()
    expect(a.atrPct).toBeGreaterThan(0)
    // La alarma nunca queda pegada al precio: como mínimo conserva el mayor
    // entre el nivel estructural y el chandelier — siempre bajo el precio
    expect(a.alarm!).toBeLessThan(a.price)
    expect(a.alarm!).toBeGreaterThan(a.price * 0.7)   // y tampoco absurdamente lejos en un uptrend suave
  })

  it('los tramos de compra suman 100% cuando existen', () => {
    if (a.buy.length > 0) {
      expect(a.buy.reduce((s, t) => s + t.pct, 0)).toBe(100)
    }
  })

  it('P1: con tendencia a favor siempre hay semáforo de precio', () => {
    expect(['conveniente', 'justo', 'caro']).toContain(a.priceZone)
  })

  it('P2: la zona de compra, si existe, queda siempre bajo el precio actual', () => {
    if (a.buyZone !== null) expect(a.buyZone).toBeLessThan(a.price)
  })
})

// ── Escenario 2: euforia (caso SNDK +145% sobre SMA200) ──────────────────────

describe('euforia parabólica', () => {
  const a = analyze(toCandles(euphoricCloses()))

  it('está muy sobre su promedio y lo señala como extremo', () => {
    expect(a.trend.distPct!).toBeGreaterThanOrEqual(40)
    expect(a.signals.some(s => s.kind === 'overextended_extreme')).toBe(true)
  })

  it('el veredicto lidera con euforia, no con "tendencia sana"', () => {
    expect(a.verdict.toLowerCase()).toContain('euforia')
  })

  it('no ofrece comprar HOY: todo tramo de compra queda condicionado', () => {
    expect(a.buy.every(t => !t.now)).toBe(true)
  })

  it('el radar no anuncia "romper techo = comprar" en euforia', () => {
    expect(a.watch.some(w => w.kind === 'watch_breakout')).toBe(false)
  })

  it('para quien la tiene: asegurar una parte AHORA (zona caliente)', () => {
    expect(a.sell.some(t => t.now)).toBe(true)
  })

  it('la euforia castiga el score de tendencia (−2)', () => {
    expect(a.rating.trendScore).toBeLessThanOrEqual(0)
  })

  it('P1: euforia se lee "Caro" — nunca "Conveniente"', () => {
    expect(a.priceZone).toBe('caro')
  })
})

// ── Escenario 3: tendencia bajista ────────────────────────────────────────────

describe('tendencia bajista', () => {
  const a = analyze(toCandles(downtrendCloses()))

  it('detecta el estado', () => {
    expect(a.trend.aboveSma200).toBe(false)
  })

  it('sin plan de compra: bajista = fuera del radar', () => {
    expect(a.buy).toHaveLength(0)
    expect(a.entryPlan).toContain('Sin base')
  })

  it('salida total ejecutable hoy, sin alarma pendiente', () => {
    expect(a.sell).toHaveLength(1)
    expect(a.sell[0].pct).toBe(100)
    expect(a.sell[0].now).toBe(true)
    expect(a.alarm).toBeNull()
  })

  it('el texto de salida no asume que el usuario va perdiendo (caso MELI +10%)', () => {
    expect(a.sellPlan).not.toContain('recuperar tu precio de compra')
    expect(a.sellPlan.toLowerCase()).toContain('si vas ganando')
  })

  // sep 2026 (Cas: "itera sobre esta recomendacion"): sellPlan tiene que
  // seguir cubriendo los dos casos porque analyze() no conoce el costo — el
  // correo y el cron lo usan tal cual. Pero además expone las ramas por
  // separado para que la app, que SÍ conoce la posición, muestre solo la que
  // aplica en vez de hacer que el usuario se ubique en un texto con "si…/si…".
  it('expone las ramas de ganancia/pérdida por separado para personalizar', () => {
    expect(a.sellPlanSplit).not.toBeNull()
    expect(a.sellPlanSplit!.base).toMatch(/^Vende/)
    expect(a.sellPlanSplit!.winning.toLowerCase()).toContain('vas ganando')
    expect(a.sellPlanSplit!.losing.toLowerCase()).toContain('vas perdiendo')
    // Ninguna rama puede traer el "si …" condicional: son excluyentes, ya
    // resueltas — si volviera, la app mostraría de nuevo las dos lecturas.
    expect(a.sellPlanSplit!.winning.toLowerCase()).not.toContain('si vas')
    expect(a.sellPlanSplit!.losing.toLowerCase()).not.toContain('si vas')
  })

  it('nunca lee Compra bajo el promedio largo', () => {
    expect(['compra', 'compra_fuerte']).not.toContain(a.rating.label)
  })

  it('el copy es imperativo, no una lista de avisos (jul 2026 — a pedido de Cas)', () => {
    // "No compres" / "Vende" al frente, no "ten en cuenta que" o "es posible que"
    expect(a.entryPlan).toMatch(/^No compres/)
    expect(a.sellPlan).toMatch(/^Vende/)
  })

  it('P1: sin tendencia a favor no hay semáforo de precio ("barata" no es lo mismo que "conveniente")', () => {
    expect(a.priceZone).toBeNull()
  })
})

// ── Escenario 4: salto brusco (split no ajustado, caso SNDK +3675% anual) ────

describe('integridad de datos', () => {
  it('un cambio diario de ±40% dispara la advertencia data_jump', () => {
    const closes = uptrendCloses()
    closes[closes.length - 30] = closes[closes.length - 31] * 1.6   // +60% en un día
    const a = analyze(toCandles(closes))
    expect(a.signals.some(s => s.kind === 'data_jump')).toBe(true)
  })
})

// ── Escenario 5: volumen inusual dentro de la semana (cadencia semanal) ──────

describe('volumen inusual', () => {
  it('un spike hace 3 días sigue visible (no solo el último día)', () => {
    const closes = uptrendCloses()
    const volumes = closes.map(() => 1_000_000)
    const idx = closes.length - 4                    // hace 3 días hábiles
    volumes[idx] = 3_000_000
    closes[idx]  = closes[idx - 1] * 1.03            // +3% ese día
    const a = analyze(toCandles(closes, volumes))
    expect(a.volumeSignal).toBe('up')
  })
})

// ── Pesos de los gatillos (nov 2026, docs/INVESTIGACION_SENALES.md) ──────────
// Divergencia alcista y cruce dorado bajaron de +2 a +1: en ~9 años y 65
// tickers rindieron peor que el promedio a 1 mes. El lado vendedor sigue en −2.
// Este test recalcula triggerScore desde los campos del análisis con los
// pesos documentados — si alguien vuelve a tocar un peso sin actualizar la
// tabla de docs/WATCHLIST_TECNICO.md, falla acá.
describe('pesos de gatillos del rating', () => {
  const expectedTrigger = (a: ReturnType<typeof analyze>): number => {
    const has = (k: string) => a.signals.some(s => s.kind === k)
    let t = 0
    if (a.divergence === 'bullish') t += 1
    if (a.divergence === 'bearish') t -= 2
    if (has('golden_cross')) t += 1
    if (has('death_cross'))  t -= 2
    if (a.macdCross === 'bullish') t += 1
    if (a.macdCross === 'bearish') t -= 1
    if (a.volumeSignal === 'up')   t += 1
    if (a.volumeSignal === 'down') t -= 1
    if (a.rsi14 !== null && a.rsi14 <= 30) t += 1
    if (a.rsi14 !== null && a.rsi14 >= 70) t -= 1
    if (has('near_support'))    t += 1
    if (has('near_resistance')) t -= 1
    return t
  }

  it('el cruce dorado suma +1 (no +2) y el resto de gatillos suma lo documentado', () => {
    // Caída larga y luego recuperación: en algún punto la SMA50 cruza sobre la SMA200
    const full = Array.from({ length: 520 }, (_, i) =>
      (i < 260 ? 150 - i * 0.2 : 98 + (i - 260) * 0.35) + Math.sin(i / 3) * 1.2)
    let sawGolden = false
    for (let n = 300; n <= full.length; n += 2) {
      const a = analyze(toCandles(full.slice(0, n)))
      expect(a.rating.triggerScore).toBe(expectedTrigger(a))
      if (a.signals.some(s => s.kind === 'golden_cross')) sawGolden = true
    }
    expect(sawGolden).toBe(true)
  })
})

// ── Confirmación del quiebre de la SMA200 (dic 2026, caso PFE) ───────────────
// Cas compró PFE el lunes 14 con la app diciendo "compra" y el martes 15 le
// dijo "Venta": el precio cerró 0.7% bajo su SMA200 un solo día y el estado de
// tendencia saltó de +2 a −1. El estado de fondo ahora pide confirmación.
describe('quiebre de la SMA200 sin confirmar', () => {
  /** Agrega `days` cierres, cada uno a `underPct` % bajo la SMA200 resultante
   *  (negativo = por encima). Despeja x en x = (1−u)·(S199+x)/200. */
  function appendAtSma(base: number[], underPct: number, days = 1): number[] {
    const out = [...base]
    const u = underPct / 100
    for (let d = 0; d < days; d++) {
      const s199 = out.slice(-199).reduce((a, b) => a + b, 0)
      out.push((1 - u) * s199 / (199 + u))
    }
    return out
  }

  it('un cierre apenas bajo la media (0.7%) NO cambia el estado de tendencia', () => {
    const a = analyze(toCandles(appendAtSma(uptrendCloses(320), 0.7)))
    expect(a.trend.aboveSma200).toBe(true)
    expect(a.rating.trendScore).toBeGreaterThan(0)
    expect(a.trend.distPct).toBeLessThan(0)          // el precio SÍ está abajo, y se informa
    expect((a.trend.weeksInState ?? 0)).toBeGreaterThan(1)   // la racha no se reinicia por un día
  })

  it('…pero lo avisa el mismo día con una señal propia que no puntúa', () => {
    const a = analyze(toCandles(appendAtSma(uptrendCloses(320), 0.7)))
    const sig = a.signals.find(s => s.kind === 'sma200_unconfirmed')
    expect(sig).toBeDefined()
    expect(sig!.tone).toBe('gold')                   // chip, no banner (jerarquía UX5)
    expect(sig!.title).toMatch(/promedio largo/i)
    // La señal informa, no castiga: con la tendencia intacta la lectura no
    // puede ser "Venta fuerte" por un cierre de un día.
    expect(a.rating.label).not.toBe('venta_fuerte')
  })

  it('dos cierres seguidos abajo sí confirman el cambio de estado', () => {
    const a = analyze(toCandles(appendAtSma(uptrendCloses(320), 0.7, 2)))
    expect(a.trend.aboveSma200).toBe(false)
    expect(a.signals.some(s => s.kind === 'sma200_unconfirmed')).toBe(false)
  })

  it('un quiebre amplio (≥1.5%) confirma de inmediato, sin esperar al día siguiente', () => {
    const a = analyze(toCandles(appendAtSma(uptrendCloses(320), 3)))
    expect(a.trend.aboveSma200).toBe(false)
    expect(a.signals.some(s => s.kind === 'sma200_unconfirmed')).toBe(false)
  })

  it('con el precio alternando a ambos lados día por medio, el estado no se da vuelta', () => {
    // Nunca hay dos cierres seguidos del mismo lado ni un quiebre amplio: el
    // estado tiene que quedarse quieto, no invertirse cada día (que es lo que
    // pasaba al mirar solo "¿ayer estuvo del otro lado?").
    const flapping = Array.from({ length: 330 }, (_, i) => 100 + (i % 2 === 0 ? -0.3 : 0.3))
    const states = Array.from({ length: 10 }, (_, k) =>
      analyze(toCandles(flapping.slice(0, flapping.length - k))).trend.aboveSma200)
    expect(new Set(states).size).toBe(1)
  })

  it('es simétrico: un solo cierre por encima en tendencia bajista no la vuelve alcista', () => {
    const a = analyze(toCandles(appendAtSma(downtrendCloses(320), -0.7)))
    expect(a.trend.aboveSma200).toBe(false)
    expect(a.signals.some(s => s.kind === 'sma200_unconfirmed')).toBe(true)
    expect(['compra', 'compra_fuerte']).not.toContain(a.rating.label)
    expect(a.buy).toEqual([])                        // bajo la media larga: sin plan de compra
  })
})

// ── "Está en la zona del piso" no es "compra ahora" (dic 2026) ───────────────
// Casos PFE (11 y 14 dic) y MSFT (5 días seguidos de nov): con la lectura en
// Neutral, el tramo decía "ahora — está en la zona del piso" mientras el plan
// de entrada de la misma rama decía "compra SI respeta el piso un par de
// cierres". Estar cerca de un piso no es que el piso haya aguantado.
describe('tramo de compra en la zona del piso', () => {
  /** Base plana, salto de nivel y dos visitas a un piso ~119 bien por encima
   *  de la SMA200, con el techo lejos (no es rango estrecho): la forma exacta
   *  en la que PFE y MSFT quedaban "Neutral, pero compra ahora". */
  const seg = (from: number, to: number, n: number) =>
    Array.from({ length: n }, (_, i) => from + (to - from) * (i + 1) / n + Math.sin(i / 3) * 0.4)
  const floorVisits = [
    ...Array.from({ length: 240 }, (_, i) => 100 + Math.sin(i / 5) * 1.5),
    ...seg(100, 131, 18),
    ...seg(131, 120, 18), ...seg(120, 132, 18),
    ...seg(132, 120.5, 18), ...seg(120.5, 131, 18),
    ...seg(131, 121, 12),
  ]

  it('con la lectura en Neutral, el tramo queda condicionado — no "ahora"', () => {
    const days: ReturnType<typeof analyze>[] = []
    for (let n = 300; n <= floorVisits.length; n++) {
      const a = analyze(toCandles(floorVisits.slice(0, n)))
      const isBuy = a.rating.label === 'compra' || a.rating.label === 'compra_fuerte'
      if (!isBuy && a.trend.aboveSma200 && a.signals.some(s => s.kind === 'near_support')) days.push(a)
    }
    expect(days.length).toBeGreaterThan(0)      // el caso ocurre de verdad en la serie
    for (const a of days) {
      expect(a.buy.some(t => t.now)).toBe(false)
      expect(a.buy.map(t => t.cond).join(' ')).toMatch(/aguanta/)
      // El tramo y el plan de entrada dicen lo mismo (antes se contradecían)
      expect(a.entryPlan).toMatch(/respeta el piso|cierres/)
    }
  })

  it('ningún día sin lectura de compra ofrece un tramo ejecutable hoy', () => {
    for (let n = 300; n <= floorVisits.length; n++) {
      const a = analyze(toCandles(floorVisits.slice(0, n)))
      const isBuy = a.rating.label === 'compra' || a.rating.label === 'compra_fuerte'
      if (!isBuy) expect(a.buy.some(t => t.now)).toBe(false)
    }
  })
})
