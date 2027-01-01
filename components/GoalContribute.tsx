'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { useToast } from '@/components/ToastProvider'
import { addToTripGoal } from '@/app/actions/shared'
import type { Suggestion } from '@/lib/pocket-level'

const fmtInput = (raw: string) => raw ? parseInt(raw).toLocaleString('es-CL') : ''

interface Props {
  goalId: string
  name: string
  children?: ReactNode
  /** Montos de un toque. Con ellos, el botón Aportar pasa a ser el principal (tarjeta de Ahorro). */
  suggestions?: Suggestion[]
  /** Qué pasaría con el monto escrito; va entre el campo y los montos. */
  preview?: ReactNode
  onDraft?: (amount: number) => void
  /** Mouse sobre un monto sin abrir el campo; 0 al salir. */
  onPeek?: (amount: number) => void
  onAdded?: (amount: number) => void
  onUndone?: () => void
}

/** "Aportar" a una meta (parte en cuentas), con Deshacer. `children` va a la izquierda del botón. */
export default function GoalContribute({ goalId, name, children, suggestions, preview, onDraft, onPeek, onAdded, onUndone }: Props) {
  const router = useRouter()
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [draft, setDraftRaw] = useState('')
  const [pending, startTransition] = useTransition()

  function setDraft(raw: string) { setDraftRaw(raw); onDraft?.(parseInt(raw || '0')) }
  function close() { setOpen(false); setDraft('') }

  function contribute() {
    const amount = parseInt(draft || '0')
    if (!amount) { showToast('Ingresa un monto'); return }
    startTransition(async () => {
      const res = await addToTripGoal(goalId, amount)
      if (!res.ok) { showToast(res.error); return }
      close()
      onAdded?.(amount)
      router.refresh()
      showToast(`Sumaste ${formatCLP(amount)} a ${name}`, {
        action: {
          label: 'Deshacer',
          onClick: async () => {
            const undo = await addToTripGoal(goalId, -amount)
            if (!undo.ok) showToast(undo.error); else onUndone?.()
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
            className={suggestions
              ? 'inline-flex items-center gap-1.5 h-11 px-5 rounded-xl text-sm font-bold flex-shrink-0 transition-transform active:scale-[.96] cta-primary'
              : 'inline-flex items-center gap-1 min-h-[44px] pl-2 text-xs font-bold flex-shrink-0'}
            style={suggestions ? undefined : { color: 'var(--primary-text)' }}>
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
          <button type="button" onClick={close} disabled={pending}
            className="h-11 px-2 text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>Cancelar</button>
          <button type="submit" disabled={pending || !draft}
            className="h-11 px-4 rounded-xl text-sm font-bold disabled:opacity-50 flex items-center justify-center"
            style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
            {pending ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Guardando" /> : 'Sumar'}
          </button>
        </form>
      )}
      {open && preview}
      {suggestions && suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3" role="group" aria-label={`Montos para ${name}`}>
          {suggestions.map(s => {
            const on = open && draft === String(s.amount)
            return (
              <button key={s.amount} type="button" aria-pressed={on} disabled={pending} onClick={() => { setOpen(true); setDraft(String(s.amount)) }}
                onPointerEnter={e => { if (!open && e.pointerType === 'mouse') onPeek?.(s.amount) }}
                onPointerLeave={e => { if (!open && e.pointerType === 'mouse') onPeek?.(0) }}
                className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold tabular-nums transition-[transform,background-color] active:scale-[.95] disabled:opacity-50"
                style={{ background: on ? 'var(--primary-soft)' : 'var(--surface-2)', color: on ? 'var(--primary-text)' : 'var(--ink)' }}>
                {s.label && <span className="font-medium" style={{ color: on ? 'var(--primary-text)' : 'var(--ink-2)' }}>{s.label} </span>}{s.label ? formatCLP(s.amount) : `+${formatCLP(s.amount)}`}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
