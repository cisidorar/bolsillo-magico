import { formatCLP } from '@/lib/utils'

// ── Los cobros del mes (ene 2027) ───────────────────────────────────────────
// El héroe de la guía (DESIGN.md, «Page Hero»): un bloque azul que responde
// cuánto falta pagar, con su evidencia (un tramo por cobro, del tamaño de su
// monto), y al lado una tarjeta angosta con el desglose.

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
  const late = pending.filter(c => c.overdue)
  const sum = (l: MonthCharge[]) => l.reduce((s, c) => s + c.amount, 0)
  const done = charges.length > 0 && pending.length === 0
  const next = pending.find(c => !c.overdue)
  const when = (c: MonthCharge) => c.day === today ? 'hoy' : `el ${c.day} de ${month}`
  const rows = [
    { t: `Pagado (${paid.length} de ${charges.length})`, v: sum(paid) },
    ...(late.length ? [{ t: `Atrasado (${late.length})`, v: sum(late), gold: true }] : []),
    { t: 'Promedio al mes', v: monthly },
    { t: 'Al año', v: yearly },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px] mb-6">
      <section className="card hero-gradient px-5 py-5 lg:px-7 lg:py-6 flex flex-col justify-between gap-5" style={{ color: '#fff' }}>
        <div>
          <h2 className="text-sm font-semibold" style={{ color: '#fff' }}>
            {done ? `Pagaste todo en ${month}` : `Te falta pagar en ${month}`}
          </h2>
          <p className="text-4xl lg:text-5xl font-extrabold tabular-nums leading-none mt-2" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>
            {formatCLP(done ? sum(paid) : sum(pending))}
          </p>
          <p className="text-sm mt-2">
            {done ? `${paid.length} ${paid.length === 1 ? 'cobro' : 'cobros'} al día`
              : next ? `Lo próximo es ${next.name}, ${when(next)}: ${formatCLP(next.amount)}`
              : `${late.length} ${late.length === 1 ? 'cobro atrasado' : 'cobros atrasados'}`}
          </p>
        </div>

        {charges.length > 0 && (
          <div>
            <div className="flex gap-0.5 h-2.5 rounded-full overflow-hidden" role="img"
              aria-label={`${paid.length} de ${charges.length} cobros pagados`}>
              {charges.map((c, i) => (
                <span key={c.id} className="rc-grow" title={`${c.name} · ${formatCLP(c.amount)}`}
                  style={{
                    flexGrow: c.amount, flexBasis: 0, minWidth: 6,
                    background: c.paid ? '#fff' : c.overdue ? 'var(--gold-on-brand)' : 'rgba(255,255,255,0.35)',
                    ['--d' as string]: `${i * 60}ms`,
                  }} />
              ))}
            </div>
            <p className="text-xs mt-2">Cada tramo es un cobro: en blanco lo pagado{late.length > 0 && ', en dorado lo atrasado'}.</p>
          </div>
        )}
      </section>

      <dl className="card px-5 py-3 flex flex-col justify-center text-sm tabular-nums">
        {rows.map(r => (
          <div key={r.t} className="flex items-baseline justify-between gap-4 py-2">
            <dt style={{ color: 'gold' in r ? 'var(--gold-ink)' : 'var(--ink-2)' }}>{r.t}</dt>
            <dd className="font-bold" style={{ color: 'gold' in r ? 'var(--gold-ink)' : 'var(--ink)' }}>{formatCLP(r.v)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
