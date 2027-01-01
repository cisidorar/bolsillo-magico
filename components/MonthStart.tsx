'use client'

import { useState } from 'react'
import { Plus, Wallet } from 'lucide-react'
import ExpenseSheet from '@/components/ExpenseSheet'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'
import { pocketLevel } from '@/lib/pocket-level'
import type { BarItem } from '@/components/BudgetBarDetail'
import type { Category, PaymentMethod } from '@/types'

// ── El mes recién empieza (ene 2027) ────────────────────────────────────────
// Sin gastos todavía, «$0» no dice nada. El héroe muestra lo que hay para el
// mes (en el bolsillo), cuánto ya está comprometido en cobros fijos (lo que
// pinta el fondo, por área) y los días que vienen con sus cobros y el sueldo.

interface Props {
  month: string                     // «enero»
  budget: number | null
  fixed: BarItem[]                  // cobros fijos del mes sin registrar
  today: number
  days: number
  payday: number | null             // día del mes, si cae en este mes
  categories: Category[]
  paymentMethods: PaymentMethod[]
}

export default function MonthStart({ month, budget, fixed, today, days, payday, categories, paymentMethods }: Props) {
  const [open, setOpen] = useState(false)
  const next = fixed.find(i => i.day >= today)
  const [picked, setPicked] = useState<number | null>(null)
  const day = picked ?? next?.day ?? today
  const onDay = fixed.filter(i => i.day === day)

  const committed = fixed.reduce((s, i) => s + i.amount, 0)
  const free = budget ? budget - committed : null
  const level = budget ? pocketLevel(Math.min(1, committed / budget)) : 0
  const Month = month.charAt(0).toUpperCase() + month.slice(1)
  const daysLeft = days - today + 1

  return (
    <div>
      <div className="flex flex-col lg:flex-row lg:items-center gap-6 lg:gap-10">
        <div className="flex-1 min-w-0">
          <h2 className="text-2xl lg:text-4xl font-semibold leading-tight text-balance" style={{ color: '#fff' }}>{Month} está en blanco</h2>
          <p className="text-sm lg:text-base mt-2 max-w-[42ch] leading-relaxed" style={{ color: '#fff' }}>
            {free === null
              ? 'Anota tu primer gasto y acá verás en qué se va el mes.'
              : committed === 0
                ? <>Son unos <b className="tabular-nums">{formatCLP(Math.floor(budget! / daysLeft))}</b> al día.</>
                : free >= 0
                  ? <><b className="tabular-nums">{formatCLP(committed)}</b> ya tienen destino en cobros fijos. Te quedan <b className="tabular-nums">{formatCLP(free)}</b> libres, unos {formatCLP(Math.floor(free / daysLeft))} al día.</>
                  : <>Tus cobros fijos suman <b className="tabular-nums">{formatCLP(committed)}</b>, más que el presupuesto.</>}
          </p>
          <button type="button" onClick={() => setOpen(true)}
            className="mt-4 inline-flex items-center gap-2 min-h-[48px] px-5 rounded-2xl text-sm font-bold transition-transform active:scale-[.97]"
            style={{ background: '#fff', color: '#0E2A52' }}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Anotar el primer gasto
          </button>
        </div>

        <div className="lp-pop w-full max-w-[300px] mx-auto lg:mx-0 flex-shrink-0">
          <Estrella className="mx-auto w-8 mb-2" />
          <div className="relative w-full overflow-hidden flex flex-col items-center pt-[9%] text-center"
            style={{ aspectRatio: '2 / 1', background: '#fff', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }}>
            {level > 0 && <div className="absolute inset-x-0 bottom-0" style={{ height: `${level * 100}%`, background: '#BBD4FF' }} aria-hidden="true" />}
            <p className="relative text-xs font-semibold">{budget ? `Para ${month}` : 'Gastado'}</p>
            <p className="relative text-3xl lg:text-4xl font-semibold tabular-nums leading-none mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{formatCLP(budget ?? 0)}</p>
            {level > 0 && <p className="relative text-[11px] font-semibold mt-auto mb-[6%]">Fijos</p>}
          </div>
        </div>
      </div>

      <div className="mt-6">
        <ol className="flex items-end gap-px lg:gap-1" aria-label={`Días de ${month}`}>
          {Array.from({ length: days }, (_, i) => i + 1).map(d => {
            const charges = fixed.filter(i => i.day === d)
            const isPayday = d === payday
            const isToday = d === today
            const marked = charges.length > 0 || isPayday
            const label = `${d} de ${month}${isToday ? ', hoy' : ''}${isPayday ? ', llega tu sueldo' : ''}${charges.map(c => `, ${c.name} ${formatCLP(c.amount)}`).join('')}`
            return (
              <li key={d} className="flex-1 min-w-0">
                <button type="button" onClick={() => setPicked(d)} onPointerEnter={e => { if (e.pointerType === 'mouse') setPicked(d) }}
                  aria-label={label} aria-pressed={d === day} tabIndex={marked || isToday ? 0 : -1}
                  className="w-full h-14 flex flex-col items-center justify-end gap-1">
                  {isPayday && <Wallet className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--mint-on-brand-soft)' }} aria-hidden="true" />}
                  {charges.length > 0 && <span className="w-1.5 h-1.5 lg:w-2.5 lg:h-2.5 rounded-full flex-shrink-0" style={{ background: 'var(--gold-on-brand)' }} aria-hidden="true" />}
                  <span className="pr-in block w-full max-w-[14px] rounded-full" aria-hidden="true"
                    style={{ ['--d' as string]: `${d * 12}ms`, height: isToday ? 28 : marked ? 18 : 10, background: isToday || d === day ? '#fff' : 'rgba(255,255,255,0.3)' }} />
                </button>
              </li>
            )
          })}
        </ol>
        <p className="text-xs lg:text-sm mt-2 tabular-nums" style={{ color: '#fff' }} aria-live="polite">
          <b>{day === today ? 'Hoy' : `${day} de ${month}`}</b>
          {onDay.map(c => <span key={c.id}> · {c.name} {formatCLP(c.amount)}</span>)}
          {day === payday && <span> · llega tu sueldo</span>}
          {onDay.length === 0 && day !== payday && <span> · sin cobros fijos</span>}
        </p>
      </div>

      {open && <ExpenseSheet categories={categories} paymentMethods={paymentMethods} isOpen={open} onClose={() => setOpen(false)} />}
    </div>
  )
}
