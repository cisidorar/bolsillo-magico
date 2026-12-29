import { dayLong, esc, hero, inDays, list, pct, pctSigned, plural, renderEmail, rows, section, small, text, usd, usdSigned, type Item, type Mail, type Row, type Tone } from '../_shared/email.ts'
import { convictionChips, isBuyDecision, type ConvictionTier, type PriceZone, type TickerInfo } from '../_shared/stocks.ts'

// ── Tipos del payload (calculado por app/api/cron/weekly-report en Next) ────

interface Observation { date: string; value: number }
interface MacroSeriesData { series: string; label: string; unit: string; observations: Observation[]; asOf: string }

interface TechnicalSignal { kind: string; tone: 'mint' | 'coral' | 'gold' | 'neutral'; title: string; detail: string; trigger: boolean }


export interface WeeklyTickerData {
  ticker:           string
  owned:            boolean
  price:            number
  ratingLabel:      'compra_fuerte' | 'compra' | 'neutral' | 'venta' | 'venta_fuerte'
  ratingAction:     string
  verdict:          string
  weekSignals:      TechnicalSignal[]
  nextEarningsDate: string | null
  // ago 2026 (bug reportado por Cas: "veo cosas diferentes en el correo y en
  // la página" — NVDA aparecía "Neutral" acá y "70/100 · Conveniente, mejor
  // compra del día" en la app): ratingLabel viene de analysis.rating, un
  // gatillo técnico puro y distinto de computeConviction() (técnico + riesgo/
  // recompensa + track record + fuerza vs. SPY), que es lo que muestra la
  // app. Estos dos campos son el MISMO número/etiqueta que ve en /inversiones,
  // calculados una vez por ticker en lib/weekly-report.ts.
  convictionScore:  number
  convictionTier:   ConvictionTier
  priceZone:        PriceZone | null
}

// jul/ago 2026: cuando una venta generó mucha más ganancia de la que SPY
// habría dado con los mismos flujos, la sombra de SPY se va a negativo y se
// pisa a 0 — sin el flag `degenerate`, esto se ve como "le ganaste al mercado
// por el 100% de tu cartera", limpio pero engañoso (bug real, reproducido con
// datos de Cas: lib/benchmark.ts + components/PerformanceSection.tsx ya lo
// arreglaron en la app; este correo usaba una copia del tipo sin el campo
// nuevo y seguía mostrando el número sin la advertencia).
// ago 2026: `distorted` cubre el escalón previo a degenerate — la sombra no
// llega a negativo pero queda casi en cero (bug real de Cas: "+1315,1% vs.
// SPY" con solo US$284 de sombra). Mismo campo que ya expone lib/benchmark.ts
// a la app — antes este correo calculaba su propio umbral ad-hoc (>200%)
// duplicando la regla en vez de leerla de una sola fuente.
interface SpyBenchmarkResult { diffUsd: number; diffPct: number | null; asOfDate: string; degenerate: boolean; distorted: boolean }

interface DecisionPayload {
  ticker: string | null; tier: string | null; score: number
  suggested_usd: number | null; verdict: string; reasons: string[]
}

interface SignalPayload { ticker: string; kind: string; message: string; price: number }

// "Lo que viene esta semana" — calculado en el cron (Next), ver
// computeWeekAhead en app/api/cron/weekly-report/route.ts. Campos en null
// cuando falta FRED_API_KEY o no hay reunión de la Fed dentro de la ventana.
interface WeekAhead {
  fomcDate:     string | null
  currentRate:  number | null
  direction:    'alzas' | 'estable' | 'bajas' | null
  impliedMoves: number | null
  spreadBp:     number | null
}

// ago 2026 (Cas: "me gustaria que diga cuanto es el aumento del porcentaje
// la ganancia de la semana no en comparacion al mercado"): cambio propio del
// valor de la cartera en acciones en los últimos 7 días — sin comparar
// contra SPY, que es lo que ya cubre spyBenchmark (y que además es
// acumulado desde el primer aporte, no semanal). Opcional por el mismo
// motivo que weekAhead: informes generados antes de este cambio no lo traen.
interface WeekReturn { valueUsd: number; gainUsd: number; gainPct: number }

