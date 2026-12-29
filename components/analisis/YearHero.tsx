'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import RealPesosToggle from '@/components/RealPesosToggle'

export interface YearMonth { month: number; name: string; short: string; total: number }

interface Props {
  year: number
  /** Mes en curso (1–12); null si el año ya cerró. */
  currentMonth: number | null
  months: YearMonth[]
  total: number
  totalReal: number | null
  /** Promedio de los meses completos. */
  average: number | null
  projection: number | null
  yearDelta: number | null
}

/**
 * Héroe de la vista anual: cuánto llevas gastado en el año y qué meses lo
 * explican. Cada barra es un botón: señala el mes y ofrece abrirlo.
 */
export default function YearHero({ year, currentMonth, months, total, totalReal, average, projection, yearDelta }: Props) {
  const [picked, setPicked] = useState<number | null>(null)

  const withData = months.filter(m => m.total > 0)
  const closed = withData.filter(m => m.month !== currentMonth)
  const peak = withData.length > 1 ? withData.reduce((a, b) => (b.total > a.total ? b : a)) : null
  // El mes en curso va a medias: no puede ser "el más bajo"
  const low = closed.length > 1 ? closed.reduce((a, b) => (b.total < a.total ? b : a)) : null
  const max = Math.max(...months.map(m => m.total), average ?? 0, 1) * 1.05
  const active = picked !== null ? months[picked - 1] : null

  const facts = [
    average !== null ? { label: 'Promedio mensual', value: formatCLP(average) } : null,
    peak ? { label: `Más alto, ${peak.name.toLowerCase()}`, value: formatCLP(peak.total) } : null,
    low ? { label: `Más bajo, ${low.name.toLowerCase()}`, value: formatCLP(low.total) } : null,
    projection !== null && yearDelta !== null
      ? { label: `Vs. ${year - 1}`, value: `${yearDelta > 0 ? '+' : ''}${yearDelta}%` } : null,
  ].filter(f => f !== null)

  return (
    <section className="hero-gradient rounded-3xl px-5 py-5 lg:px-7 lg:py-6 text-white min-w-0" aria-label={`Resumen de ${year}`}>
      <div className="flex items-start justify-between gap-x-6 gap-y-4 flex-wrap">
        <div>
          <h2 className="text-sm font-medium mb-2" style={{ fontFamily: 'inherit' }}>
            {currentMonth !== null ? `Llevas gastado en ${year}` : `Gastaste en ${year}`}
          </h2>
          {totalReal !== null ? (
            <RealPesosToggle
              nominalFormatted={formatCLP(total)}
              realFormatted={formatCLP(totalReal)}
              source="IPC Chile"
              textClassName="text-4xl lg:text-5xl font-extrabold tabular-nums leading-none tracking-tight"
            />
          ) : (
            <p className="text-4xl lg:text-5xl font-extrabold tabular-nums leading-none tracking-tight">{formatCLP(total)}</p>
          )}
        </div>
        {projection !== null ? (
          <div className="lg:text-right">
            <p className="text-sm font-medium">El año cerraría en</p>
            <p className="text-2xl font-bold tabular-nums leading-none mt-2">{formatCLP(projection)}</p>
          </div>
        ) : yearDelta !== null ? (
          <div className="lg:text-right">
            <p className="text-sm font-medium">Vs. {year - 1}</p>
            <p className="text-2xl font-bold tabular-nums leading-none mt-2">{yearDelta > 0 ? '+' : ''}{yearDelta}%</p>
          </div>
        ) : null}
      </div>

      <div className="mt-4 min-h-[44px] flex items-center gap-x-4 gap-y-1 flex-wrap text-xs tabular-nums" aria-live="polite">
        {active ? (
          <>
            <span className="font-bold">{active.name}{active.month === currentMonth ? ', en curso' : ''}</span>
            <span>{active.total > 0 ? formatCLP(active.total) : 'Sin gastos'}</span>
            {average !== null && active.total > 0 && active.month !== currentMonth && (
              <span>{formatCLP(Math.abs(active.total - average))} {active.total >= average ? 'sobre' : 'bajo'} el promedio</span>
            )}
            {active.total > 0 && (
              <Link href={`/analisis?month=${active.month}&year=${year}`} className="inline-flex items-center gap-1 min-h-[44px] font-bold underline underline-offset-4">
                Ver {active.name.toLowerCase()} <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </Link>
            )}
          </>
        ) : (
          <>
            <span>Gasto por mes</span>
            {average !== null && (
              <span className="inline-flex items-center gap-1.5">
                <svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke="var(--gold-on-brand)" strokeWidth="2" /></svg>
                Promedio
              </span>
            )}
          </>
        )}
      </div>

      <div className="relative h-[120px] lg:h-[150px]" role="group" aria-label={`Gasto por mes de ${year}`}>
        <div className="absolute inset-0 flex gap-1 sm:gap-2">
          {months.map(m => {
            const future = currentMonth !== null && m.month > currentMonth
            const dim = picked !== null ? picked !== m.month : m.month === currentMonth
            return (
              <button
                key={m.month}
                type="button"
                disabled={future}
                aria-pressed={picked === m.month}
                aria-label={`${m.name}: ${m.total > 0 ? formatCLP(m.total) : 'sin gastos'}`}
                onClick={() => setPicked(p => (p === m.month ? null : m.month))}
                className="flex-1 min-w-0 h-full flex items-end rounded-md enabled:hover:bg-white/10 focus-visible:outline-white transition-colors"
              >
                <span className="block w-full max-w-[44px] mx-auto rounded-t-md transition-colors"
                  style={{ height: m.total > 0 ? `${Math.max((m.total / max) * 100, 2)}%` : 2, background: m.total > 0 && !dim ? '#fff' : 'rgba(255,255,255,0.45)' }} />
              </button>
            )
          })}
        </div>
        {average !== null && (
          <span className="absolute inset-x-0 h-[1.5px] pointer-events-none" style={{ bottom: `${(average / max) * 100}%`, background: 'var(--gold-on-brand)' }} aria-hidden />
        )}
      </div>
      <div className="flex gap-1 sm:gap-2 mt-1.5 text-[11px]" aria-hidden>
        {months.map(m => (
          <span key={m.month} className={`flex-1 min-w-0 text-center ${picked === m.month ? 'font-bold' : ''}`}>
            <span className="sm:hidden">{m.short[0]}</span><span className="hidden sm:inline">{m.short}</span>
          </span>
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
