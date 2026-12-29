import { esc, hero, list, pctSigned, plural, renderEmail, rows, section, small, stats, text, usd, usdSigned, type Item, type Mail, type Row, type Tone } from '../_shared/email.ts'
import { convictionChips, isBuyDecision, type ConvictionTier, type DecisionLike, type PriceZone, type TickerInfo } from '../_shared/stocks.ts'

export interface Signal {
  user_id:    string
  ticker:     string
  kind:       'buy' | 'sell' | 'caution' | 'target' | 'hold'
  message:    string
  price:      number
  change_pct: number
  strong:     boolean
  watch:      boolean
  // Los MISMOS números y etiquetas que muestra la app, calculados una vez en
  // sync-prices: el correo y /inversiones no pueden decir cosas distintas.
  conviction_score: number | null
  conviction_tier:  ConvictionTier | null
  price_zone:       PriceZone | null
}
// La decisión de portafolio (daily_decisions). ticker=null significa "hoy no
// compres nada": un veredicto explícito, no la ausencia de una compra.
export interface Decision extends DecisionLike { user_id: string }

export interface DigestData {
  siteUrl: string; displayName: string; signals: Signal[]
  infoMap: Map<string, TickerInfo>; sharesMap: Map<string, number>
  decision: Decision | null
  /** "Mar 29 dic" */
  closeLabel: string
}

/** Accionable = algo que conviene revisar, sea o no un gatillo "fuerte". */
export const isAction = (kind: Signal['kind']) => kind === 'buy' || kind === 'sell' || kind === 'target'

const KIND: Record<Signal['kind'], { text: string; tone: Tone }> = {
  buy:     { text: 'Señal de compra', tone: 'good' },
  sell:    { text: 'Señal de venta', tone: 'urgent' },
  caution: { text: 'Toma de ganancias', tone: 'soon' },
  target:  { text: 'Llegó a tu precio', tone: 'info' },
  hold:    { text: 'Mantener', tone: 'neutral' },
}

/** Gatillo de compra con convicción baja o precio caro: no es una compra limpia. */
const isWeakBuy = (s: Signal) =>
  s.kind === 'buy' && ((s.conviction_score !== null && s.conviction_score < 55) || s.price_zone === 'caro')

const fmtShares = (n: number) => n.toLocaleString('es-CL', { maximumFractionDigits: 2 })

/** Día sin señales: cómo le fue a lo que tiene y qué se movió más. Datos, no señales. */
function quietRows(signals: Signal[], sharesMap: Map<string, number>): Row[] {
  const out: Row[] = []
  let value = 0, change = 0
  for (const s of signals) {
    const shares = sharesMap.get(s.ticker) ?? 0
    if (shares <= 0) continue
    value  += shares * s.price
    change += shares * (s.price - s.price / (1 + s.change_pct / 100))
  }
  if (value > 0) {
    const before = value - change
    out.push({ label: 'Tus acciones', value: usd(value), strong: true })
    out.push({ label: 'Cambio de hoy', value: `${usdSigned(change)} (${pctSigned(before > 0 ? (change / before) * 100 : 0)})`, tone: change >= 0 ? 'good' : 'urgent' })
  }
  const mover = [...signals].sort((x, y) => Math.abs(y.change_pct) - Math.abs(x.change_pct))[0]
  if (mover && Math.abs(mover.change_pct) >= 1) {
    out.push({ label: 'La que más se movió', value: `${mover.ticker} ${pctSigned(mover.change_pct)}`, tone: mover.change_pct >= 0 ? 'good' : 'urgent' })
  }
  return out
}

