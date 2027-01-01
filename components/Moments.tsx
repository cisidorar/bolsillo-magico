'use client'

import { useEffect, useState } from 'react'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'

// ── Momentos (ene 2027) ─────────────────────────────────────────────────────
// Dos animaciones cortas por encima de la app: la boleta que cae al bolsillo al
// guardar un gasto y el sello al pagar o cobrar. Viven en el layout porque la
// hoja o la fila que las pide suele desaparecer justo entonces. No reciben
// toques: se puede seguir anotando mientras pasan.

type Moment =
  | { kind: 'boleta'; name: string; amount: number }
  | { kind: 'sello'; word: 'Pagado' | 'Cobrado'; name: string }

const EVENT = 'bm:moment'
const send = (m: Moment) => window.dispatchEvent(new CustomEvent<Moment>(EVENT, { detail: m }))

export const dropReceipt = (name: string, amount: number) => send({ kind: 'boleta', name, amount })
export const stamp = (word: 'Pagado' | 'Cobrado', name: string) => send({ kind: 'sello', word, name })

const display = { fontFamily: 'var(--font-fredoka), sans-serif' }

export default function Moments() {
  const [now, setNow] = useState<(Moment & { id: number }) | null>(null)

  useEffect(() => {
    let id = 0
    let timer: ReturnType<typeof setTimeout>
    const show = (e: Event) => {
      clearTimeout(timer)
      setNow({ ...(e as CustomEvent<Moment>).detail, id: ++id })
      timer = setTimeout(() => setNow(null), 1400)
    }
    window.addEventListener(EVENT, show)
    return () => { window.removeEventListener(EVENT, show); clearTimeout(timer) }
  }, [])

  if (!now) return null

  if (now.kind === 'sello') return (
    <div key={now.id} className="fixed inset-0 z-[190] flex items-center justify-center pointer-events-none" aria-hidden="true">
      <div className="mo-sello rounded-3xl px-8 py-4 text-center shadow-lg" style={{ background: 'var(--surface)', border: '4px solid var(--mint)' }}>
        <p className="text-4xl font-semibold leading-none" style={{ ...display, color: 'var(--mint-ink)' }}>{now.word}</p>
        <p className="text-sm font-semibold mt-1.5 max-w-[220px] truncate" style={{ color: 'var(--ink-2)' }}>{now.name}</p>
      </div>
    </div>
  )

  return (
    <div key={now.id} className="fixed inset-x-0 bottom-40 lg:bottom-28 lg:pl-60 z-[190] flex justify-center pointer-events-none" aria-hidden="true">
      <div className="mo-bolsillo relative w-[180px] h-[190px]">
        <div className="mo-boleta absolute left-[30px] top-0 w-[120px] h-[84px] rounded-t-xl px-3 pt-2.5" style={{ background: '#DCE9FF', color: '#0E2A52' }}>
          <p className="text-xs font-bold truncate">{now.name}</p>
          <p className="text-sm font-semibold tabular-nums mt-0.5 whitespace-nowrap">{formatCLP(now.amount)}</p>
        </div>
        <Estrella className="mo-estrella absolute left-[76px] top-[62px] w-7" />
        <div className="absolute bottom-0 inset-x-0 h-[90px] shadow-lg" style={{ background: '#1B6DD4', borderRadius: '0 0 9999px 9999px' }} />
      </div>
    </div>
  )
}
