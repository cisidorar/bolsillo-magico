'use client'

import { useEffect, useRef, useState } from 'react'
import { currentStatementRange, statementDueDate, formatCLP } from '@/lib/utils'
import { Estrella } from '@/components/site/Bolsillo'
import { useAvance } from './scroll'
import { CLOSING, DUE_DAY, dayMonth } from './fechas'

// El logo, vivo: un bolsillo blanco donde se guardan compras. Cada boleta que
// entra suma al próximo pago de una Visa ficticia (cierra el 20, vence el 5),
// con las mismas funciones de fechas que la app. Al cargar, la primera boleta
// cae sola y, al bajar, caen las demás. Se detiene si la persona toca algo o
// pide menos movimiento.

const ORDEN = ['celular', 'super', 'cena', 'uber']

const SLIPS = [
  { id: 'super', name: 'Súper', amount: 64320, turn: -7, lift: 10 },
  { id: 'celular', name: 'Celular', sub: 'cuota 3 de 6', amount: 89990, turn: 3, lift: 34 },
  { id: 'cena', name: 'Cena', amount: 24000, turn: -3, lift: 22 },
  { id: 'uber', name: 'Uber', amount: 7840, turn: 6, lift: 4 },
]

export default function BolsilloHero() {
  const [inside, setInside] = useState<string[]>([])
  const [touched, setTouched] = useState(false)
  const pocket = useRef<HTMLDivElement>(null)
  const cur = currentStatementRange(CLOSING)
  const due = statementDueDate(cur.month, cur.year, DUE_DAY)
  const total = SLIPS.reduce((t, s) => t + (inside.includes(s.id) ? s.amount : 0), 0)

  useEffect(() => {
    if (touched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setTimeout(() => setInside(p => (p.length ? p : ORDEN.slice(0, 1))), 1300)
    return () => clearTimeout(t)
  }, [touched])

  useAvance(pocket, p => {
    if (p === 0) return // arriba del todo, la primera cae por tiempo
    const n = Math.min(ORDEN.length, 1 + Math.floor(p * ORDEN.length))
    setInside(prev => (prev.length === n ? prev : ORDEN.slice(0, n)))
  }, { activo: !touched, start: 'clamp(top 60%)', end: 'clamp(bottom 45%)' })

  function toggle(id: string) {
    setTouched(true)
    setInside(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  }

  return (
    <div ref={pocket} className="lp-pocket mx-auto w-full max-w-[720px]">
      <Estrella className="mx-auto w-14 lg:w-20" />

      <div role="group" aria-label="Compras de ejemplo: toca una para guardarla en el bolsillo" className="relative z-0 grid grid-cols-4 gap-1.5 sm:gap-3 px-[4%] mt-3 h-[132px] sm:h-[168px] items-end">
        {SLIPS.map(s => {
          const on = inside.includes(s.id)
          return (
            <button key={s.id} type="button" aria-pressed={on} onClick={() => toggle(s.id)}
              className="lp-slip relative h-[112px] sm:h-[140px] rounded-t-xl px-1.5 sm:px-3 pt-3 sm:pt-4 text-left align-top flex flex-col justify-start"
              style={{ background: '#DCE9FF', color: '#0E2A52', transform: on ? 'translateY(calc(100% - 38px)) rotate(0deg)' : `translateY(${-s.lift + 34}px) rotate(${s.turn}deg)` }}>
              <span className="block text-sm sm:text-base font-bold leading-tight truncate w-full">{s.name}</span>
              <span className="block mt-1.5 text-[13px] sm:text-base font-semibold tabular-nums whitespace-nowrap">{formatCLP(s.amount)}</span>
              {s.sub && <span className="hidden sm:block text-sm mt-0.5">{s.sub}</span>}
            </button>
          )
        })}
      </div>

      <div className="lp-pocket-front relative z-10 w-full flex flex-col items-center text-center pt-[6%]"
        style={{ aspectRatio: '2 / 1', background: '#FFFFFF', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }} aria-live={touched ? 'polite' : 'off'}>
        <p className="text-base sm:text-xl font-semibold">Pagas el {dayMonth(due)}</p>
        <p key={total} className="sd-flip font-semibold tabular-nums leading-none mt-1 sm:mt-3" style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(2.5rem, 7vw, 5rem)', letterSpacing: '-0.02em' }}>
          {formatCLP(total)}
        </p>
        <p className="mt-2 sm:mt-4 text-sm sm:text-base max-w-[24ch] sm:max-w-[30ch]" style={{ color: '#46597A' }}>
          {inside.length === SLIPS.length ? 'Eso viene en la Visa del ejemplo.' : 'Ejemplo: toca una compra y guárdala.'}
        </p>
      </div>
    </div>
  )
}
