'use client'

import { useEffect, useRef, useState } from 'react'
import { billingPeriod, statementDueDate, daysBetween, getNowChile } from '@/lib/utils'
import { sinMovimiento } from './scroll'
import { CLOSING, DUE_DAY, MONTHS, dayMonth } from './fechas'

// Mover el día de compra y ver saltar la fecha de pago al pasar el cierre.
// Encima de la tira va un <input type="range"> nativo: teclado y táctil gratis.
export default function DiaDeCompra() {
  const { year, month } = getNowChile()
  const last = new Date(year, month, 0).getDate()
  const [day, setDay] = useState(20)
  const [mio, setMio] = useState(false)
  const tira = useRef<HTMLDivElement>(null)

  // Al bajar, el día avanza y cruza el cierre. Apenas se toca la barra, manda la persona.
  useEffect(() => {
    const el = tira.current
    if (!el || mio || sinMovimiento()) return
    let frame = 0
    const seguir = () => {
      frame = 0
      const h = window.innerHeight
      const p = Math.min(1, Math.max(0, (h * 0.9 - el.getBoundingClientRect().top) / (h * 0.55)))
      setDay(Math.round(12 + p * 11))
    }
    const alMover = () => { frame ||= requestAnimationFrame(seguir) }
    seguir()
    window.addEventListener('scroll', alMover, { passive: true })
    return () => { window.removeEventListener('scroll', alMover); cancelAnimationFrame(frame) }
  }, [mio])
  const buy = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const st = billingPeriod(buy, CLOSING)
  const due = statementDueDate(st.month, st.year, DUE_DAY)
  const late = day > CLOSING

  return (
    <div>
      <p className="font-semibold text-balance leading-[1.08]" aria-live={mio ? 'polite' : 'off'}
        style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(2.1rem, 6vw, 5rem)', letterSpacing: '-0.02em', color: 'var(--ink)' }}>
        Compras el {day}, <br className="sm:hidden" />
        <span key={due} className="sd-flip inline-block" style={{ color: 'var(--primary-text)' }}>pagas el {dayMonth(due)}.</span>
      </p>

      <div ref={tira} className="relative mt-10 lg:mt-14 lp-range">
        <div className="flex gap-[2px] sm:gap-1 h-20 lg:h-28 items-end" aria-hidden>
          {Array.from({ length: last }, (_, i) => i + 1).map(d => (
            <span key={d} className="flex-1 rounded-md sm:rounded-lg transition-[height,background-color] duration-200"
              style={{
                height: d === day ? '100%' : '58%',
                background: d === day ? 'var(--ink)' : d <= CLOSING ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 30%, var(--bg))',
              }} />
          ))}
        </div>
        <input type="range" min={1} max={last} value={day} onChange={e => { setMio(true); setDay(Number(e.target.value)) }} onPointerDown={() => setMio(true)}
          aria-label="Día de la compra" aria-valuetext={`Compras el ${day} de ${MONTHS[month - 1]}, pagas el ${dayMonth(due)}`}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize" />
      </div>
      <div className="relative mt-3 h-6 text-sm font-semibold" style={{ color: 'var(--ink-2)' }} aria-hidden>
        <span className="absolute left-0">1 de {MONTHS[month - 1]}</span>
        <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: `${(CLOSING / last) * 100}%`, color: 'var(--ink)' }}>Cierra el {CLOSING}</span>
        <span className="absolute right-0">{last}</span>
      </div>

      <p className="mt-8 text-lg leading-relaxed max-w-[56ch]" style={{ color: 'var(--ink-2)' }}>
        Son {daysBetween(buy, due)} días para pagarla. {late
          ? 'Compraste después del cierre, así que entra al estado siguiente.'
          : day === CLOSING ? 'Un día más y la pagarías un mes después. Mueve la barra para verlo.' : 'Entra al estado que cierra este mes.'}
      </p>
    </div>
  )
}
