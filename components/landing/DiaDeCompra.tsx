'use client'

import { useRef, useState } from 'react'
import { billingPeriod, statementDueDate, daysBetween, getNowChile } from '@/lib/utils'
import { useAvance } from './scroll'
import { CLOSING, DUE_DAY, MONTHS, dayMonth } from './fechas'

// El día de compra avanza al bajar y la fecha de pago salta al pasar el cierre.
// Quieto (sin JS o con movimiento reducido) queda en el día del cierre.
export default function DiaDeCompra() {
  const { year, month } = getNowChile()
  const last = new Date(year, month, 0).getDate()
  const [day, setDay] = useState(20)
  const tira = useRef<HTMLDivElement>(null)

  // Al bajar, la sección se detiene y el día avanza hasta cruzar el cierre.
  useAvance(tira, p => setDay(Math.round(12 + Math.min(1, p / 0.85) * 11)))
  const buy = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const st = billingPeriod(buy, CLOSING)
  const due = statementDueDate(st.month, st.year, DUE_DAY)
  const late = day > CLOSING

  return (
    <div>
      <p className="font-semibold text-balance leading-[1.08]"
        style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(2.1rem, 6vw, 5rem)', letterSpacing: '-0.02em', color: 'var(--ink)' }}>
        Compras el {day}, <br className="sm:hidden" />
        <span key={due} className="sd-flip inline-block" style={{ color: 'var(--primary-text)' }}>pagas el {dayMonth(due)}.</span>
      </p>

      <div ref={tira} className="mt-10 lg:mt-14">
        <div className="flex gap-[2px] sm:gap-1 h-20 lg:h-28 items-end" aria-hidden>
          {Array.from({ length: last }, (_, i) => i + 1).map(d => (
            <span key={d} className="flex-1 rounded-md sm:rounded-lg transition-[height,background-color] duration-200"
              style={{
                height: d === day ? '100%' : '58%',
                background: d === day ? 'var(--ink)' : d <= CLOSING ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 30%, var(--bg))',
              }} />
          ))}
        </div>
      </div>
      <div className="relative mt-3 h-6 text-sm font-semibold" style={{ color: 'var(--ink-2)' }} aria-hidden>
        <span className="absolute left-0">1 de {MONTHS[month - 1]}</span>
        <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: `${(CLOSING / last) * 100}%`, color: 'var(--ink)' }}>Cierra el {CLOSING}</span>
        <span className="absolute right-0">{last}</span>
      </div>

      <p className="mt-8 text-lg leading-relaxed max-w-[56ch] min-h-[7.5rem] sm:min-h-[3.75rem]" style={{ color: 'var(--ink-2)' }}>
        Son {daysBetween(buy, due)} días para pagarla. {late
          ? 'Compraste después del cierre, así que entra al estado siguiente.'
          : day === CLOSING ? 'Un día más y la pagarías un mes después.' : 'Entra al estado que cierra este mes.'}
      </p>
    </div>
  )
}
