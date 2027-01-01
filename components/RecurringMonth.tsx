'use client'

import { Check } from 'lucide-react'
import ServiceLogo from '@/components/ServiceLogo'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'

// ── Los cobros del mes (ene 2027) ───────────────────────────────────────────
// Antes el héroe era un promedio («carga mensual»). Ahora responde qué falta:
// el bolsillo, al centro, tiene solo lo pendiente y abajo cada cobro es una
// boleta que se marca al pagarse.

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
  const paid = charges.filter(c => c.paid)
  const pending = charges.filter(c => !c.paid)
  const sum = (l: MonthCharge[]) => l.reduce((s, c) => s + c.amount, 0)
  const done = charges.length > 0 && pending.length === 0
  const pct = charges.length ? Math.round((sum(paid) / Math.max(1, sum(charges))) * 100) : 0
  const short = month.slice(0, 3)

  return (
    <section className="card hero-gradient p-4 lg:p-8 mb-6 text-center" style={{ color: '#fff' }}>
      <h2 className="text-2xl lg:text-3xl font-semibold leading-tight text-balance" style={{ color: '#fff' }}>
        {done ? `${month.charAt(0).toUpperCase()}${month.slice(1)} está al día` : `Tus cobros de ${month}`}
      </h2>

      <div className="lp-pop w-full max-w-[380px] mx-auto mt-4">
        <Estrella className="mx-auto w-9 mb-2" />
        <div className="w-full flex flex-col items-center pt-[10%]"
          style={{ aspectRatio: '2 / 1', background: '#fff', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }}>
          <p className="text-sm font-semibold">{done ? 'Pagaste todo' : 'Falta pagar'}</p>
          <p className="text-4xl lg:text-5xl font-semibold tabular-nums leading-none mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>
            {formatCLP(done ? sum(paid) : sum(pending))}
          </p>
          {!done && <p className="text-xs font-semibold mt-2" style={{ color: '#46597A' }}>en {pending.length} {pending.length === 1 ? 'cobro' : 'cobros'}</p>}
        </div>
      </div>

      {charges.length > 0 && (
        <div className="max-w-[380px] mx-auto mt-4">
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.25)' }} aria-hidden="true">
            <div className="h-full rounded-full rc-grow" style={{ width: `${pct}%`, background: 'var(--mint-on-brand)' }} />
          </div>
          <p className="text-xs font-semibold tabular-nums mt-2">
            Pagaste {formatCLP(sum(paid))} · {paid.length} de {charges.length}
          </p>
        </div>
      )}

      {charges.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2 lg:gap-3 mt-6">
          {charges.map((c, i) => (
            <li key={c.id} className="lp-pop w-[calc(50%-4px)] sm:w-36" style={{ animationDelay: `${i * 55}ms` }}>
              <div className="relative h-full flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3 transition-transform hover:-translate-y-1"
                style={{
                  background: c.paid ? 'rgba(255,255,255,0.10)' : '#fff',
                  color: c.paid ? '#fff' : '#0E2A52',
                  boxShadow: c.overdue ? '0 0 0 3px var(--gold)' : undefined,
                }}>
                <ServiceLogo domain={c.domain} name={c.name} size={40} />
                <p className="w-full text-xs font-semibold truncate">{c.name}</p>
                <p className="text-base font-bold tabular-nums leading-none">{formatCLP(c.amount)}</p>
                <p className="inline-flex items-center gap-1 text-[11px] font-semibold">
                  {c.paid
                    ? <><span className="w-4 h-4 rounded-full flex items-center justify-center" style={{ background: 'var(--mint-on-brand)' }}><Check className="w-2.5 h-2.5" strokeWidth={4} style={{ color: '#06281C' }} aria-hidden="true" /></span> Pagado</>
                    : c.overdue ? 'Atrasado' : c.day === today ? 'Vence hoy' : `${c.day} ${short}`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs tabular-nums mt-5">
        En promedio pagas {formatCLP(monthly)} al mes · {formatCLP(yearly)} al año
      </p>
    </section>
  )
}
