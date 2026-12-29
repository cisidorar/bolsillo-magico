'use client'

import { useState } from 'react'
import { Dumbbell, Home, Music2, Smartphone, Stethoscope } from 'lucide-react'
import { formatCLP, getNowChile } from '@/lib/utils'
import { MONTHS } from './fechas'
import { useAlEntrar } from './scroll'

const FIXED = [
  { day: 5, name: 'Arriendo', amount: 520000, icon: Home, note: 'Se registró solo.' },
  { day: 8, name: 'Plan celular', amount: 15990, icon: Smartphone, note: 'Se registró solo.' },
  { day: 12, name: 'Spotify', amount: 7390, icon: Music2, note: `Subió ${formatCLP(1000)} desde el mes pasado.` },
  { day: 18, name: 'Dentista', amount: 45000, icon: Stethoscope, note: 'Cuota 2 de 4.' },
]
const GYM = { day: 23, name: 'Gimnasio', amount: 24990, icon: Dumbbell, note: 'Listo: desde ahora se registra solo.' }

// Entre cobro y cobro, cada vez menos espera: una ola y no un metrónomo.
const ESPERA = [0, 130, 230, 310, 370]

export default function MesDeFijos() {
  const { year, month } = getNowChile()
  const [added, setAdded] = useState(false)
  const [sel, setSel] = useState(12)
  const { ref, estado } = useAlEntrar<HTMLDivElement>()
  const last = new Date(year, month, 0).getDate()
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7 // lunes primero
  const items = added ? [...FIXED, GYM] : FIXED
  const cur = sel === GYM.day ? GYM : items.find(i => i.day === sel)!
  const pending = sel === GYM.day && !added

  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-lg font-semibold first-letter:uppercase" style={{ color: 'var(--ink)' }}>{MONTHS[month - 1]}</p>
        <p className="text-lg font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>{formatCLP(items.reduce((t, i) => t + i.amount, 0))} fijos</p>
      </div>
      <div ref={ref} data-estado={estado} className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
        {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} aria-hidden />)}
        {Array.from({ length: last }, (_, i) => i + 1).map(d => {
          const it = d === GYM.day ? GYM : FIXED.find(f => f.day === d)
          if (!it) return <span key={d} aria-hidden className="aspect-square rounded-xl sm:rounded-2xl flex items-center justify-center text-sm sm:text-base tabular-nums" style={{ background: 'var(--surface)', color: 'var(--ink-3)' }}>{d}</span>
          const Icon = it.icon
          const ghost = d === GYM.day && !added
          const orden = [...FIXED, GYM].findIndex(f => f.day === d)
          return (
            <div key={d} className="lp-cae aspect-square min-h-[44px]" style={{ ['--espera' as string]: `${ESPERA[orden]}ms` }}>
            <button type="button" onClick={() => setSel(d)} aria-pressed={sel === d}
              aria-label={`Día ${d}: ${it.name}, ${formatCLP(it.amount)}${ghost ? ', sugerido' : ''}`}
              className="w-full h-full rounded-xl sm:rounded-2xl flex items-center justify-center transition-transform active:scale-95"
              style={{
                background: ghost ? 'var(--primary-soft)' : '#1B6DD4', color: ghost ? 'var(--primary-text)' : '#FFFFFF',
                outline: sel === d ? '3px solid var(--ink)' : undefined, outlineOffset: sel === d ? 2 : undefined,
              }}>
              <Icon className="w-5 h-5 sm:w-7 sm:h-7" aria-hidden />
            </button>
            </div>
          )
        })}
      </div>
      <div className="mt-6 min-h-[92px] flex flex-wrap items-center justify-between gap-x-6 gap-y-3" aria-live="polite">
        <div key={`${sel}${added}`} className="sd-flip">
          <p className="text-xl font-semibold" style={{ color: 'var(--ink)' }}>{cur.name}, <span className="tabular-nums">{formatCLP(cur.amount)}</span></p>
          <p className="mt-1 text-base" style={{ color: 'var(--ink-2)' }}>{pending ? 'Se repite cada mes y no está entre tus fijos.' : `Día ${cur.day}. ${cur.note}`}</p>
        </div>
        {pending && <button type="button" onClick={() => setAdded(true)} className="cta-primary min-h-[48px] px-5 rounded-2xl text-base font-bold">Agregar a mis fijos</button>}
      </div>
    </div>
  )
}
