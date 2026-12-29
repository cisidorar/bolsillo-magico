import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, TrendingUp, Timer, Landmark, DollarSign, AlertTriangle, ShieldCheck } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import type { NetWorthResult, NetWorthHistoryPoint } from '@/lib/net-worth'
import type { GainResult, LiquidityBucket, ActiveLease } from '@/lib/patrimonio-insights'
import type { SharedPosition } from '@/lib/shared-position'
import RefreshStocksButton from './RefreshStocksButton'
import InfoTap from './InfoTap'
import PatrimonioDetailSheet from './PatrimonioDetailSheet'
import CategoryDetailModal from './CategoryDetailModal'
import EmergencyFundDetailModal from './EmergencyFundDetailModal'
import { GainCard, LiquidityCard, OtherBalancesCard } from './PatrimonioExtras'
import NetWorthHero from './analisis/NetWorthHero'
import { ASSET_COLORS, SPLIT_COLORS } from './analisis/SalarySplitCard'
import { MONTH_SHORT, MONTH_LONG, fmtDayShort, fmtDayLong } from '@/lib/chart-axis'

export interface RatePoint {
  label: string        // 'ene', 'feb', …
  rate: number | null  // % del ingreso no gastado; null = sin ingreso registrado
}

export interface CommitMonth {
  label: string  // 'ago', 'sep', …
  fixed: number  // CLP en cuotas + fijos + anuales
  card:  number  // CLP ya cargado a tarjetas de crédito que se factura ese mes
  total: number
}

// ago 2026 (Cas: "que se vea la cuenta con intereses y el DAP") — cada cuenta
// de ahorro y cada depósito a plazo por separado, en vez de un solo total
// "Ahorros líquidos" sin decir de dónde sale.
//
// sep 2026: `liquid` ya NO significa "está vencido" sino "cuenta como fondo
// de emergencia" — un DAP que vence dentro de 90 días sí cuenta (ver
// lib/emergency-fund.ts). Solo los de plazo largo quedan atenuados y fuera
// del total.
export interface EmergencyFundItem {
  label:  string   // nombre de la cuenta o banco del depósito
  amount: number   // capital + interés devengado a hoy
  liquid: boolean  // false = fuera del horizonte, no suma a monthsCovered
  note?:  string   // ej. "vence en 8 días", "+$18.110 de interés"
  // sep 2026: de dónde sale la fila — usado por el pop-up de Depósitos/Ahorro
  // en la card de Patrimonio neto para mostrar solo lo que corresponde.
  kind?:  'savings' | 'deposit'
}

interface Props {
  highlights: ReactNode            // "Lo importante hoy", justo bajo el héroe
  gain: GainResult | null
  ladder: LiquidityBucket[]
  rentals: ActiveLease[]
  shared: SharedPosition | null
  contributedThisMonth?: number    // CLP aportados este mes a la billetera USD (no es rendimiento)
  ratePoints: RatePoint[]          // 12 puntos, más antiguo → más reciente
  currentRate: number | null       // % del mes seleccionado
  currentSaved: number | null      // CLP ahorrados (o déficit) del mes seleccionado
  avg6: number | null              // promedio 6 meses completados
  avg12: number | null             // promedio 12 meses completados
  avg12Months?: number             // cuántos meses reales entran en avg12 (puede ser <12 con poca historia)
  totalSavings: number             // CLP líquidos en cuentas de ahorro
  savingsCount: number             // nº de cuentas de ahorro
  emergencyFundItems: EmergencyFundItem[]  // desglose por cuenta/depósito
  avgMonthlyExpense: number | null // gasto promedio mensual (meses completados)
  monthsCovered: number | null     // totalSavings / avgMonthlyExpense
  monthLabel: string               // 'Julio'
  prevMonthLabel: string           // 'Junio' (el sueldo que financió este mes)
  // UX: proyección para el mes en curso (la tasa cruda al día 5 es engañosa)
  projectedRate: number | null     // tasa estimada al cierre del mes
  dayOfMonth: number               // día de hoy (contexto del avance)
  isCurrentMonth: boolean          // el mes seleccionado es el mes en curso
  // F3: deuda comprometida a futuro
  commitMonths: CommitMonth[]      // próximos 6 meses
  commitNext: number               // CLP comprometido el próximo mes (fijos + tarjeta)
  commitRatio: number | null       // % del ingreso mensual ya comprometido
  cuotasPendingTotal: number       // CLP total de cuotas que faltan por pagar
  fixedMonthlyTotal: number        // CLP mensual en recurrentes indefinidos
  cardNextTotal: number            // CLP ya cargado a tarjetas que se paga el próximo mes
  freeMonthLabel: string | null    // primer mes donde bajan los fijos
  // F4: patrimonio neto
  netWorth: NetWorthResult | null
  // P1: deuda comprometida total (cuotas pendientes + tarjeta por facturar) —
  // se resta del patrimonio bruto para mostrar el neto REAL
  committedDebtTotal: number
  // Tickers de stock_positions del usuario — para el botón "Actualizar precios
  // ahora" del aviso de acciones no valorizadas (llama a /api/stock-price
  // directo, sin mandar a abrir Acciones y volver).
  stockTickers: string[]
  // ago 2026: curva semanal reconstruida (computeNetWorthWeeklyHistory) —
  // más rica que los snapshots mensuales cuando hay pocos meses de historia.
  // Ver PatrimonioCards' nwPoints para el fallback a snapshots mensuales.
  netWorthHistory: NetWorthHistoryPoint[]
}

