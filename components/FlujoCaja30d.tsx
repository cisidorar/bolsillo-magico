import Link from 'next/link'
import { Wallet, CreditCard, RefreshCw, AlertTriangle, Info, Plane } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import ServiceLogo from './ServiceLogo'
import InfoTap from './InfoTap'
import type { CashFlowEventWithBalance } from '@/lib/cash-flow'

interface Props {
  events: CashFlowEventWithBalance[]
  hasPayday: boolean
  hasIncome: boolean
  cardsWithoutDueDay: string[]
  /** UX5 — jerarquía de alerta única: máximo un banner coral por pantalla. Si ya
   *  hay un banner coral más urgente (p. ej. atrasados), este riesgo se degrada
   *  a un chip gold inline en vez de su propio banner completo. */
  muteRiskBanner?: boolean
}

const fmtDay = (dateStr: string, daysUntil: number) => {
  if (daysUntil === 0) return 'Hoy'
  if (daysUntil === 1) return 'Mañana'
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')
}

const ICONS = { income: Wallet, card: CreditCard, recurring: RefreshCw, trip: Plane }

export default function FlujoCaja30d({ events, hasPayday, hasIncome, cardsWithoutDueDay, muteRiskBanner }: Props) {
  const minBalance = events.length > 0 ? Math.min(...events.map(e => e.runningBalance)) : 0
  const hasRisk    = minBalance < 0
  // Primer cargo que deja el saldo en negativo y cuánto falta para cubrirlo
  const firstNeg   = events.find(e => e.runningBalance < 0) ?? null

  return (
    <div className="card overflow-hidden">
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Próximos 30 días</h2>
          <InfoTap explanation="Este saldo NO es tu cuenta bancaria real — parte de $0 hoy y solo suma/resta lo que sabes que va a entrar y salir. Si un evento cae en negativo, es que ese cargo llegaría antes que el ingreso que lo cubre, aunque hoy tengas plata guardada." />
        </div>
        <p className="text-[11px] mt-0.5" style={{ color: 'var(--ink-2)' }}>Lo que entra y sale, partiendo de $0</p>
        {hasRisk && muteRiskBanner && (
          <span className="inline-block mt-2 text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'color-mix(in srgb, var(--gold) 15%, var(--surface))', color: 'var(--gold-ink)' }}>
            Riesgo de saldo negativo
          </span>
        )}
      </div>

      {events.length === 0 ? (
        <div className="px-4 pb-4">
          <p className="text-sm" style={{ color: 'var(--ink-3)' }}>
            {!hasPayday
              ? 'Configura tu día de sueldo en Ajustes para ver tu flujo de los próximos 30 días.'
              : !hasIncome
                ? 'Registra tu ingreso del mes en /ingresos para proyectar tu flujo.'
                : 'No hay eventos programados en los próximos 30 días.'}
          </p>
          {!hasPayday && (
            <Link href="/ajustes" className="text-xs font-semibold mt-2 inline-block" style={{ color: 'var(--primary)' }}>Ir a Ajustes →</Link>
          )}
        </div>
      ) : (
        <>
          {hasRisk && !muteRiskBanner && (
            <div className="flex items-center gap-2 mx-4 mb-3 px-3 py-2 rounded-xl" style={{ background: 'color-mix(in srgb, var(--coral) 10%, var(--surface))', border: '1.5px solid color-mix(in srgb, var(--coral) 25%, transparent)' }}>
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--coral-ink)' }} />
              <p className="text-xs font-semibold leading-snug" style={{ color: 'var(--coral-ink)' }}>
                {firstNeg
                  ? <>{fmtDay(firstNeg.date, firstNeg.daysUntil)}: {firstNeg.label} deja el saldo {formatCLP(Math.abs(firstNeg.runningBalance))} bajo cero. Cubre esa diferencia o mueve el cargo a después de tu próximo ingreso.</>
                  : 'Tu flujo proyectado queda en negativo en algún punto de estos 30 días.'}
              </p>
            </div>
          )}

          <div className="px-4 pb-1 space-y-0">
            {events.map((e, i) => {
              const Icon = ICONS[e.type]
              const isIncome = e.amount >= 0
              return (
                <div
                  key={`${e.type}-${e.label}-${e.date}-${i}`}
                  className="flex items-center gap-3 py-2.5"
                >
                  {e.domain !== undefined ? (
                    <ServiceLogo domain={e.domain ?? null} name={e.label} size={28} className="flex-shrink-0" />
                  ) : (
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: isIncome ? 'rgba(31,190,141,0.12)' : 'var(--surface-2)' }}>
                      <Icon className="w-3.5 h-3.5" style={{ color: isIncome ? 'var(--mint-ink)' : 'var(--ink-3)' }} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{e.label}</p>
                    <p className="text-[11px]" style={{ color: 'var(--ink-2)' }}>
                      {fmtDay(e.date, e.daysUntil)}{e.sublabel ? ` · ${e.sublabel}` : ''}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold tabular-nums" style={{ color: isIncome ? 'var(--mint-ink)' : 'var(--coral-ink)' }}>
                      {isIncome ? '+' : '−'}{formatCLP(Math.abs(e.amount))}
                    </p>
                    <p className="text-[11px] tabular-nums" style={{ color: e.runningBalance < 0 ? 'var(--coral-ink)' : 'var(--ink-2)' }}>
                      saldo {e.runningBalance < 0 ? '−' : ''}{formatCLP(Math.abs(e.runningBalance))}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {cardsWithoutDueDay.length > 0 && (
        <div className="flex items-start gap-2 mx-4 mb-4 mt-2 px-3 py-2.5 rounded-xl" style={{ background: 'var(--surface-2)' }}>
          <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" style={{ color: 'var(--ink-3)' }} />
          <p className="text-xs" style={{ color: 'var(--ink-3)' }}>
            {cardsWithoutDueDay.join(', ')} no {cardsWithoutDueDay.length === 1 ? 'tiene' : 'tienen'} día de pago configurado.{' '}
            <Link href="/metodos" className="font-semibold" style={{ color: 'var(--primary)' }}>Configurar →</Link>
          </p>
        </div>
      )}
    </div>
  )
}
