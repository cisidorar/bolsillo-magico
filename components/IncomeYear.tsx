'use client'

import { useState } from 'react'
import { formatCLP } from '@/lib/utils'

// ── Qué pasó con cada sueldo (ene 2027) ─────────────────────────────────────
// Una barra por sueldo: abajo lo que se gastó el mes siguiente (el que ese
// sueldo paga), arriba lo que sobró. Tocar una barra muestra sus cifras; las
// barras no llevan montos porque en un teléfono no caben completos.

export interface SalaryBar {
  key: string
  label: string                 // «dic»
  name: string                  // «diciembre 2026»
  salary: number | null         // null = sin registrar
  spent: number | null          // null = no hay con qué compararlo
  running: boolean              // su mes de gasto todavía va corriendo
}

export default function IncomeYear({ bars }: { bars: SalaryBar[] }) {
  const latest = [...bars].reverse().find(b => b.salary !== null && b.spent !== null)
    ?? [...bars].reverse().find(b => b.salary !== null)
  const [picked, setPicked] = useState<string | null>(null)
  const sel = bars.find(b => b.key === picked) ?? latest
  const max = Math.max(1, ...bars.map(b => Math.max(b.salary ?? 0, b.spent ?? 0)))
  const left = sel && sel.salary !== null && sel.spent !== null ? sel.salary - sel.spent : null

  if (!latest) {
    return <p className="text-sm py-8" style={{ color: 'var(--ink-3)' }}>Registra tu primer sueldo y acá verás cuánto te sobra de cada uno.</p>
  }

  return (
    <div>
      {sel && (
        <div aria-live="polite" className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 min-h-[64px]">
          <div>
            <p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Sueldo de {sel.name}</p>
            <p className="text-2xl font-semibold tabular-nums leading-tight" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>
              {sel.salary === null ? 'Sin registrar' : formatCLP(sel.salary)}
            </p>
          </div>
          {left !== null && sel.salary !== null && sel.spent !== null && (
            <p className="text-xs tabular-nums text-right" style={{ color: 'var(--ink-2)' }}>
              {sel.running ? 'Llevas gastado' : 'Gastaste'} {formatCLP(sel.spent)}
              <span className="block text-sm font-bold" style={{ color: left >= 0 ? 'var(--mint-ink)' : 'var(--ink)' }}>
                {left >= 0 ? (sel.running ? 'Quedan' : 'Sobró') : 'Te pasaste por'} {formatCLP(Math.abs(left))}
              </span>
            </p>
          )}
        </div>
      )}

      <div className="flex items-end gap-1 lg:gap-2 mt-4" role="group" aria-label="Tus sueldos de los últimos 12 meses">
        {bars.map((b, i) => {
          const on = b.key === sel?.key
          const top = Math.max(b.salary ?? 0, b.spent ?? 0)
          const known = b.salary !== null && b.spent !== null
          const within = known ? Math.min(b.salary!, b.spent!) : 0
          const saved = known ? Math.max(0, b.salary! - b.spent!) : 0
          const over = known ? Math.max(0, b.spent! - b.salary!) : 0
          return (
            <button key={b.key} type="button" onClick={() => setPicked(b.key)} aria-pressed={on}
              aria-label={`${b.name}: ${b.salary === null ? 'sin registrar' : formatCLP(b.salary)}`}
              className="flex-1 min-w-0 flex flex-col items-center gap-1.5 group">
              <span className="w-full h-40 lg:h-56 flex items-end">
                {b.salary === null
                  ? <span className="w-full h-2 rounded-full" style={{ background: 'var(--surface-2)' }} />
                  : (
                    <span className={`grow-bar w-full flex flex-col rounded-lg overflow-hidden transition-opacity ${on ? '' : 'opacity-55 group-hover:opacity-85'}`}
                      style={{ height: `${(top / max) * 100}%`, animationDelay: `${i * 35}ms` }}>
                      {over > 0 && <span style={{ flexGrow: over, background: 'var(--ink-2)' }} />}
                      {saved > 0 && <span style={{ flexGrow: saved, background: b.running ? 'color-mix(in srgb, var(--mint) 40%, var(--surface))' : 'var(--mint)' }} />}
                      {within > 0 && <span style={{ flexGrow: within, background: 'var(--primary)' }} />}
                      {!known && <span className="flex-1" style={{ background: 'color-mix(in srgb, var(--primary) 30%, var(--surface))' }} />}
                    </span>
                  )}
              </span>
              <span className={`text-[11px] capitalize ${on ? 'font-bold' : ''}`} style={{ color: on ? 'var(--ink)' : 'var(--ink-3)' }}>{b.label}</span>
            </button>
          )
        })}
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[11px]" style={{ color: 'var(--ink-2)' }}>
        {[['var(--primary)', 'Gastado'], ['var(--mint)', 'Sobró'], ['var(--ink-2)', 'Te pasaste']].map(([c, t]) => (
          <li key={t} className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} aria-hidden="true" />{t}</li>
        ))}
      </ul>
    </div>
  )
}