// Se trunca (no se redondea): 2,96 meses no debe mostrarse como "3,0" cuando el
// hito de 3 meses todavía "falta $45.486".
function fmtMonths(v: number): string {
  return (Math.floor(v * 10) / 10).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/**
 * Tasa de ahorro mes a mes en HTML (no SVG escalado: a 375px la letra quedaba
 * ilegible). Un déficit mayor que el mejor ahorro se recorta para no aplastar
 * al resto; su cifra real queda escrita igual.
 */
function RateBars({ points }: { points: RatePoint[] }) {
  const values = points.map(p => p.rate).filter((r): r is number => r !== null)
  const posMax = Math.max(...values, 10)
  const worst = Math.max(...values.map(v => -v), 0)
  const negMax = Math.min(worst, posMax * 0.6)
  const PLOT = 96
  const posH = Math.round(PLOT * posMax / (posMax + negMax))
  const negH = PLOT - posH
  const text = points.filter(p => p.rate !== null).map(p => `${p.label} ${p.rate}%`).join(', ')

  return (
    <div role="img" aria-label={`Tasa de ahorro por mes: ${text}`}>
      <div className="flex gap-1 sm:gap-2" aria-hidden>
        {points.map((p, i) => {
          const isLast = i === points.length - 1
          const r = p.rate
          const color = r !== null && r < 0 ? 'var(--ink-3)' : isLast ? 'var(--primary)' : SPLIT_COLORS.invested
          return (
            <div key={i} className="flex-1 min-w-0 text-center text-[11px] tabular-nums" style={{ color: isLast ? 'var(--ink)' : 'var(--ink-2)' }}>
              <div className="flex flex-col justify-end" style={{ height: posH + 18 }}>
                {r !== null && r >= 0 && <><span className="font-semibold leading-[18px]">{r}</span><span className="block rounded-t-md" style={{ height: Math.max((r / posMax) * posH, 2), background: color }} /></>}
                {r === null && <span className="block" style={{ height: 2, background: 'var(--border)' }} />}
              </div>
              {negMax > 0 && (
                <div style={{ height: negH + 18 }}>
                  {r !== null && r < 0 && <><span className="block rounded-b-md" style={{ height: Math.max((Math.min(-r, negMax) / negMax) * negH, 2), background: color }} /><span className="font-semibold leading-[18px]">−{-r}</span></>}
                </div>
              )}
              <span className={`block capitalize mt-1 ${isLast ? 'font-bold' : ''}`}>{p.label}</span>
            </div>
          )
        })}
      </div>
      {worst > negMax && <p className="text-xs mt-2" style={{ color: 'var(--ink-2)' }}>La barra más baja está recortada; el número es el real.</p>}
    </div>
  )
}

function CardHead({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>{title}</h2>
        <p className="text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>{sub}</p>
      </div>
      {action}
    </div>
  )
}

const LINK = 'inline-flex items-center justify-end min-h-[44px] min-w-[44px] -my-3 text-sm font-semibold hover:opacity-75 transition-opacity'

function Line({ label, note, value, dim }: { label: ReactNode; note?: string; value: string; dim?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-sm min-w-0" style={{ color: 'var(--ink-2)' }}>
        {label}{note && <span className="block text-xs">{note}</span>}{dim && <span className="block text-xs">No cuenta en el fondo</span>}
      </dt>
      <dd className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: dim ? 'var(--ink-2)' : 'var(--ink)' }}>{value}</dd>
    </div>
  )
}

