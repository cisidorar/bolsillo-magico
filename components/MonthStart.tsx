'use client'

import { useState } from 'react'
import { Plus, Wallet } from 'lucide-react'
import ExpenseSheet from '@/components/ExpenseSheet'
import ServiceLogo from '@/components/ServiceLogo'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'
import type { BarItem } from '@/components/BudgetBarDetail'
import type { Category, PaymentMethod } from '@/types'

// ── El mes recién empieza (ene 2027) ────────────────────────────────────────
// Sin gastos todavía, «$0» no dice nada. El héroe hace la resta a la vista
// (presupuesto menos cobros fijos), deja en el bolsillo solo el resultado y
// lista los cobros que vienen y el sueldo. Un número, una
// etiqueta: antes «Fijos» bajo el presupuesto se leía como «$720.000 en fijos».

const SHOWN = 4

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
  const [all, setAll] = useState(false)
  // Los cobros fijos y el sueldo, en el orden en que llegan
  const rows: { key: string; day: number; item: BarItem | null }[] = [
    ...fixed.map(i => ({ key: i.id, day: i.day, item: i })),
    ...(payday !== null ? [{ key: 'sueldo', day: payday, item: null }] : []),
  ].sort((a, b) => a.day - b.day)
  const committed = fixed.reduce((s, i) => s + i.amount, 0)
  const free = budget ? budget - committed : null
  const Month = month.charAt(0).toUpperCase() + month.slice(1)
  const daysLeft = days - today + 1
  const row = 'flex items-baseline justify-between gap-6 py-2'

  return (
    <div>
      {/* En el celular se lee en orden: la resta, el resultado y la acción */}
      <div className="grid gap-5 lg:gap-x-10 lg:gap-y-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <h2 className="text-2xl lg:text-4xl font-semibold leading-tight text-balance" style={{ color: '#fff' }}>{Month} está en blanco</h2>
          {budget ? (
            <dl className="mt-3 max-w-[340px] text-sm lg:text-base tabular-nums" style={{ color: '#fff' }}>
              <div className={row}><dt>Tu presupuesto</dt><dd className="font-bold">{formatCLP(budget)}</dd></div>
              <div className={row} style={{ borderBottom: '2px solid rgba(255,255,255,0.35)' }}>
                <dt>Menos cobros fijos{fixed.length > 0 && ` (${fixed.length})`}</dt><dd className="font-bold">−{formatCLP(committed)}</dd>
              </div>
              {free !== null && free < 0 && <div className={row}><dt>Te faltan</dt><dd className="font-bold">{formatCLP(-free)}</dd></div>}
            </dl>
          ) : (
            <p className="text-sm lg:text-base mt-2 max-w-[42ch] leading-relaxed" style={{ color: '#fff' }}>
              Anota tu primer gasto y acá verás en qué se va el mes.
            </p>
          )}
        </div>

        <div className="lp-pop w-full max-w-[300px] mx-auto lg:w-[300px] lg:col-start-2 lg:row-start-1 lg:row-span-2">
          <Estrella className="mx-auto w-8 mb-2" />
          <div className="w-full flex flex-col items-center pt-[9%] text-center"
            style={{ aspectRatio: '2 / 1', background: '#fff', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }}>
            <p className="text-xs font-semibold">{free === null ? 'Gastado' : 'Libre para gastar'}</p>
            <p className="text-3xl lg:text-4xl font-semibold tabular-nums leading-none mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{formatCLP(Math.max(0, free ?? 0))}</p>
            {free !== null && free > 0 && <p className="text-xs font-semibold tabular-nums mt-2" style={{ color: '#46597A' }}>{formatCLP(Math.floor(free / daysLeft))} al día</p>}
          </div>
        </div>

        <div>
          <button type="button" onClick={() => setOpen(true)}
            className="inline-flex items-center justify-center gap-2 w-full lg:w-auto min-h-[48px] px-5 rounded-2xl text-sm font-bold transition-transform active:scale-[.97]"
            style={{ background: '#fff', color: '#0E2A52' }}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Anotar el primer gasto
          </button>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold mb-1" style={{ color: '#fff' }}>Próximos cobros</h3>
          <ul className="grid lg:grid-cols-2 lg:gap-x-10" style={{ color: '#fff' }}>
            {(all ? rows : rows.slice(0, SHOWN)).map(r => (
              <li key={r.key} className="flex items-center gap-3 py-2 min-w-0">
                {r.item
                  ? <ServiceLogo domain={r.item.domain} name={r.item.name} size={32} className="flex-shrink-0" />
                  : <span className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.15)' }}><Wallet className="w-4 h-4" style={{ color: 'var(--mint-on-brand-soft)' }} aria-hidden="true" /></span>}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold truncate">{r.item?.name ?? 'Llega tu sueldo'}</span>
                  <span className="block text-xs">
                    {r.day === today ? 'Hoy' : `${r.day} de ${month}`}
                    {r.item && r.day < today && ' · sin registrar'}
                    {r.item?.installment && ` · ${r.item.installment}`}
                  </span>
                </span>
                {r.item && <span className="text-sm font-bold tabular-nums flex-shrink-0">{formatCLP(r.item.amount)}</span>}
              </li>
            ))}
          </ul>
          {rows.length > SHOWN && (
            <button type="button" onClick={() => setAll(v => !v)} aria-expanded={all}
              className="inline-flex items-center min-h-[44px] text-sm font-bold underline underline-offset-4" style={{ color: '#fff' }}>
              {all ? 'Ver menos' : `Ver ${rows.length - SHOWN} más`}
            </button>
          )}
        </div>
      )}

      {open && <ExpenseSheet categories={categories} paymentMethods={paymentMethods} isOpen={open} onClose={() => setOpen(false)} />}
    </div>
  )
}
