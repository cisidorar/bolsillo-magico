'use client'

import { useState } from 'react'
import { formatCLP } from '@/lib/utils'
import { KIND_LABEL } from '@/lib/property-charges'
import { monthName, type TrendPoint } from '@/lib/property-estado'
import { KIND_STYLE } from './kind-style'

/** Un servicio mes a mes: la cifra del mes elegido arriba y una barra por mes, cada uno con su escala. */
export default function Consumption({ kind, points }: { kind: string; points: TrendPoint[] }) {
  const { color, icon: Icon } = KIND_STYLE[kind]
  const title = KIND_LABEL[kind] ?? kind
  const lastReal = points.reduce((last, p, i) => (p.amount !== null && !p.estimate ? i : last), -1)
  const [picked, setPicked] = useState<number | null>(null)
  const current = points[picked ?? (lastReal >= 0 ? lastReal : points.length - 1)]
  const max = Math.max(1, ...points.map(p => p.amount ?? 0))
  const label = (p: TrendPoint) => `${monthName(p.monthKey)}: ${p.amount === null ? 'sin boleta' : `${p.estimate ? 'estimado ' : ''}${formatCLP(p.amount)}`}`

  return (
    <div className="card p-4">
      <p className="flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--ink)' }}>
        <Icon className="w-4 h-4" style={{ color }} aria-hidden /> {title}
      </p>
      <p className="mt-2 font-display text-2xl font-extrabold leading-none tabular-nums" style={{ color: 'var(--ink)' }}>
        {current.amount === null ? 'Sin boleta' : `${current.estimate ? '≈ ' : ''}${formatCLP(current.amount)}`}
      </p>
      <p className="text-xs mt-1 capitalize" style={{ color: 'var(--ink-2)' }}>
        {monthName(current.monthKey)}{current.estimate ? ' · estimado' : ''}
      </p>
      <div className="flex gap-1 mt-3" role="group" aria-label={`${title} por mes`}>
        {points.map((p, i) => (
          <button key={p.monthKey} onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)}
            aria-label={label(p)} aria-pressed={p === current} className="flex-1 flex flex-col items-center gap-1 rounded-lg">
            <span className="w-full h-12 lg:h-16 flex items-end justify-center">
              {p.amount === null
                ? <span className="w-full max-w-[28px] h-0.5 rounded-full" style={{ background: 'var(--border)' }} />
                : <span className="w-full max-w-[28px] rounded-t-[4px]"
                    style={{
                      height: `${Math.max(6, (p.amount / max) * 100)}%`,
                      background: p.estimate ? 'transparent' : color,
                      border: p.estimate ? `2px dashed ${color}` : undefined,
                      opacity: p === current ? 1 : 0.55,
                    }} />}
            </span>
            <span className="text-[11px] capitalize" style={{ color: p === current ? 'var(--ink)' : 'var(--ink-2)', fontWeight: p === current ? 700 : 400 }}>
              {monthName(p.monthKey).slice(0, 3)}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