export function digestMail(d: DigestData): Mail {
  const actions = d.signals.filter(s => isAction(s.kind))
  const n = actions.length
  const count = (tone: Tone | undefined, ...k: Signal['kind'][]) => {
    const c = d.signals.filter(s => k.includes(s.kind)).length
    return { value: String(c), tone: c > 0 ? tone : undefined }
  }
  const buy = d.decision && isBuyDecision(d.decision) ? d.decision : null
  const quiet = n === 0 ? quietRows(d.signals, d.sharesMap) : []

  const card = (s: Signal): Item => {
    const info = d.infoMap.get(s.ticker), shares = d.sharesMap.get(s.ticker) ?? 0
    return {
      title: s.ticker, badge: s.ticker, domain: info?.domain,
      sub: [info?.name ?? '', shares > 0 ? `tienes ${fmtShares(shares)}` : ''].filter(Boolean).join(', ') || undefined,
      value: usd(s.price), valueSub: pctSigned(s.change_pct), valueSubTone: s.change_pct >= 0 ? 'good' : 'urgent',
      chips: [KIND[s.kind], ...convictionChips(s.conviction_score, s.conviction_tier, s.price_zone)],
      text: s.message,
      warn: isWeakBuy(s) ? 'Tiene señal, pero no es de las mejores compras: revisa la convicción y el precio antes de entrar.' : undefined,
    }
  }

  const decision = d.decision
    ? hero(buy
      ? { label: 'La compra de hoy', value: buy.ticker!, note: `${buy.suggested_usd !== null ? `Compra hasta ${usd(buy.suggested_usd, 0)}. ` : ''}Convicción ${Math.round(buy.score)} de 100.` }
      : { label: 'La decisión de hoy', value: 'No compres nada', note: d.decision.verdict })
    : ''

  return {
    subject: buy ? `Hoy conviene comprar ${buy.ticker}${n > 0 ? `, y hay ${plural(n, 'señal', 'señales')} por revisar` : ''}`
      : n > 0 ? `${plural(n, 'señal', 'señales')} por revisar en tus acciones` : 'Tus acciones hoy: nada urgente',
    html: renderEmail({
      siteUrl: d.siteUrl, context: `Inversiones · Cierre ${d.closeLabel}`,
      title: n > 0 ? `Tienes ${plural(n, 'señal', 'señales')} por revisar` : 'Hoy no hay nada urgente', hello: d.displayName,
      preheader: n > 0 ? actions.slice(0, 3).map(s => `${s.ticker}: ${KIND[s.kind].text.toLowerCase()}`).join('. ') + '.' : 'Todo se movió dentro de lo esperado.',
      blocks: [
        text(`Revisamos ${d.signals.length === 1 ? 'la acción que sigues' : `las ${d.signals.length} acciones que sigues`} al cierre de la bolsa.`),
        decision,
        ...(buy ? buy.reasons.slice(0, 2).map(r => text(esc(r))) : []),
        stats([
          { label: 'Comprar', ...count('good', 'buy') },
          { label: 'Vender', ...count('urgent', 'sell') },
          { label: 'Mantener', ...count(undefined, 'hold', 'caution') },
        ]),
        ...(quiet.length ? [section('Tu día en números'), rows(quiet)] : []),
        ...(n > 0 ? [section('Por revisar', 'La convicción es la misma que ves en la app: no toda señal es igual de buena.'), list(actions.map(card))] : []),
        small('Análisis automático al cierre, no asesoría financiera. Las decisiones son tuyas.'),
      ],
      cta: { text: 'Ver mis acciones', url: `${d.siteUrl}/inversiones?view=watchlist` },
      reason: 'Recibes este correo cada día al cierre de la bolsa.',
    }),
  }
}

export function sample(siteUrl: string, quiet = false): DigestData {
  const s = (ticker: string, kind: Signal['kind'], price: number, change_pct: number, message: string, score: number | null, tier: ConvictionTier | null, zone: PriceZone | null): Signal =>
    ({ user_id: 'x', ticker, kind, message, price, change_pct, strong: false, watch: false, conviction_score: score, conviction_tier: tier, price_zone: zone })
  const calm = [
    s('META', 'hold', 669.21, 0.4, 'tendencia estable', 48, 'neutral', 'justo'),
    s('SPY', 'hold', 754.95, 0.3, 'dentro de rango', 55, 'compra', 'justo'),
    s('MU', 'caution', 979.3, -1.2, 'Débil, cerca de soporte', 41, 'neutral', 'caro'),
  ]
  const active = [
    s('MELI', 'sell', 1852.22, -3.4, 'Cruzó por debajo de su media de 50 días. Considera tomar ganancias.', 22, 'venta', 'caro'),
    s('NVDA', 'buy', 210.96, 2.6, 'Rebotó en su media de 20 días con volumen alto.', 78, 'compra_fuerte', 'conveniente'),
    // Señal de compra con convicción baja y precio caro: debe verse la advertencia.
    s('AMZN', 'buy', 271.58, 15.3, 'El impulso de mediano plazo mejora.', 39, 'neutral', 'caro'),
  ]
  return {
    siteUrl, displayName: 'Cas', closeLabel: 'mar 29 dic', signals: quiet ? calm : [...active, ...calm],
    infoMap: new Map([
      ['MELI', { name: 'MercadoLibre', domain: 'mercadolibre.com' }], ['NVDA', { name: 'NVIDIA', domain: 'nvidia.com' }],
      ['AMZN', { name: 'Amazon.com', domain: null }], ['META', { name: 'Meta Platforms', domain: 'meta.com' }],
    ]),
    sharesMap: new Map([['MELI', 0.3], ['NVDA', 2.1], ['META', 1.5]]),
    decision: quiet
      ? { user_id: 'x', ticker: null, tier: null, score: 0, suggested_usd: null, verdict: 'Nada de tu lista tiene un caso claro de compra hoy.', reasons: [] }
      : { user_id: 'x', ticker: 'NVDA', tier: 'compra', score: 78, suggested_usd: 450, verdict: '', reasons: ['Lectura técnica a favor: 2 señales a favor, ninguna en contra.', 'Arriesgas 4,2% para un potencial de 11,0%.'] },
  }
}
