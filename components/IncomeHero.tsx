import Link from 'next/link'
import { Estrella } from '@/components/site/Bolsillo'
import { formatCLP } from '@/lib/utils'

// ── Cuánto queda del sueldo (ene 2027) ──────────────────────────────────────
// La misma resta a la vista que el Inicio en blanco, y en el bolsillo solo el
// resultado. Abajo, el tramo hasta el próximo sueldo.

interface Props {
  salaryMonth: string            // «diciembre»: el sueldo que paga este mes
  month: string                  // «enero»
  salary: number | null
  spent: number | null           // null = no cargaron los gastos
  daysLeft: number               // días que quedan del mes, contando hoy
  cycle: { lastPay: string; nextPay: string; days: number | null; pct: number } | null
  hasPayday: boolean
}

export default function IncomeHero({ salaryMonth, month, salary, spent, daysLeft, cycle, hasPayday }: Props) {
  const left = salary !== null && spent !== null ? salary - spent : null
  const row = 'flex items-baseline justify-between gap-6 py-2'

  return (
    <section className="card hero-gradient p-5 lg:p-8 mb-5" style={{ color: '#fff' }}>
      <div className="grid gap-5 lg:gap-x-10 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <h2 className="text-2xl lg:text-3xl font-semibold leading-tight text-balance" style={{ color: '#fff' }}>
            Tu sueldo de {salaryMonth}
          </h2>
          {salary === null ? (
            <p className="text-sm mt-2 max-w-[42ch]">Registra ese sueldo y acá verás cuánto te queda de él.</p>
          ) : spent === null ? (
            <p className="text-sm mt-2">No pudimos cargar tus gastos de {month}.</p>
          ) : (
            <dl className="mt-3 max-w-[340px] text-sm lg:text-base tabular-nums">
              <div className={row}><dt>Te llegó</dt><dd className="font-bold">{formatCLP(salary)}</dd></div>
              <div className={row}><dt>Gastos de {month}</dt><dd className="font-bold">−{formatCLP(spent)}</dd></div>
            </dl>
          )}
        </div>

        <div className="lp-pop w-full max-w-[300px] mx-auto lg:w-[300px]">
          <Estrella className="mx-auto w-8 mb-2" />
          <div className="w-full flex flex-col items-center pt-[9%] text-center"
            style={{ aspectRatio: '2 / 1', background: '#fff', color: '#0E2A52', borderRadius: '0 0 9999px 9999px' }}>
            <p className="text-xs font-semibold">{left !== null && left < 0 ? 'Te pasaste por' : 'Te queda'}</p>
            <p className="text-3xl lg:text-4xl font-semibold tabular-nums leading-none mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>
              {left === null ? '—' : formatCLP(Math.abs(left))}
            </p>
            {left !== null && left > 0 && <p className="text-xs font-semibold tabular-nums mt-2" style={{ color: '#46597A' }}>{formatCLP(Math.floor(left / daysLeft))} al día</p>}
          </div>
        </div>
      </div>

      {cycle ? (
        <div className="mt-6">
          <div className="h-2 rounded-full" style={{ background: 'rgba(255,255,255,0.25)' }} role="img"
            aria-label={`Vas en el ${Math.round(cycle.pct)}% del camino al próximo sueldo`}>
            <div className="relative h-full rounded-full" style={{ width: `${cycle.pct}%`, background: '#fff' }}>
              <span className="absolute right-0 top-1/2 w-4 h-4 -translate-y-1/2 translate-x-1/2 rounded-full" style={{ background: 'var(--gold)' }} />
            </div>
          </div>
          <div className="flex justify-between gap-3 mt-2 text-xs">
            <span>Te pagaron el {cycle.lastPay}</span>
            <span className="text-right font-bold">
              Próximo sueldo {cycle.days === 0 ? 'hoy' : cycle.days === 1 ? 'mañana' : `en ${cycle.days} días`} · {cycle.nextPay}
            </span>
          </div>
        </div>
      ) : !hasPayday && (
        <Link href="/ajustes" className="inline-flex items-center min-h-[44px] mt-3 text-sm font-bold underline underline-offset-4" style={{ color: '#fff' }}>
          Indica tu día de sueldo para ver cuándo llega el próximo
        </Link>
      )}
    </section>
  )
}
