'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { useAlEntrar } from './scroll'

const SHARE = 24000
const PEOPLE = [
  { id: 'ana', name: 'Ana', since: 'Hace 9 días' },
  { id: 'beto', name: 'Beto', since: 'Hace 3 días' },
  { id: 'caro', name: 'Caro', since: 'Desde hoy' },
]

// Una sola cuenta cortada en cuatro. Verde solo cuando ya pagaron.
export default function CuentaDividida() {
  const [paid, setPaid] = useState<string[]>([])
  const { ref, estado } = useAlEntrar<HTMLDivElement>(0.5)
  const owed = (PEOPLE.length - paid.length) * SHARE
  return (
    <div>
      <div ref={ref} data-estado={estado} className="lp-cuenta grid grid-cols-2 lg:grid-cols-4 gap-1.5">
        <div>
        <div className="h-full min-h-[190px] lg:min-h-[260px] p-5 lg:p-7 flex flex-col justify-between rounded-[28px]" style={{ background: '#1B6DD4', color: '#FFFFFF' }}>
            <p className="text-xl font-semibold">Tú</p>
            <div><p className="text-2xl lg:text-4xl font-semibold tabular-nums" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{formatCLP(SHARE)}</p><p className="mt-1 text-base">Tu gasto real</p></div>
          </div>
        </div>
        {PEOPLE.map(p => {
          const on = paid.includes(p.id)
          return (
            <div key={p.id}>
            <button type="button" aria-pressed={on} onClick={() => setPaid(v => on ? v.filter(x => x !== p.id) : [...v, p.id])}
              className="lp-share w-full h-full text-left min-h-[190px] lg:min-h-[260px] p-5 lg:p-7 flex flex-col justify-between rounded-[28px]"
              style={{ background: on ? 'color-mix(in srgb, var(--mint) 16%, var(--surface))' : 'var(--surface)', color: 'var(--ink)' }}>
              <span className="text-xl font-semibold">{p.name}</span>
              <span className="block">
                <span className="block text-2xl lg:text-4xl font-semibold tabular-nums" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{formatCLP(SHARE)}</span>
                <span className="block mt-1 text-base" style={{ color: on ? 'var(--mint-ink)' : 'var(--ink-2)' }}>{on ? <span className="inline-flex items-center gap-1.5 font-semibold"><Check className="w-4 h-4" aria-hidden />Te pagó</span> : p.since}</span>
              </span>
            </button>
            </div>
          )
        })}
      </div>
      <p className="mt-6 text-lg font-semibold" aria-live="polite" style={{ color: 'var(--ink)' }}>
        {owed ? <>Te deben <span className="tabular-nums">{formatCLP(owed)}</span>. <span className="font-normal" style={{ color: 'var(--ink-2)' }}>Toca a quien ya te pagó.</span></> : 'Todo cobrado.'}
      </p>
    </div>
  )
}