function Chip({ tone, children }: { tone: 'mint' | 'gold' | 'neutral'; children: ReactNode }) {
  const st = {
    mint: { background: 'rgba(31,190,141,0.14)', color: 'var(--mint-ink)' },
    gold: { background: 'rgba(255,194,60,0.15)', color: 'var(--gold-ink)' },
    neutral: { background: 'var(--surface-2)', color: 'var(--ink-2)' },
  }[tone]
  return <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold" style={st}>{children}</span>
}

function EmptyNote({ title, text, href, cta }: { title: string; text: string; href?: string; cta?: string }) {
  return (
    <div className="mt-4">
      <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{title}</p>
      <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--ink-2)' }}>{text}</p>
      {href && (
        <Link href={href} className="inline-flex items-center gap-1.5 mt-3 px-4 min-h-[44px] rounded-xl text-sm font-bold transition-opacity hover:opacity-85"
          style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>
          {cta} <ArrowRight className="w-3.5 h-3.5" aria-hidden />
        </Link>
      )}
    </div>
  )
}

export default function PatrimonioCards({
  ratePoints, currentRate, currentSaved, avg6, avg12, avg12Months = 12,
  totalSavings, savingsCount, emergencyFundItems, avgMonthlyExpense, monthsCovered,
  monthLabel, prevMonthLabel,
  projectedRate, dayOfMonth, isCurrentMonth,
  commitMonths, commitNext, commitRatio,
  cuotasPendingTotal, fixedMonthlyTotal, cardNextTotal, freeMonthLabel,
  netWorth, committedDebtTotal, stockTickers, netWorthHistory, contributedThisMonth = 0,
  highlights, gain, ladder, rentals, shared,
}: Props) {
  const hasRateData = ratePoints.some(p => p.rate !== null) || currentRate !== null
  const hasSavings  = savingsCount > 0

  const coveredLabel = monthsCovered === null ? null
    : monthsCovered >= 6 ? 'Fondo completo'
    : monthsCovered >= 3 ? 'En zona segura'
    : monthsCovered >= 1 ? 'En construcción'
    : 'Recién empieza'
  const coveredPct = monthsCovered !== null ? Math.min(monthsCovered / 6, 1) * 100 : 0

  // Para el mes en curso la cifra principal es la PROYECCIÓN al cierre:
  // al día 5 casi no hay gastos y la tasa cruda (~98%) engaña.
  const displayRate = isCurrentMonth ? (projectedRate ?? null) : currentRate
  const month = monthLabel.toLowerCase()
  const prevMonth = prevMonthLabel.toLowerCase()

  // Deuda comprometida (regla ~35% del ingreso)
  const hasCommit = commitMonths.some(m => m.total > 0)
  const maxCommit = Math.max(...commitMonths.map(m => m.total), 1)

  // F4: patrimonio neto
  const nw = netWorth && netWorth.current.total_clp > 0 ? netWorth : null
  // ago 2026: preferir la curva semanal reconstruida (más rica dentro de la
  // ventana real de datos) — cae a los snapshots mensuales solo si no hubo
  // nada que reconstruir (ej. usuario recién llegado, sin ninguna cuenta/
  // compra con fecha todavía).
  const nwPoints = netWorthHistory.length >= 2
    ? netWorthHistory.map(p => ({ label: fmtDayShort(p.date), full: fmtDayLong(p.date), total: p.total }))
    : nw
      ? nw.snapshots.slice(-13).map(s => ({ label: MONTH_SHORT[s.month - 1], full: `${MONTH_LONG[s.month - 1]} ${s.year}`, total: s.total_clp }))
      : []
  const nwPrev = nw && nw.snapshots.length >= 2 ? nw.snapshots[nw.snapshots.length - 2] : null
  const nwDelta = nw && nwPrev ? nw.current.total_clp - nwPrev.total_clp : null
  const nwDeltaPct = nwDelta !== null && nwPrev && nwPrev.total_clp > 0
    ? Math.round((nwDelta / nwPrev.total_clp) * 1000) / 10
    : null
  const nwBreakdown = nw ? [
    { key: 'stocks_clp' as const,   label: 'Acciones',  value: nw.current.stocks_clp,   color: ASSET_COLORS.stocks_clp, Icon: TrendingUp, href: '/inversiones', ctaLabel: 'Ver acciones', isTransit: false },
    // Ago 2026 (ROADMAP-ahorro-depositos.md, A3/A4): Ahorro y Depósitos
    // fusionaron en una sola vista (?view=ahorro) — cada card apunta a su
    // ancla (#ahorro / #depositos) para no dejar a Cas arriba de todo.
    { key: 'deposits_clp' as const, label: 'Depósitos', value: nw.current.deposits_clp, color: ASSET_COLORS.deposits_clp, Icon: Timer,      href: '/inversiones?view=ahorro#depositos', ctaLabel: 'Ver depósitos', isTransit: false },
    { key: 'savings_clp' as const,  label: 'Ahorro',    value: nw.current.savings_clp,  color: ASSET_COLORS.savings_clp, Icon: Landmark,   href: '/inversiones?view=ahorro#ahorro', ctaLabel: 'Ver ahorro', isTransit: false },
    // Bug detectado de paso: "Dólares" apuntaba a Ahorro en vez de Billetera.
    // isTransit: es plata en tránsito hacia acciones, no rendimiento.
    { key: 'usd_clp' as const,      label: 'Dólares',   value: nw.current.usd_clp ?? 0, color: ASSET_COLORS.usd_clp, Icon: DollarSign, href: '/inversiones?view=billetera', ctaLabel: 'Ver billetera', isTransit: true },
  ].filter(b => b.value > 0) : []
  const nwTotal = nw?.current.total_clp ?? 0
  const sharePct = (v: number) => nwTotal > 0 ? Math.round((v / nwTotal) * 100) : 0

  // sep 2026 (Cas: "quita esos gráficos y pon detalle de los depósitos que
  // existen con información esencial") — el pop-up de cada categoría ya no
  // muestra un mini-gráfico de tendencia; en su lugar, para Depósitos y
  // Ahorro, lista cada cuenta/DAP real (mismos datos que ya arma la card de
  // Fondo de emergencia, filtrados por origen).
  const depositItems = emergencyFundItems.filter(i => i.kind === 'deposit')
  const savingsItems = emergencyFundItems.filter(i => i.kind === 'savings')
  const itemsByKey: Record<string, EmergencyFundItem[] | undefined> = {
    deposits_clp: depositItems,
    savings_clp:  savingsItems,
  }

  // sep 2026 (Cas: "mejoremos la entrega de valor"): "+$1.682.203 vs el mes
  // pasado" solo decía CUÁNTO cambió, no POR QUÉ — y ese número mezcla plata
  // nueva que pusiste (dólares comprados, un DAP nuevo) con rendimiento. En
  // vez de inventar una separación aporte/rendimiento que los datos no
  // permiten (las cuentas de ahorro no tienen libro de movimientos), se
  // muestra qué categorías explican el cambio, que sí es un dato exacto.
  const nwDrivers = nw && nwPrev
    ? (['stocks_clp', 'deposits_clp', 'savings_clp', 'usd_clp'] as const)
        .map(k => ({ key: k, label: { stocks_clp: 'Acciones', deposits_clp: 'Depósitos', savings_clp: 'Ahorro', usd_clp: 'Dólares' }[k], delta: (nw.current[k] ?? 0) - (nwPrev[k] ?? 0) }))
        .filter(d => Math.abs(d.delta) >= 1000)
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 2)
    : []
  // P1: neto real = bruto − deuda ya contraída (cuotas pendientes + tarjeta por facturar)
  const netReal = nw ? nw.current.total_clp - committedDebtTotal : null


  const facts = [
    ...(committedDebtTotal > 0 && netReal !== null ? [{ label: 'Descontando lo que ya debes', value: `${netReal < 0 ? '−' : ''}${formatCLP(Math.abs(netReal))}` }] : []),
    ...(isCurrentMonth && contributedThisMonth > 0 ? [
      { label: 'Aportaste este mes', value: formatCLP(contributedThisMonth) },
      ...(nwDelta !== null ? [{ label: 'Rendimiento y otros', value: `${nwDelta - contributedThisMonth >= 0 ? '+' : '−'}${formatCLP(Math.abs(nwDelta - contributedThisMonth))}` }] : []),
    ] : nwDrivers.map(d => ({ label: d.label, value: `${d.delta >= 0 ? '+' : '−'}${formatCLP(Math.abs(d.delta))}` }))),
  ]
  const milestone = avgMonthlyExpense !== null && monthsCovered !== null && monthsCovered < 6
    ? { months: monthsCovered < 3 ? 3 : 6, missing: (monthsCovered < 3 ? 3 : 6) * avgMonthlyExpense - totalSavings }
    : null

  return (
    <div className="space-y-5">
      {nw && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <NetWorthHero
            total={nw.current.total_clp}
            delta={nwDelta !== null && nwPrev ? { amount: nwDelta, pct: nwDeltaPct, prevMonth: MONTH_LONG[nwPrev.month - 1] } : null}
            points={nwPoints}
            facts={facts}
            detail={
              <PatrimonioDetailSheet
                key="detail"
                history={netWorthHistory}
                snapshots={nw.snapshots}
                current={nw.current}
                committedDebtTotal={committedDebtTotal}
              />
            }
          />

          <section className="card p-5 min-w-0 flex flex-col">
            <h2 className="text-sm font-bold" style={{ fontFamily: 'inherit', color: 'var(--ink)' }}>En qué lo tienes</h2>
            {nwBreakdown.length > 1 && (
              <div className="flex h-3 gap-0.5 rounded-full overflow-hidden mt-4" aria-hidden>
                {nwBreakdown.map(b => <div key={b.key} style={{ width: `${(b.value / nwTotal) * 100}%`, background: b.color }} />)}
              </div>
            )}
            <div className="mt-3 lg:flex-1 lg:flex lg:flex-col lg:justify-around">
              {nwBreakdown.map(({ key, label, value, color, Icon, href, ctaLabel, isTransit }) => {
                const prevValue = nwPrev ? nwPrev[key] : null
                const delta = !isTransit && prevValue !== null ? value - prevValue : null
                const deltaPct = delta !== null && prevValue! > 0 ? Math.round((delta / prevValue!) * 1000) / 10 : null
                return (
                  <CategoryDetailModal
                    key={key}
                    label={label}
                    value={value}
                    share={sharePct(value)}
                    color={color}
                    icon={<Icon className="w-4 h-4" style={{ color: 'var(--primary-text)' }} aria-hidden />}
                    href={href}
                    ctaLabel={ctaLabel}
                    delta={delta}
                    deltaPct={deltaPct}
                    isTransit={isTransit}
                    items={itemsByKey[key]}
                    prevLabel={nwPrev ? MONTH_LONG[nwPrev.month - 1] : null}
                  />
                )
              })}
            </div>
            {!nw.stocksPriced && (
              <div className="mt-3 text-xs" style={{ color: 'var(--ink-2)' }}>
                <span className="inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-full" style={{ background: 'rgba(255,194,60,0.15)', color: 'var(--gold-ink)' }}>
                  <AlertTriangle className="w-3 h-3" aria-hidden /> Acciones no sumadas
                </span>
                <span className="flex items-center gap-x-2 flex-wrap mt-1">
                  Falta su precio de mercado.
                  {stockTickers.length > 0
                    ? <RefreshStocksButton tickers={stockTickers} />
                    : <Link href="/inversiones" className="inline-flex items-center min-h-[44px] font-semibold underline underline-offset-2" style={{ color: 'var(--primary-text)' }}>Abrir Acciones</Link>}
                </span>
              </div>
            )}
          </section>
        </div>
      )}

      {highlights}

      {/* Dos columnas independientes: cada una apila sus tarjetas sin dejar huecos */}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-5 min-w-0">
          <section className="card p-4 lg:p-6">
            <CardHead title="Tasa de ahorro" sub="Parte del ingreso que no gastaste"
              action={<Link href="/ingresos" className={LINK} style={{ color: 'var(--primary-text)' }}>Ver<span className="sr-only"> ingresos</span></Link>} />
            {hasRateData ? (
              <>
                <div className="flex items-baseline gap-2 mt-4">
                  <p className="text-3xl font-extrabold tabular-nums leading-none" style={{ color: displayRate !== null && displayRate < 0 ? 'var(--coral-ink)' : 'var(--ink)' }}>
                    {displayRate !== null ? `${displayRate}%` : '—'}
                  </p>
                  {displayRate !== null && (
                    <span className="text-xs font-semibold inline-flex items-center gap-1" style={{ color: 'var(--ink-2)' }}>
                      {isCurrentMonth ? 'proyectado al cierre' : `en ${month}`}
                      {isCurrentMonth && <InfoTap explanation="Con el mes en curso, estimamos cómo cerraría tu tasa de ahorro si el ritmo de gasto se mantiene igual." />}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-2 leading-relaxed tabular-nums" style={{ color: 'var(--ink-2)' }}>
                  {isCurrentMonth
                    ? displayRate === null
                      ? `Es ${dayOfMonth} de ${month}: con tan pocos días de gastos todavía no hay una proyección confiable.`
                      : `Del sueldo de ${prevMonth}.${avg6 !== null ? ` ${displayRate >= avg6 ? 'Sobre' : 'Bajo'} tu promedio de 6 meses.` : ''}`
                    : currentSaved === null ? `Sin ingreso registrado en ${prevMonth}`
                      : currentSaved >= 0 ? `Guardaste ${formatCLP(currentSaved)} del sueldo de ${prevMonth}`
                      : `Gastaste ${formatCLP(Math.abs(currentSaved))} más que el sueldo de ${prevMonth}`}
                </p>
                <div className="mt-4"><RateBars points={ratePoints} /></div>
                <dl className="flex gap-x-8 mt-4">
                  {[['Promedio 6 meses', avg6], [avg12Months >= 12 ? 'Promedio 12 meses' : `Promedio ${avg12Months} meses`, avg12]].map(([label, v], i) => (
                    <div key={i}>
                      <dt className="text-xs" style={{ color: 'var(--ink-2)' }}>{label}</dt>
                      <dd className="text-base font-bold tabular-nums mt-0.5" style={{ color: typeof v === 'number' && v < 0 ? 'var(--coral-ink)' : 'var(--ink)' }}>{v !== null ? `${v}%` : '—'}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : (
              <EmptyNote title="Registra tus ingresos para ver tu tasa de ahorro" text="Muestra qué parte de lo que ganas te queda cada mes." href="/ingresos" cta="Registrar ingresos" />
            )}
          </section>
          <GainCard gain={gain} />
          <OtherBalancesCard rentals={rentals} shared={shared} />
        </div>

        <div className="space-y-5 min-w-0">
          <section className="card p-4 lg:p-6">
            <CardHead title="Fondo de emergencia" sub="Recomendado: 3 a 6 meses de gasto"
              action={
                <EmergencyFundDetailModal
                  icon={<ShieldCheck className="w-4 h-4" style={{ color: 'var(--primary-text)' }} aria-hidden />}
                  monthsCovered={monthsCovered ?? 0}
                  coveredLabel={coveredLabel}
                  coveredColor="var(--ink)"
                  totalSavings={totalSavings}
                  avgMonthlyExpense={avgMonthlyExpense}
                />
              } />
            {hasSavings && monthsCovered !== null ? (
              <>
                <div className="flex items-center justify-between gap-3 flex-wrap mt-4">
                  <p className="flex items-baseline gap-2" style={{ color: 'var(--ink)' }}>
                    <span className="text-3xl font-extrabold tabular-nums leading-none">{fmtMonths(monthsCovered)}</span>
                    <span className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>{monthsCovered === 1 ? 'mes cubierto' : 'meses cubiertos'}</span>
                  </p>
                  {coveredLabel && <Chip tone={monthsCovered >= 3 ? 'mint' : 'gold'}>{coveredLabel}</Chip>}
                </div>
                <div className="relative h-3 rounded-full overflow-hidden mt-4" style={{ background: 'var(--surface-2)' }} aria-hidden>
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${coveredPct}%`, background: 'var(--primary)' }} />
                  <div className="absolute inset-y-0 w-0.5" style={{ left: '50%', background: 'var(--surface)' }} />
                </div>
                <div className="flex justify-between mt-1.5 text-xs" style={{ color: 'var(--ink-2)' }} aria-hidden><span>0</span><span>3 meses</span><span>6 meses</span></div>
                {milestone && milestone.missing > 0 && (
                  <p className="text-sm font-semibold mt-3 tabular-nums" style={{ color: 'var(--ink)' }}>Te faltan {formatCLP(milestone.missing)} para llegar a {milestone.months} meses</p>
                )}
                <dl className="mt-2">
                  {emergencyFundItems.map((item, i) => <Line key={i} label={item.label} note={item.note} value={formatCLP(item.amount)} dim={!item.liquid} />)}
                  <Line label="Gasto promedio al mes" value={avgMonthlyExpense !== null ? formatCLP(avgMonthlyExpense) : '—'} />
                </dl>
              </>
            ) : hasSavings ? (
              <EmptyNote title="Aún no hay gasto promedio para calcular" text="Cuando tengas meses completos de gastos, verás cuántos meses cubren tus ahorros." />
            ) : (
              <EmptyNote title="Registra tus cuentas de ahorro" text="Sabrás cuántos meses de gasto cubren tus ahorros." href="/inversiones?view=ahorro#ahorro" cta="Agregar cuenta" />
            )}
          </section>
          <LiquidityCard ladder={ladder} />
        </div>
      </div>

      {hasCommit && (
        <section className="card p-4 lg:p-6">
          <CardHead title="Ya comprometido" sub="Cuotas, fijos y compras con tarjeta que ya debes"
            action={<Link href="/recurrentes" className={LINK} style={{ color: 'var(--primary-text)' }}>Ver<span className="sr-only"> recurrentes</span></Link>} />
          <div className="grid gap-6 mt-4 lg:grid-cols-2 lg:gap-10">
            <div>
              <p className="text-3xl font-extrabold tabular-nums leading-none" style={{ color: 'var(--ink)' }}>{formatCLP(commitNext)}</p>
              <p className="text-xs mt-2 mb-3" style={{ color: 'var(--ink-2)' }}>
                se pagan en {commitMonths[0]?.label}{commitRatio === null ? '. Registra tu ingreso para ver qué parte es.' : ''}
              </p>
              {commitRatio !== null && (
                <Chip tone={commitRatio > 35 ? 'gold' : commitRatio >= 20 ? 'neutral' : 'mint'}>
                  {commitRatio}% de tu ingreso{commitRatio > 35 ? ', sobre el 35% recomendado' : ''}
                </Chip>
              )}
              <dl className="mt-3">
                {cardNextTotal > 0 && <Line label="Ya gastado con tarjeta" value={formatCLP(cardNextTotal)} />}
                <Line label="Fijos de cada mes" value={formatCLP(fixedMonthlyTotal)} />
                <Line label="Cuotas pendientes, en total" value={formatCLP(cuotasPendingTotal)} />
              </dl>
            </div>
            <div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs mb-3" style={{ color: 'var(--ink-2)' }}>
                {[['Cuotas y fijos', SPLIT_COLORS.spent], ['Tarjeta', SPLIT_COLORS.invested]].map(([label, color]) => (
                  <span key={label} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} aria-hidden />{label}</span>
                ))}
              </div>
              <ul className="space-y-3">
                {commitMonths.map((m, i) => (
                  <li key={i} className="flex items-center gap-3 text-sm">
                    <span className="w-8 capitalize" style={{ color: 'var(--ink-2)' }}>{m.label}</span>
                    <span className="flex-1 flex h-3 gap-0.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}
                      role="img" aria-label={`${formatCLP(m.fixed)} en cuotas y fijos, ${formatCLP(m.card)} con tarjeta`}>
                      {m.fixed > 0 && <span style={{ width: `${(m.fixed / maxCommit) * 100}%`, background: SPLIT_COLORS.spent }} />}
                      {m.card > 0 && <span style={{ width: `${(m.card / maxCommit) * 100}%`, background: SPLIT_COLORS.invested }} />}
                    </span>
                    <span className="w-24 text-right font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{formatCLP(m.total)}</span>
                  </li>
                ))}
              </ul>
              {freeMonthLabel && (
                <p className="text-xs mt-3 font-semibold" style={{ color: 'var(--mint-ink)' }}>En {freeMonthLabel} se te libera plata: terminan cuotas antes de ese mes.</p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
