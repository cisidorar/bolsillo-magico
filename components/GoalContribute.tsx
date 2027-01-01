'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { useToast } from '@/components/ToastProvider'
import { addToTripGoal } from '@/app/actions/shared'

const fmtInput = (raw: string) => raw ? parseInt(raw).toLocaleString('es-CL') : ''

/** "Aportar" a una meta (parte en cuentas), con Deshacer. `children` va a la izquierda del botón. */
export default function GoalContribute({ goalId, name, children }: { goalId: string; name: string; children?: ReactNode }) {
  const router = useRouter()
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, startTransition] = useTransition()

  function contribute() {
    const amount = parseInt(draft || '0')
    if (!amount) { showToast('Ingresa un monto'); return }
    startTransition(async () => {
      const res = await addToTripGoal(goalId, amount)
      if (!res.ok) { showToast(res.error); return }
      setOpen(false); setDraft('')
      router.refresh()
      showToast(`Sumaste ${formatCLP(amount)} a ${name}`, {
        action: {
          label: 'Deshacer',
          onClick: async () => {
            const undo = await addToTripGoal(goalId, -amount)
            if (!undo.ok) showToast(undo.error)
            router.refresh()
          },
        },
      })
    })
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{children}</div>
        {!open && (
          <button onClick={() => { setOpen(true); setDraft('') }} aria-label={`Aportar a ${name}`}
            className="inline-flex items-center gap-1 min-h-[44px] pl-2 text-xs font-bold flex-shrink-0" style={{ color: 'var(--primary-text)' }}>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Aportar
          </button>
        )}
      </div>
      {open && (
        <form className="flex flex-wrap items-center gap-2 mt-2" onSubmit={e => { e.preventDefault(); contribute() }}>
          <div className="relative flex-1 min-w-[120px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold pointer-events-none" style={{ color: 'var(--ink-3)' }}>$</span>
            <input type="text" inputMode="numeric" autoFocus value={fmtInput(draft)} aria-label={`Monto a aportar a ${name}`}
              onChange={e => setDraft(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="0"
              className="w-full h-11 rounded-xl pl-7 pr-3 text-base lg:text-sm outline-none tabular-nums"
              style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--ink)' }} />
          </div>
          <button type="button" onClick={() => setOpen(false)} disabled={pending}
            className="h-11 px-2 text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Cancelar</button>
          <button type="submit" disabled={pending || !draft}
            className="h-11 px-4 rounded-xl text-sm font-bold disabled:opacity-50 flex items-center justify-center"
            style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
            {pending ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Guardando" /> : 'Sumar'}
          </button>
        </form>
      )}
    </div>
  )
}