export interface WeeklyReportPayload {
  items:           WeeklyTickerData[]
  skippedTickers:  string[]
  spyBenchmark:    SpyBenchmarkResult | null
  weekReturn?:     WeekReturn | null
  macro:           Partial<Record<string, MacroSeriesData | null>>
  weekAhead?:      WeekAhead | null   // opcional: informes generados antes de ago 2026 no lo traen
  todayDecision:   DecisionPayload | null
  todaySignals:    SignalPayload[]
  generatedAt:     string
}

export interface WeeklyData {
  siteUrl: string; displayName: string; payload: WeeklyReportPayload
  infoMap: Map<string, TickerInfo>
  /** "4 de enero" */
  weekLabel: string
}

// ── Contexto macro: mismas fórmulas que lib/yield-curve.ts y lib/yoy-change.ts
// del monorepo Next — se reimplementan acá porque la Edge Function (Deno) no
// puede importar código de app/lib directamente. Si esas fórmulas cambian,
// actualizar también acá. ──────────────────────────────────────────────────

function latestObs(series: MacroSeriesData | null | undefined): Observation | null {
  if (!series || series.observations.length === 0) return null
  return series.observations[series.observations.length - 1]
}

function yoyPct(series: MacroSeriesData | null | undefined): number | null {
  const latest = latestObs(series)
  if (!latest || !series) return null
  const sorted = [...series.observations].sort((a, b) => a.date.localeCompare(b.date))
  const d = new Date(latest.date + 'T12:00:00')
  d.setFullYear(d.getFullYear() - 1)
  const target = d.toISOString().slice(0, 10)
  let yearAgo: Observation | null = null
  for (const o of sorted) {
    if (o.date > target) break
    yearAgo = o
  }
  if (!yearAgo || yearAgo.value === 0) return null
  return ((latest.value - yearAgo.value) / yearAgo.value) * 100
}

function macroRows(macro: WeeklyReportPayload['macro']): Row[] {
  const dff = latestObs(macro.DFF), dgs10 = latestObs(macro.DGS10), dgs2 = latestObs(macro.DGS2), oil = latestObs(macro.DCOILWTICO)
  const cpi = yoyPct(macro.CPIAUCSL)
  const spread = dgs10 && dgs2 ? dgs10.value - dgs2.value : null
  return [
    ...(dff ? [{ label: 'Tasa de la Fed', value: pct(dff.value, 2) }] : []),
    ...(cpi !== null ? [{ label: 'Inflación en EE. UU., 12 meses', value: pct(cpi, 1) }] : []),
    ...(spread !== null ? [{ label: 'Bono a 10 años menos bono a 2', value: `${pctSigned(spread, 2).replace('%', '')} puntos` }] : []),
    ...(oil ? [{ label: 'Petróleo WTI', value: usd(oil.value, 0) }] : []),
  ]
}

function daysUntil(iso: string): number {
  const target = new Date(iso + 'T12:00:00').getTime()
  const today  = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Santiago' }))
  today.setHours(12, 0, 0, 0)
  return Math.round((target - today.getTime()) / 86_400_000)
}

/** Qué se espera de la Fed, en una frase. `impliedMoves` es el número de
 *  movimientos de 25pb que el mercado tiene descontados (DGS2−DFF), no una
 *  predicción de esta reunión puntual — se redacta como tal. */
function fedExpectationText(w: WeekAhead): string {
  if (w.currentRate === null) return 'Se publica la decisión de tasas.'
  const rate = `La tasa hoy está en ${w.currentRate.toFixed(2).replace('.', ',')}%.`
  if (w.direction === null || w.direction === 'estable') {
    return `${rate} El mercado no espera cambios: lo más probable es que la deje igual.`
  }
  const n = Math.abs(w.impliedMoves ?? 0)
  const verbo = w.direction === 'alzas' ? 'suba' : 'baje'
  const signo = w.direction === 'alzas' ? 1 : -1
  const destino = (w.currentRate + signo * n * 0.25).toFixed(2).replace('.', ',')
  if (n === 0) return `${rate} El mercado no espera cambios en esta reunión.`
  return `${rate} El mercado espera que ${verbo} unos ${(n * 0.25).toFixed(2).replace('.', ',')} puntos en los próximos meses (cerca de ${destino}%), no necesariamente en esta reunión.`
}

