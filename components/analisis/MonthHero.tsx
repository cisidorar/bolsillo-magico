'use client'

import { useState } from 'react'
import { formatCLP } from '@/lib/utils'

interface Props {
  monthLabel: string            // "Diciembre"
  prevLabel: string             // "Noviembre"
  isCurrentMonth: boolean
  daysInMonth: number
  spent: number
  /** Acumulado por día del mes; en curso llega hasta hoy. */
  curve: number[]
  /** Acumulado del mes anterior completo (vacío si no hubo gastos). */
  prevCurve: number[]
  budget: number | null
  /** Cierre proyectado; null los primeros días o en un mes cerrado. */
  projection: number | null
  allowancePerDay: number | null
  fixed: number
  variable: number
  dailyAvg: number
  delta: number | null
}

const SOFT = 'rgba(255,255,255,0.5)'

/**
 * Héroe de /analisis: responde "¿cómo voy a cerrar el mes?" con el número y con
 * la curva que lo explica. Eje único en CLP: mes, mes anterior y presupuesto
 * comparten escala. Las líneas van en un SVG estirado (non-scaling-stroke) y
 * los textos en HTML, para que la tipografía no se deforme con el ancho.
 */
export default function MonthHero({
  monthLabel, prevLabel, isCurrentMonth, daysInMonth, spent, curve, prevCurve,
  budget, projection, allowancePerDay, fixed, variable, dailyAvg, delta,
}: Props) {
  const [day, setDay] = useState<number | null>(null)

  const headline = projection ?? spent
  const gap = budget !== null && budget > 0 ? headline - budget : null
  const over = gap !== null && gap > 0
  const hasPrev = prevCurve.length > 0 && prevCurve[prevCurve.length - 1] > 0

  // Un mes anterior de 31 días no debe salirse del eje de uno de 30: sus días
  // sobrantes se suman al último para conservar el total.
  const prev = !hasPrev ? []
    : prevCurve.length > daysInMonth
      ? [...prevCurve.slice(0, daysInMonth - 1), prevCurve[prevCurve.length - 1]]
      : prevCurve

  const max = Math.max(spent, projection ?? 0, budget ?? 0, prev[prev.length - 1] ?? 0, 1) * 1.08
  const x = (d: number) => ((d - 1) / Math.max(daysInMonth - 1, 1)) * 100
  const y = (v: number) => 100 - (v / max) * 100
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(2)} ${y(v).toFixed(2)}`).join(' ')

  const lastDay = curve.length
  const line = path(curve)
  const area = `${line} L${x(lastDay).toFixed(2)} 100 L0 100 Z`

  const active = day ?? null
  const activeSpent = active !== null ? curve[active - 1] : undefined
  const activePrev = active !== null && prev.length > 0 ? prev[Math.min(active, prev.length) - 1] : undefined

  function pick(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const d = Math.round(((e.clientX - r.left) / r.width) * (daysInMonth - 1)) + 1
    setDay(Math.min(Math.max(d, 1), daysInMonth))
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setDay(null); return }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    setDay(d => Math.min(Math.max((d ?? lastDay) + step, 1), daysInMonth))
  }

  const facts: { label: string; value: string }[] = [
    ...(projection !== null ? [{ label: 'Llevas', value: formatCLP(spent) }] : []),
    ...(isCurrentMonth && allowancePerDay !== null
      ? [{ label: 'Puedes gastar por día', value: formatCLP(allowancePerDay) }]
      : [{ label: 'Promedio por día', value: formatCLP(dailyAvg) }]),
    { label: 'Fijo', value: formatCLP(fixed) },
    { label: 'Variable', value: formatCLP(variable) },
  ]

  return (
    <section className="hero-gradient rounded-3xl px-5 py-5 lg:px-7 lg:py-6 text-white min-w-0" aria-label={`Resumen de ${monthLabel}`}>
      <div className="flex items-start justify-between gap-x-6 gap-y-3 flex-wrap">
        <div>
          <h2 className="text-sm font-medium" style={{ fontFamily: 'inherit' }}>
            {projection !== null ? 'Al ritmo actual cerrarás en' : isCurrentMonth ? 'Gastado este mes' : `${monthLabel} cerró en`}
          </h2>
          <p className="text-4xl lg:text-5xl font-extrabold tabular-nums leading-none tracking-tight mt-2">{formatCLP(headline)}</p>
          {budget !== null && budget > 0 && <p className="text-sm mt-2 tabular-nums">de {formatCLP(budget)} presupuestado</p>}
        </div>
        {gap !== null ? (
          <div className="lg:text-right">
            <p className="text-sm font-medium">{over ? 'Sobre tu presupuesto' : 'Bajo tu presupuesto'}</p>
            <p className="text-2xl font-bold tabular-nums leading-none mt-2">{over ? '+' : ''}{formatCLP(Math.abs(gap))}</p>
          </div>
        ) : delta !== null ? (
          <div className="lg:text-right">
            <p className="text-sm font-medium">Vs. {prevLabel}</p>
            <p className="text-2xl font-bold tabular-nums leading-none mt-2">{delta > 0 ? '+' : ''}{delta}%</p>
          </div>
        ) : null}
      </div>

      {/* Lectura del día señalado; sin señalar, la leyenda ocupa el mismo lugar */}
      <div className="mt-5 min-h-[20px] flex items-center gap-x-4 gap-y-1 flex-wrap text-xs tabular-nums" aria-live="polite">
        {active !== null ? (
          <>
            <span className="font-bold">Día {active}</span>
            {activeSpent !== undefined && <span>{monthLabel} {formatCLP(activeSpent)}</span>}
            {activePrev !== undefined && <span>{prevLabel} {formatCLP(activePrev)}</span>}
            {activeSpent === undefined && <span>Aún no llega</span>}
          </>
        ) : (
          <>
            <Key label={monthLabel} />
            {projection !== null && <Key label="Proyección" dash="4 3" />}
            {hasPrev && <Key label={prevLabel} color={SOFT} />}
          </>
        )}
      </div>

      <div
        className="relative mt-5 h-[120px] lg:h-[150px] cursor-crosshair rounded-lg outline-offset-4 focus-visible:outline-white"
        style={{ touchAction: 'pan-y' }}
        tabIndex={0}
        role="img"
        aria-label={`Gasto acumulado de ${monthLabel}: ${formatCLP(spent)} al día ${lastDay}${hasPrev ? `. ${prevLabel} cerró en ${formatCLP(prev[prev.length - 1])}` : ''}${budget ? `. Presupuesto ${formatCLP(budget)}` : ''}. Usa las flechas para recorrer los días.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setDay(null)}
        onBlur={() => setDay(null)}
        onKeyDown={onKey}
      >
        <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d={area} fill="rgba(255,255,255,0.12)" />
          {budget !== null && budget > 0 && (
            <line x1="0" x2="100" y1={y(budget)} y2={y(budget)} stroke="var(--gold-on-brand)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          )}
          {prev.length > 0 && (
            <path d={path(prev)} fill="none" stroke={SOFT} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          )}
          {projection !== null && lastDay < daysInMonth && (
            <line x1={x(lastDay)} y1={y(spent)} x2="100" y2={y(projection)} stroke="#fff" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
          )}
          <path d={line} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1="0" y2="100" stroke="rgba(255,255,255,0.6)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {budget !== null && budget > 0 && (
          <span className="absolute left-0 text-[11px] font-semibold pointer-events-none" style={{ top: `${y(budget)}%`, transform: 'translateY(-125%)', color: 'var(--gold-on-brand)' }}>
            Presupuesto
          </span>
        )}
        <Dot left={x(active !== null && activeSpent !== undefined ? active : lastDay)} top={y(activeSpent ?? spent)} />
      </div>

      <div className="relative h-4 mt-1.5 text-[11px] tabular-nums" aria-hidden>
        {[1, 8, 15, 22, daysInMonth].map(d => (
          <span key={d} className="absolute" style={{ left: `${x(d)}%`, transform: d === 1 ? 'none' : d === daysInMonth ? 'translateX(-100%)' : 'translateX(-50%)' }}>{d}</span>
        ))}
      </div>

      <dl className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-8 gap-y-3 mt-4">
        {facts.map(f => (
          <div key={f.label}>
            <dt className="text-xs font-medium">{f.label}</dt>
            <dd className="text-sm font-bold tabular-nums mt-0.5">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Key({ label, color = '#fff', dash }: { label: string; color?: string; dash?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke={color} strokeWidth="2.5" strokeDasharray={dash} /></svg>
      {label}
    </span>
  )
}

function Dot({ left, top }: { left: number; top: number }) {
  return (
    <span aria-hidden className="absolute w-2.5 h-2.5 rounded-full pointer-events-none"
      style={{ left: `${left}%`, top: `${top}%`, transform: 'translate(-50%,-50%)', background: '#fff', boxShadow: '0 1px 4px rgba(7,18,42,0.35)' }} />
  )
}
