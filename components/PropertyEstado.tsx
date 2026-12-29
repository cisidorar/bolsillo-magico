'use client'

import { useMemo, type ReactNode } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Paperclip, Upload, Info, AlertTriangle, ReceiptText } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { chargeTotal, chargeOutstanding, KIND_LABEL, type UtilityKind } from '@/lib/property-charges'
import {
  estadoModel, cuotasOfYear, cellTone, monthName, MONTH_NAMES, usualRise, billTrend, joinEs, type TrendPoint,
} from '@/lib/property-estado'
import type { Charge } from './PropertyManager'
import { KIND_STYLE } from './property/kind-style'
import type { ReceiptSummary } from '@/lib/receipts'

const tint = (c: string, pct = 14) => `color-mix(in srgb, ${c} ${pct}%, var(--surface))`

const TREND_KINDS = ['electricity', 'water', 'gastos_comunes'] as const

function shortDay(d: string): string {
  return `${Number(d.slice(8, 10))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1].slice(0, 3)}`
}
const capital = (t: string) => t[0].toUpperCase() + t.slice(1)

type Note = { text: string; color: string }
const INK = 'var(--ink-2)', OK = 'var(--mint-ink)', WAIT = 'var(--gold-ink)', LATE = 'var(--coral-ink)'

/** La línea de estado de un cobro del arrendatario. Sin alarmas por atraso: no se hace ese seguimiento. */
function tenantNote(c: Charge, receipt: ReceiptSummary | undefined, today: string): Note {
  const rent = c.kind === 'rent'
  const paidOn = c.paid_date ?? receipt?.active.at(-1)?.paid_on
  if (receipt?.state === 'incompleto') return { text: `Faltan ${formatCLP(receipt.missing)} para completar`, color: WAIT }
  if (cellTone(c, today) === 'paid') {
    return { text: `${rent ? 'Pagado' : 'Pagada'} el ${shortDay(paidOn ?? c.due_date)}${receipt?.active.length ? ' · ver comprobante' : ''}`, color: OK }
  }
  if (receipt?.state === 'por_confirmar') {
    return rent
      ? { text: `Pagado el ${shortDay(paidOn!)} · por confirmar`, color: WAIT }
      : { text: 'No se pudo leer el comprobante · revísalo', color: WAIT }
  }
  if (receipt?.state === 'pedir_nuevo') return { text: 'Pedido de nuevo', color: WAIT }
  if (receipt?.state === 'no_emitida') return { text: 'Cuenta no emitida todavía', color: INK }
  return { text: `Sin comprobante · ${c.due_date < today ? 'venció' : 'vence'} el ${shortDay(c.due_date)}`, color: INK }
}

