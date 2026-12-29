import { Check, Droplet, Home, Zap } from 'lucide-react'
import { formatCLP } from '@/lib/utils'

// Lo que ve quien arrienda, en miniatura y con datos inventados. Quieto a
// propósito: es una explicación, no una demo.
const ROWS = [
  { icon: Home, color: '#4D93FF', label: 'Arriendo', note: 'Recibido', done: true },
  { icon: Zap, color: '#F5A524', label: 'Luz', note: 'Recibido', done: true },
  { icon: Droplet, color: '#22B8CF', label: 'Agua', note: 'Falta el comprobante', done: false },
]

export default function ArriendoMuestra({ month }: { month: string }) {
  return (
    <div className="card p-4 lg:p-5 w-full min-w-0">
      <div className="hero-gradient rounded-2xl p-5" style={{ color: '#FFFFFF' }}>
        <p className="text-sm font-medium">Arriendo de {month}</p>
        <p className="text-4xl font-semibold tabular-nums mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{formatCLP(420000)}</p>
        <div className="flex gap-1.5 mt-4" aria-hidden>
          {ROWS.map(r => <span key={r.label} className="h-2 flex-1 rounded-full" style={{ background: r.done ? 'var(--gold-on-brand)' : 'rgba(255,255,255,0.24)' }} />)}
        </div>
        <p className="text-sm mt-2">2 de 3 comprobantes</p>
      </div>
      <ul className="mt-2">
        {ROWS.map(({ icon: Icon, color, label, note, done }) => (
          <li key={label} className="flex items-center gap-3 min-h-[60px] px-1">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))`, color }}><Icon className="w-[18px] h-[18px]" aria-hidden /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{label}</span>
              <span className="block text-sm" style={{ color: done ? 'var(--mint-ink)' : 'var(--ink-2)' }}>{note}</span>
            </span>
            {done && <Check className="w-5 h-5" strokeWidth={2.5} style={{ color: 'var(--mint-ink)' }} aria-hidden />}
          </li>
        ))}
      </ul>
      <p className="text-xs px-1 mt-2" style={{ color: 'var(--ink-2)' }}>Datos de ejemplo.</p>
    </div>
  )
}
