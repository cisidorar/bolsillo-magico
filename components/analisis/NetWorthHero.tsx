'use client'

import { useState, type ReactNode } from 'react'
import { formatCLP } from '@/lib/utils'
import { xLabelIndices } from '@/lib/chart-axis'

export interface NetWorthPoint { label: string; full: string; total: number }

interface Props {
  total: number
  /** Cambio contra el cierre del mes anterior; null en el primer registro. */
  delta: { amount: number; pct: number | null; prevMonth: string } | null
  points: NetWorthPoint[]
  facts: { label: string; value: string }[]
  /** Botón que abre el detalle con el historial completo. */
  detail: ReactNode
}

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${formatCLP(Math.abs(v))}`

/** Héroe de Patrimonio: cuánto tienes y cómo llegaste ahí. El eje parte en cero. */
export default function NetWorthHero({ total, delta, points, facts, detail }: Props) {
  const [idx, setIdx] = useState<number | null>(null)
  const n = points.length
  const hasCurve = n >= 2
  const max = Math.max(...points.map(p => p.total), 1) * 1.08
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 0)
  const y = (v: number) => 100 - (Math.max(v, 0) / max) * 100
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${y(p.total).toFixed(2)}`).join(' ')
  const shown = idx !== null ? points[idx] : null

  function pick(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    setIdx(Math.min(Math.max(Math.round(((e.clientX - r.left) / r.width) * (n - 1)), 0), n - 1))
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setIdx(null); return }
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    setIdx(i => Math.min(Math.max((i ?? n - 1) + step, 0), n - 1))
  }

  return (
    <section className="hero-gradient rounded-3xl px-5 py-5 lg:px-7 lg:py-6 text-white min-w-0" aria-label="Tu patrimonio">
      <div className="flex items-start justify-between gap-x-6 gap-y-3 flex-wrap">
        <div>
          <h2 className="text-sm font-medium" style={{ fontFamily: 'inherit' }}>Tienes hoy</h2>
          <p className="text-4xl lg:text-5xl font-extrabold tabular-nums leading-none tracking-tight mt-2">{formatCLP(total)}</p>
          <p className="text-sm mt-2">Todo lo invertido y ahorrado, sumado</p>
        </div>
        {delta && (
          <div className="lg:text-right">
            <p className="text-sm font-medium">Desde el cierre de {delta.prevMonth}</p>
            <p className="text-2xl font-bold tabular-nums leading-none mt-2">{signed(delta.amount)}</p>
            {delta.pct !== null && <p className="text-sm tabular-nums mt-1.5">{delta.pct > 0 ? '+' : ''}{delta.pct.toLocaleString('es-CL')}%</p>}
          </div>
        )}
      </div>

      {hasCurve ? (
        <>
          <div className="mt-5 min-h-[20px] flex items-center gap-x-4 gap-y-1 flex-wrap text-xs tabular-nums" aria-live="polite">
            {shown ? (
              <>
                <span className="font-bold">{shown.full}</span>
                <span>{formatCLP(shown.total)}</span>
                {idx! > 0 && <span>{signed(shown.total - points[0].total)} desde {points[0].label}</span>}
              </>
            ) : <span>Evolución desde {points[0].full}</span>}
          </div>
          <div
            className="relative mt-4 h-[130px] lg:h-[170px] cursor-crosshair rounded-lg outline-offset-4 focus-visible:outline-white"
            style={{ touchAction: 'pan-y' }}
            tabIndex={0} role="img"
            aria-label={`Evolución del patrimonio: de ${formatCLP(points[0].total)} (${points[0].full}) a ${formatCLP(points[n - 1].total)}. Usa las flechas para recorrerla.`}
            onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setIdx(null)} onBlur={() => setIdx(null)} onKeyDown={onKey}
          >
            <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path d={`${line} L100 100 L0 100 Z`} fill="rgba(255,255,255,0.12)" />
              <path d={line} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              {idx !== null && <line x1={x(idx)} x2={x(idx)} y1="0" y2="100" stroke="rgba(255,255,255,0.6)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
            </svg>
            <span aria-hidden className="absolute w-2.5 h-2.5 rounded-full pointer-events-none bg-[#fff]"
              style={{ left: `${x(idx ?? n - 1)}%`, top: `${y((shown ?? points[n - 1]).total)}%`, transform: 'translate(-50%,-50%)' }} />
          </div>
          <div className="relative h-4 mt-1.5 text-[11px]" aria-hidden>
            {xLabelIndices(n, 4).map(i => (
              <span key={i} className="absolute whitespace-nowrap" style={{ left: `${x(i)}%`, transform: i === 0 ? 'none' : i === n - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{points[i].label}</span>
            ))}
          </div>
        </>
      ) : (
        <p className="text-sm mt-6 max-w-[52ch]">Primer registro. Cada mes guardamos una foto de tu patrimonio y desde el próximo verás aquí la curva.</p>
      )}

      <div className="flex items-end justify-between gap-x-6 gap-y-2 flex-wrap mt-4">
        <dl className="grid grid-cols-2 sm:flex sm:flex-wrap gap-x-8 gap-y-3">
          {facts.map(f => (
            <div key={f.label}>
              <dt className="text-xs font-medium">{f.label}</dt>
              <dd className="text-sm font-bold tabular-nums mt-0.5">{f.value}</dd>
            </div>
          ))}
        </dl>
        {detail}
      </div>
    </section>
  )
}