export default function PropertyEstado({
  charges, today, monthKeys, selectedMonth, onSelectMonth, busy, unconfirmed,
  onOpen, onPay, onUploadBill, onRegister, onBulkPay, onConfirm, onConfirmReceipts, cobrosHref, notice, side, receipts = {},
}: {
  charges: Charge[]
  today: string
  monthKeys: string[]
  selectedMonth: string
  onSelectMonth: (key: string) => void
  busy: boolean
  unconfirmed: Charge[]
  onOpen: (c: Charge) => void
  onPay: (c: Charge) => void
  /** null = abrir el uploader sin servicio preseleccionado */
  onUploadBill: (kind: UtilityKind | null) => void
  /** Registrar comprobantes que llegaron por fuera; null = sin cuenta preseleccionada. */
  onRegister: (c: Charge | null) => void
  onBulkPay: (cs: Charge[]) => void
  onConfirm: (id: string) => void
  /** "Sí, llegó": da por bueno el arriendo según sus comprobantes. */
  onConfirmReceipts: (chargeId: string) => void
  cobrosHref: string
  /** Un reajuste que aún no se aplica; los ya aplicados viven en Información. */
  notice?: ReactNode
  /** Tarjeta al lado del resumen: los avisos al arrendatario. */
  side?: ReactNode
  /** Estado de los comprobantes por cobro. */
  receipts?: Record<string, ReceiptSummary>
}) {
  const model = useMemo(
    () => estadoModel(charges, today, selectedMonth, formatCLP),
    [charges, today, selectedMonth],
  )
  const year = Number(selectedMonth.slice(0, 4))
  const aseoCuotas = useMemo(() => cuotasOfYear(charges, 'aseo', year, today), [charges, year, today])

  const idx = monthKeys.indexOf(selectedMonth)
  const mName = monthName(selectedMonth)

  const present = model.tenantCards.filter(t => t.charge)
  const hasProof = (c: Charge) => cellTone(c, today) === 'paid' || (receipts[c.id]?.active.length ?? 0) > 0
  const ready = present.filter(t => hasProof(t.charge!))
  const lacking = present.filter(t => !hasProof(t.charge!)).map(t => (KIND_LABEL[t.kind] ?? t.kind).toLowerCase())
  const rentCharge = present.find(t => t.kind === 'rent')?.charge ?? null
  const rentReceipt = rentCharge ? receipts[rentCharge.id] : undefined
  const rentState = !rentCharge ? ''
    : rentReceipt?.state === 'incompleto' ? `Faltan ${formatCLP(rentReceipt.missing)}`
    : cellTone(rentCharge, today) === 'paid' ? 'Confirmado'
    : rentReceipt?.state === 'por_confirmar' ? 'Por confirmar'
    : 'Sin comprobante'

  const aseoOverdue = model.ownerOverdue.filter(c => c.kind === 'aseo')
  const aseoMonth = model.ownerMonthTodo.filter(c => c.kind === 'aseo')
  // La próxima puede caer el año siguiente, fuera de las cuotas del año que se mira.
  const aseoNext = charges
    .filter(c => c.kind === 'aseo' && c.due_date > today && cellTone(c, today) !== 'paid')
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0]
  const otherOwner = [
    ...model.ownerOverdue.filter(c => c.kind !== 'aseo'),
    ...model.ownerMonthTodo.filter(c => c.kind !== 'aseo'),
  ]

  const trends = TREND_KINDS
    .map(kind => ({ kind, points: billTrend(charges, kind, monthKeys.filter(m => m <= today.slice(0, 7))) }))
    .filter(t => t.points.filter(p => p.amount !== null).length >= 2)

  return (
    <div className="space-y-5">
      {/* Lo único urgente: algo tuyo vencido (UX5). */}
      {model.ownerTone === 'overdue' && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-2xl"
          style={{ background: tint('var(--coral)', 10), border: `1.5px solid ${tint('var(--coral)', 25)}` }}>
          <AlertTriangle className="w-5 h-5 mt-0.5 flex-shrink-0" style={{ color: LATE }} />
          <p className="text-sm font-bold" style={{ color: LATE }}>{model.ownerText}</p>
        </div>
      )}

      {(present.length > 0 || side) && (
        <div className={side && present.length > 0 ? 'space-y-5 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6' : ''}>
          {present.length > 0 && (
            <section className="hero-gradient rounded-3xl text-white px-5 py-5 lg:px-8 lg:py-7" aria-label={`Resumen de ${mName}`}>
              <p className="text-sm font-medium">Arriendo de {mName}</p>
              <p className="font-display text-[2.75rem] lg:text-6xl font-extrabold leading-tight tabular-nums whitespace-nowrap">
                {rentCharge ? formatCLP(chargeTotal(rentCharge)) : 'Sin cobro'}
              </p>
              <p className="text-base">{rentState}</p>
              <div className="flex gap-1.5 mt-5" aria-hidden>
                {present.map((t, i) => (
                  <span key={t.kind} className="h-2 flex-1 rounded-full" style={{ background: i < ready.length ? 'var(--gold-on-brand)' : 'rgba(255,255,255,0.24)' }} />
                ))}
              </div>
              <p className="text-sm mt-2">
                {ready.length} de {present.length} comprobantes{lacking.length > 0 ? `. Falta ${joinEs(lacking)}` : ''}
              </p>
            </section>
          )}
          {side}
        </div>
      )}

      {notice}

      <section aria-label={`Cuentas de ${mName}`}>
        <div className="flex items-center justify-between gap-x-3 flex-wrap mb-2">
          <div className="flex items-center gap-1 -ml-3">
            <button onClick={() => onSelectMonth(monthKeys[idx - 1])} disabled={idx <= 0} aria-label="Mes anterior"
              className="w-11 h-11 rounded-xl flex items-center justify-center disabled:opacity-30" style={{ color: INK }}>
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-bold min-w-[7.5rem] text-center" style={{ color: 'var(--ink)' }}>{capital(mName)} {year}</h2>
            <button onClick={() => onSelectMonth(monthKeys[idx + 1])} disabled={idx < 0 || idx >= monthKeys.length - 1} aria-label="Mes siguiente"
              className="w-11 h-11 rounded-xl flex items-center justify-center disabled:opacity-30" style={{ color: INK }}>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={() => onUploadBill(null)} className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-bold whitespace-nowrap"
              style={{ color: 'var(--ink-2)' }}>
              <Upload className="w-4 h-4" strokeWidth={2.5} /> Subir boleta
            </button>
            {lacking.length > 0 && (
              <button onClick={() => onRegister(null)} className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-bold whitespace-nowrap"
                style={{ color: 'var(--primary-text)' }}>
                <Paperclip className="w-4 h-4" strokeWidth={2.5} /> Registrar comprobantes
              </button>
            )}
          </div>
        </div>

        <div key={selectedMonth} className="card px-4 lg:px-5 py-2 pr-fade">
          {model.tenantCards.map(({ kind, charge }) => {
            const title = KIND_LABEL[kind] ?? kind
            if (!charge) return <Row key={kind} kind={kind} title={title} notes={[{ text: 'Sin cobro este mes', color: INK }]} />
            const receipt = receipts[charge.id]
            const open = cellTone(charge, today) !== 'paid'
            const unreadTotal = open && charge.is_estimate && receipt?.active.length ? receipt.total : null
            const rise = kind === 'rent' ? null : usualRise(charges, charge)
            const notes = [tenantNote(charge, receipt, today)]
            if (rise) notes.push({ text: `+${rise.pct}% · ${formatCLP(rise.diff)} más que lo habitual`, color: WAIT })
            const approx = !!charge.is_estimate && open && unreadTotal === null
            return (
              <Row key={kind} kind={kind} title={title} notes={notes}
                amount={`${approx ? '≈ ' : ''}${formatCLP(unreadTotal ?? chargeTotal(charge))}`}
                onOpen={() => onOpen(charge)}
                action={kind === 'rent' && open && receipt?.state === 'por_confirmar'
                  ? { label: 'Sí, llegó', run: () => onConfirmReceipts(charge.id), busy }
                  : open && !receipt?.active.length
                    ? { label: 'Registrar', run: () => onRegister(charge), busy, quiet: true } : undefined} />
            )
          })}

          {aseoCuotas.length > 0 && (
            <Row kind="aseo" title={KIND_LABEL.aseo}
              notes={[aseoOverdue.length > 0
                ? { text: aseoOverdue.length === 1 ? 'Debes una cuota' : `Debes ${aseoOverdue.length} cuotas`, color: LATE }
                : aseoMonth.length > 0
                  ? { text: `Lo pagas tú · vence el ${shortDay(aseoMonth[0].due_date)}`, color: WAIT }
                  : { text: `Lo pagas tú · ${aseoNext ? `próxima cuota ${shortDay(aseoNext.due_date)}${aseoNext.due_date.startsWith(today.slice(0, 4)) ? '' : ` ${aseoNext.due_date.slice(0, 4)}`}` : 'sin cuotas pendientes'}`, color: OK }]}
              amount={aseoOverdue.length > 0 ? formatCLP(aseoOverdue.reduce((s, c) => s + chargeOutstanding(c), 0))
                : aseoMonth.length > 0 ? formatCLP(chargeOutstanding(aseoMonth[0])) : 'Al día'}
              onOpen={() => onOpen(aseoOverdue[0] ?? aseoMonth[0] ?? aseoNext ?? aseoCuotas[aseoCuotas.length - 1].charge)}
              action={aseoOverdue.length > 1 ? { label: 'Pagar todas', run: () => onBulkPay(aseoOverdue), busy }
                : aseoOverdue.length + aseoMonth.length > 0 ? { label: 'Pagué', run: () => onPay(aseoOverdue[0] ?? aseoMonth[0]), busy } : undefined} />
          )}

          {otherOwner.map(c => (
            <Row key={c.id} kind={c.kind} title={KIND_LABEL[c.kind] ?? c.kind}
              notes={[{ text: `Lo pagas tú · ${c.due_date < today ? 'venció' : 'vence'} el ${shortDay(c.due_date)}`, color: c.due_date < today ? LATE : WAIT }]}
              amount={formatCLP(chargeOutstanding(c))} onOpen={() => onOpen(c)}
              action={{ label: 'Pagué', run: () => onPay(c), busy }} />
          ))}
        </div>
      </section>

      {trends.length > 0 && (
        <section aria-labelledby="sec-consumos">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 id="sec-consumos" className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Consumos</h2>
            <Link href={cobrosHref} className="min-h-[44px] inline-flex items-center text-sm font-bold" style={{ color: 'var(--primary-text)' }}>
              Ver cobros
            </Link>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {trends.map(t => <Trend key={t.kind} kind={t.kind} points={t.points} />)}
          </div>
        </section>
      )}

      {/* Cargos automáticos que nadie revisó en la cartola */}
      {unconfirmed.length > 0 && (
        <div className="card p-4">
          <div className="flex items-center gap-2 mb-3">
            <Info className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--ink-3)' }} />
            <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Sin confirmar en la cartola</p>
          </div>
          <div className="space-y-1">
            {unconfirmed.map(c => (
              <div key={c.id} className="flex items-center justify-between gap-3">
                <span className="text-sm" style={{ color: 'var(--ink-2)' }}>
                  {KIND_LABEL[c.kind] ?? c.kind} · {shortDay(c.due_date)} · {formatCLP(chargeTotal(c))}
                </span>
                <button onClick={() => onConfirm(c.id)} disabled={busy}
                  className="text-xs font-bold px-3 min-h-[44px] rounded-lg flex-shrink-0 disabled:opacity-50"
                  style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
                  Confirmar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Piezas ──────────────────────────────────────────────────────────────────

function Row({ kind, title, notes, amount, onOpen, action }: {
  kind: string; title: string; notes: Note[]; amount?: string; onOpen?: () => void
  /** quiet = se ofrece en varias filas a la vez, así que no compite con lo urgente. */
  action?: { label: string; run: () => void; busy: boolean; quiet?: boolean }
}) {
  const { icon: Icon, color } = KIND_STYLE[kind] ?? { icon: ReceiptText, color: '#4D93FF' }
  const body = (
    <>
      <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: tint(color, 18), color }}>
        <Icon className="w-[18px] h-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{title}</span>
        {/* En celular el monto va aquí: a la derecha queda solo el botón. */}
        {amount && action && <span className="lg:hidden block text-sm font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>{amount}</span>}
        {notes.map(n => <span key={n.text} className="block text-xs" style={{ color: n.color }}>{n.text}</span>)}
      </span>
    </>
  )
  const box = 'flex-1 min-w-0 flex items-center gap-3 text-left min-h-[64px] py-2'
  return (
    <div className="flex items-center gap-3">
      {onOpen ? <button onClick={onOpen} className={box} aria-label={`Ver detalle de ${title}`}>{body}</button> : <div className={box}>{body}</div>}
      {amount && <span className={`${action ? 'hidden lg:inline' : ''} text-sm font-bold tabular-nums whitespace-nowrap`} style={{ color: 'var(--ink)' }}>{amount}</span>}
      {action && (
        <button onClick={action.run} disabled={action.busy}
          className={`${action.quiet ? '' : 'cta-primary'} px-3 min-h-[44px] rounded-xl text-sm font-bold flex-shrink-0 disabled:opacity-50 transition-transform active:scale-[.97]`}
          style={action.quiet ? { background: 'var(--primary-soft)', color: 'var(--primary-text)' } : undefined}
          aria-label={`${action.label}: ${title}`}>
          {action.label}
        </button>
      )}
    </div>
  )
}

/** Línea de un servicio. Cada uno con su escala; los meses sin boleta no se unen. */
function Trend({ kind, points }: { kind: string; points: TrendPoint[] }) {
  const { color } = KIND_STYLE[kind]
  const title = KIND_LABEL[kind] ?? kind
  const max = Math.max(1, ...points.map(p => p.amount ?? 0))
  const X = (i: number) => 30 + i * (280 / Math.max(1, points.length - 1))
  const Y = (n: number) => 104 - (n / max) * 76
  const line = (from: number, to: number) => `M${X(from)} ${Y(points[from].amount!)}L${X(to)} ${Y(points[to].amount!)}`
  return (
    <div className="card p-4">
      <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{title}</p>
      <svg className="block w-full h-auto" viewBox="0 0 340 132" role="img"
        aria-label={`${title}: ${points.filter(p => p.amount !== null).map(p => `${monthName(p.monthKey)} ${p.estimate ? 'estimado ' : ''}${formatCLP(p.amount!)}`).join(', ')}`}>
        {points.map((p, i) => i > 0 && p.amount !== null && points[i - 1].amount !== null && (
          <path key={p.monthKey} d={line(i - 1, i)} stroke={color} strokeWidth="2" strokeLinecap="round"
            strokeDasharray={p.estimate ? '3 4' : undefined} />
        ))}
        {points.map((p, i) => (
          <g key={p.monthKey}>
            {p.amount !== null && (
              <>
                <circle cx={X(i)} cy={Y(p.amount)} r="4" stroke={color} strokeWidth="2" style={{ fill: p.estimate ? 'var(--surface)' : color }} />
                <text x={X(i)} y={Y(p.amount) - 10} textAnchor="middle" fontSize="9.5" fontWeight="700" style={{ fill: 'var(--ink)' }}>
                  {p.estimate ? '≈ ' : ''}{formatCLP(p.amount)}
                </text>
              </>
            )}
            <text x={X(i)} y="126" textAnchor="middle" fontSize="10" style={{ fill: 'var(--ink-2)' }}>{capital(monthName(p.monthKey).slice(0, 3))}</text>
          </g>
        ))}
      </svg>
    </div>
  )
}
