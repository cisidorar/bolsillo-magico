import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

/** Fila desplegable dentro de la tarjeta "Para revisar": medalla · título · resumen. */
export default function SignalRow({ badge, title, summary, open, children }: {
  badge: ReactNode; title: string; summary: string; open?: boolean; children: ReactNode
}) {
  return (
    <details className="group" open={open}>
      <summary className="flex items-center gap-3 py-2 px-2 -mx-2 min-h-[56px] rounded-xl cursor-pointer list-none transition-colors hover:bg-[var(--surface-2)] [&::-webkit-details-marker]:hidden">
        <span className="w-10 h-10 flex-shrink-0 flex items-center justify-center">{badge}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold" style={{ color: 'var(--ink)' }}>{title}</span>
          <span className="block text-xs mt-0.5" style={{ color: 'var(--ink-2)' }}>{summary}</span>
        </span>
        <ChevronRight className="w-4 h-4 flex-shrink-0 transition-transform duration-200 group-open:rotate-90" style={{ color: 'var(--ink-3)' }} aria-hidden />
      </summary>
      <div className="pt-2 pb-4">{children}</div>
    </details>
  )
}

export function SignalIcon({ children }: { children: ReactNode }) {
  return (
    <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>
      {children}
    </span>
  )
}