// Lo único sobre lo que todavía se puede decidir: la reunión de la Fed y los
// resultados de sus acciones en los próximos 7 días.
function weekAheadBlocks(w: WeekAhead | null | undefined, items: WeeklyTickerData[], infoMap: Map<string, TickerInfo>): string[] {
  const out: string[] = []
  if (w?.fomcDate) {
    out.push(list([{
      title: `La Fed decide su tasa ${inDays(daysUntil(w.fomcDate))}`, sub: dayLong(w.fomcDate), text: fedExpectationText(w),
      warn: 'Ese día la bolsa se mueve fuerte en ambos sentidos: si ibas a comprar, espera al cierre.',
    }]))
  }
  const earnings = items
    .filter(i => i.nextEarningsDate !== null)
    .map(i => ({ i, days: daysUntil(i.nextEarningsDate!) }))
    .filter(e => e.days >= 0 && e.days <= 7)
    .sort((a, b) => (Number(b.i.owned) - Number(a.i.owned)) || a.days - b.days)
  if (earnings.length) {
    out.push(list(earnings.map(({ i, days }) => ({
      title: i.ticker, badge: i.ticker, domain: infoMap.get(i.ticker)?.domain,
      sub: `Publica resultados ${inDays(days)}${i.owned ? ', la tienes' : ''}`,
    }))))
    if (earnings.some(e => e.i.owned)) out.push(small('El día que publica resultados, una acción puede moverse entre 5% y 10% en cualquier dirección. No es día para comprar más ni para vender por nervios.'))
  }
  return [section('Lo que viene'), ...(out.length ? out : [text('Semana tranquila: no decide la Fed y ninguna de tus acciones publica resultados.')])]
}

// ── Veredicto accionable: "¿compro o vendo sí o sí?" ────────────────────────
// Cas: "si debo comprar sí o sí o vender sí o sí". El resto del correo describe
// estado; esto se moja. Umbrales deliberadamente altos — que casi siempre diga
// "nada urgente" es la respuesta correcta y hace que cuando SÍ aparezca algo,
// signifique algo.
//
// ago 2026 (bug real, encontrado revisando una queja implícita de Cas —
// "revisa si estas recomendaciones te hacen sentido" sobre un correo que
// decía "Comprar sí o sí: SOXL" arriba y más abajo, en la ficha del mismo
// SOXL, "Neutral — esperar"): `mustBuy`/`mustSell` solo miraban convictionTier
// (score compuesto), nunca ratingLabel (la lectura técnica que sí se muestra
// en la píldora de cada ticker) — así que un ticker con convicción alta pero
// SIN gatillo técnico activo esta semana terminaba "comprar sí o sí" arriba y
// "Neutral" en su propia ficha. Para alguien sin mucho conocimiento técnico
// eso lee como que el correo se contradice a sí mismo. Ahora exige que ambas
// lecturas — convicción Y técnica — apunten para el mismo lado; si no
// coinciden, no es un "sí o sí", es como mucho una fila más abajo. Comprar
// además exige que NO esté en zona "Cara" — recomendar comprar algo etiquetado
// como caro en la misma ficha es la otra contradicción que confunde.
function mustBuy(i: WeeklyTickerData): boolean {
  if (i.ratingLabel !== 'compra' && i.ratingLabel !== 'compra_fuerte') return false
  if (i.priceZone === 'caro') return false
  if (i.convictionTier === 'compra_fuerte') return true
  return i.convictionScore >= 75 && i.convictionTier === 'compra'
}
function mustSell(i: WeeklyTickerData): boolean {
  if (!i.owned) return false
  const technicalSell  = i.ratingLabel === 'venta' || i.ratingLabel === 'venta_fuerte'
  const convictionSell = i.convictionTier === 'venta' || i.convictionTier === 'evitar'
  return technicalSell && convictionSell
}

