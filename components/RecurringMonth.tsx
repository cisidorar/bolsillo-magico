'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import ServiceLogo from '@/components/ServiceLogo'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'

// ── Los cobros del mes (ene 2027) ───────────────────────────────────────────
// Antes el héroe era un promedio («carga mensual»). Ahora responde qué falta:
// el bolsillo tiene solo lo pendiente y abajo cada cobro se marca al pagarse.

export interface MonthCharge {
  id: string
  name: string
  domain: string | null
  amount: number
  day: number
  paid: boolean
  overdue: boolean
}

interface Props {
  month: string                 // «enero»
  today: number
  charges: MonthCharge[]        // ordenados por día
  monthly: number               // carga mensual promedio
  yearly: number
}

export default function RecurringMonth({ month, today, charges, monthly, yearly }: Props) {
  const [picked, setPicked] = useState<string | null>(null)
  const paid = charges.filter(c => c.paid)
  const pending = charges.filter(c => !c.paid)
  const sum = (l: MonthCharge[]) => l.reduce((s, c) => s + c.amount, 0)
  const sel = charges.find(c => c.id === picked) ?? pending[0] ?? null
  const done = charges.length > 0 && pending.length === 0
  const row = 'flex items-baseline justify-between gap-6 py-2'

  return (
    <section className="card hero-gradient p-5 lg:p-8 mb-6" style={{ color: '#fff' }}>
      <div className="grid gap-5 lg:gap-x-10 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <h2 className="text-2xl lg:text-3xl font-semibold leading-tight text-balance" style={{ color: '#fff' }}>
            {done ? `${month.charAt(0).toUpperCase()}${month.slice(1)} está al día` : `Tus cobros de ${month}`}
          </h2>
          <dl className="mt-3 max-w-[340px] text-sm lg:text-base tabular-nums">
            <div className={row}><dt>Pagado ({paid.length} de {charges.length})</dt><dd className="font-bold">{formatCLP(sum(paid))}</dd></div>
            <div className={row}><dt>Carga mensual promedio</dt><dd className="font-bold">{formatCLP(monthly)}</dd></div>
            <div className={row}><dt>Al año</dt><dd className="font-bold">{formatCLP(yearly)}</dd></div>
          </dl>
        </div>

        <div className="lp-pop w-full max-w-[300px] mx-auto lg:w-[300px]">
          <Estrella className="mx-auto w-8 mb-2" />
          <div className="w-full flex flex-col items-center pt-[9%] text-center"
            style={{ aspectRatio: '2 / 1', background: '#fff', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }}>
            <p className="text-xs font-semibold">{done ? 'Pagaste todo' : 'Falta pagar'}</p>
            <p className="text-3xl lg:text-4xl font-semibold tabular-nums leading-none mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>
              {formatCLP(done ? sum(paid) : sum(pending))}
            </p>
            {!done && <p className="text-xs font-semibold mt-2" style={{ color: '#46597A' }}>en {pending.length} {pending.length === 1 ? 'cobro' : 'cobros'}</p>}
          </div>
        </div>
      </div>

      {charges.length > 0 && (
        <div className="mt-5">
          <ul className="flex flex-wrap gap-2">
            {charges.map((c, i) => (
              <li key={c.id} className="lp-pop" style={{ animationDelay: `${i * 45}ms` }}>
                <button type="button" onClick={() => setPicked(c.id)} aria-pressed={sel?.id === c.id}
                  aria-label={`${c.name}, ${formatCLP(c.amount)}, ${c.paid ? 'pagado' : c.overdue ? 'atrasado' : 'pendiente'}`}
                  className="relative w-12 h-12 flex items-center justify-center rounded-2xl transition-transform hover:-translate-y-0.5 active:scale-95"
                  style={{
                    background: sel?.id === c.id ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)',
                    boxShadow: c.overdue ? '0 0 0 2px var(--gold)' : undefined,
                  }}>
                  <span className={c.paid ? 'opacity-50' : ''}><ServiceLogo domain={c.domain} name={c.name} size={32} /></span>
                  {c.paid && (
                    <span className="absolute -right-1 -bottom-1 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: 'var(--mint)' }}>
                      <Check className="w-3 h-3" strokeWidth={4} style={{ color: '#06281C' }} aria-hidden="true" />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {sel && (
            <p aria-live="polite" className="mt-3 text-sm tabular-nums">
              <span className="font-bold">{sel.name}</span> · {formatCLP(sel.amount)} ·{' '}
              {sel.paid ? 'pagado' : sel.overdue ? 'atrasado, regístralo en la lista' : sel.day === today ? 'vence hoy' : `el ${sel.day} de ${month}`}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