// ago 2026 (Cas, tres vueltas: 1) "itera y busca mejorar, para una persona
// que no tiene muchos conocimientos, algo ocupada"; 2) más tajante: "no
// quiero que me llegue la informacion de todas las acciones que sigo,
// solamente me interesa saber de ellas si se mueven o si hay oportunidades";
// 3) con capturas de MCD/IBM/UBER mostrando "Neutral — esperar" y aun así
// apareciendo en la lista: "siento que esto no es tan relevante"): la v2
// todavía dejaba pasar CUALQUIER gatillo técnico (`weekSignals.length > 0`),
// aunque fuera una observación neutra ("atrapada en rango estrecho", "tocando
// un piso que ya la frenó 8 veces") sin que el rating cambiara de opinión —
// eso no es "se mueve" ni "hay oportunidad", es solo comentario de contexto.
// Cada ticker que SÍ es una oportunidad real (rating compra/venta) ya entra
// por `ratingLabel !== 'neutral'` sin necesitar la segunda condición — se
// saca esa condición entera en vez de acotarla, porque no agregaba ningún
// caso real que no estuviera ya cubierto.
function hasNews(item: WeeklyTickerData): boolean {
  return item.ratingLabel !== 'neutral'
}

const RATING_TONE: Record<WeeklyTickerData['ratingLabel'], Tone> = { compra_fuerte: 'good', compra: 'good', neutral: 'neutral', venta: 'urgent', venta_fuerte: 'urgent' }

export function weeklyMail(d: WeeklyData): Mail {
  const p = d.payload
  const byScore = (dir: 1 | -1) => (a: WeeklyTickerData, z: WeeklyTickerData) => dir * (a.convictionScore - z.convictionScore)
  const buys  = p.items.filter(mustBuy).sort(byScore(-1)).slice(0, 3)
  const sells = p.items.filter(mustSell).sort(byScore(1)).slice(0, 3)
  const news  = p.items.filter(hasNews)
  const quiet = p.items.length - news.length
  // Las que ya están en comprar o vender no se repiten más abajo.
  const shown = news.filter(i => !buys.includes(i) && !sells.includes(i))
  const urgent = buys.length + sells.length

  const base = (i: WeeklyTickerData): Item => ({
    title: i.ticker, badge: i.ticker, domain: d.infoMap.get(i.ticker)?.domain, value: usd(i.price),
    sub: [d.infoMap.get(i.ticker)?.name ?? '', i.owned ? 'la tienes' : ''].filter(Boolean).join(', ') || undefined,
    chips: convictionChips(i.convictionScore, i.convictionTier, i.priceZone), text: i.verdict || undefined,
  })

  // La compra de hoy se omite si el veredicto semanal ya trae compras: una sola
  // respuesta a "¿qué compro?". Y "nada" se dice una sola vez.
  const dec = p.todayDecision
  const decision = !dec || buys.length ? [] : isBuyDecision(dec)
    ? [section(`La compra de hoy: ${dec.ticker}`), text(`${dec.suggested_usd !== null ? `Compra hasta <strong>${usd(dec.suggested_usd, 0)}</strong>. ` : ''}Convicción ${Math.round(dec.score)} de 100.`), ...dec.reasons.slice(0, 2).map(r => text(esc(r)))]
    : sells.length ? [section('Hoy no compres nada de tu lista'), text(esc(dec.verdict))] : []

  const w = p.weekReturn
  const context = macroRows(p.macro)
  const title = urgent ? `${plural(urgent, 'decisión', 'decisiones')} para esta semana` : 'Esta semana no hay nada urgente'
  return {
    subject: buys.length || sells.length
      ? `Tu semana: ${[buys.length ? `comprar ${buys.map(i => i.ticker).join(', ')}` : '', sells.length ? `vender ${sells.map(i => i.ticker).join(', ')}` : ''].filter(Boolean).join(' y ')}`
      : 'Tu semana en la bolsa: nada urgente',
    html: renderEmail({
      siteUrl: d.siteUrl, context: `Inversiones · Semana del ${d.weekLabel}`, title, hello: d.displayName,
      preheader: w ? `Tus acciones ${w.gainUsd >= 0 ? 'ganaron' : 'perdieron'} ${usd(Math.abs(w.gainUsd))} en 7 días.` : 'Lo que pasó y lo que viene.',
      blocks: [
        text(urgent ? 'Primero lo que pide una decisión y después lo que viene.' : 'Ninguna acción está tan barata como para comprar sí o sí, ni tan deteriorada como para vender sí o sí. No hacer nada también es una decisión.'),
        w ? hero({ label: 'Tus acciones en 7 días', value: usdSigned(w.gainUsd), note: `${pctSigned(w.gainPct)} con las acciones que tienes hoy.` }) : '',
        ...(buys.length ? [section('Comprar sí o sí'), list(buys.map(base))] : []),
        ...(sells.length ? [section('Vender sí o sí'), list(sells.map(base))] : []),
        ...weekAheadBlocks(p.weekAhead, p.items, d.infoMap),
        ...decision,
        ...(shown.length ? [section(urgent ? 'También tienen novedad' : 'Con novedad esta semana'), list(shown.map(i => ({
          ...base(i),
          chips: [{ text: i.ratingAction, tone: RATING_TONE[i.ratingLabel] }, ...(base(i).chips ?? [])],
        })))] : []),
        quiet > 0 ? small(`${news.length ? `Otras ${quiet}` : `Las ${quiet}`} acciones que sigues no tienen novedad.`.replace(/^(Otras|Las) 1 acciones que sigues no tienen/, 'Una acción que sigues no tiene')) : '',
        p.skippedTickers.length ? small(`Todavía sin historia suficiente: ${p.skippedTickers.join(', ')}.`) : '',
        ...(context.length ? [section('Contexto de mercado'), rows(context)] : []),
        small('Análisis automático, no asesoría financiera. Los niveles son cálculos, no predicciones.'),
      ],
      cta: { text: 'Ver mis acciones', url: `${d.siteUrl}/inversiones` },
      reason: 'Recibes este correo cada domingo por la noche.',
    }),
  }
}

export function sample(siteUrl: string, quiet = false): WeeklyData {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
  const t = (ticker: string, over: Partial<WeeklyTickerData>): WeeklyTickerData => ({
    ticker, owned: false, price: 100, ratingLabel: 'neutral', ratingAction: 'Neutral, esperar', verdict: '', weekSignals: [],
    nextEarningsDate: null, convictionScore: 50, convictionTier: 'neutral', priceZone: 'justo', ...over,
  })
  const m = (series: string, value: number, prev?: number): MacroSeriesData => ({
    series, label: series, unit: '%', asOf: '2026-12-01',
    observations: [...(prev ? [{ date: '2025-12-01', value: prev }] : []), { date: '2026-12-01', value }],
  })
  return {
    siteUrl, displayName: 'Cas', weekLabel: '4 de enero',
    infoMap: new Map([['NVDA', { name: 'NVIDIA', domain: 'nvidia.com' }], ['MELI', { name: 'MercadoLibre', domain: 'mercadolibre.com' }], ['KO', { name: 'Coca-Cola', domain: null }]]),
    payload: {
      items: [
        ...(quiet ? [] : [
          t('NVDA', { owned: true, price: 210.96, ratingLabel: 'compra', ratingAction: 'Comprar', verdict: 'La tendencia es alcista y el precio volvió a un nivel razonable.', convictionScore: 82, convictionTier: 'compra_fuerte', priceZone: 'conveniente' }),
          t('MELI', { owned: true, price: 1852.22, ratingLabel: 'venta', ratingAction: 'Vender', verdict: 'Perdió su soporte de los últimos meses.', convictionScore: 24, convictionTier: 'venta', priceZone: 'caro' }),
        ]),
        ...(quiet ? [] : [t('AMZN', { price: 271.58, ratingLabel: 'compra', ratingAction: 'Comprar', verdict: 'El impulso mejora, pero el precio ya subió bastante.', convictionScore: 47, priceZone: 'caro' })]),
        t('KO', { owned: true, price: 68.4, nextEarningsDate: quiet ? null : day(3) }), t('META', { price: 669.21 }),
      ],
      skippedTickers: quiet ? [] : ['XYZ'], spyBenchmark: null, weekReturn: { valueUsd: 6536, gainUsd: quiet ? -48.2 : 132.4, gainPct: quiet ? -0.7 : 2.1 },
      macro: { DFF: m('DFF', 3.63), DGS10: m('DGS10', 4.12), DGS2: m('DGS2', 3.55), DCOILWTICO: m('DCOILWTICO', 71), CPIAUCSL: m('CPIAUCSL', 330, 321) },
      weekAhead: quiet ? null : { fomcDate: day(5), currentRate: 3.63, direction: 'bajas', impliedMoves: -1, spreadBp: -8 },
      todayDecision: null, todaySignals: [], generatedAt: '',
    },
  }
}
