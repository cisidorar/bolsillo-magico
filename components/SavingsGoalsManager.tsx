'use client'

import { useState, useCallback } from 'react'
import { useBackdropClose } from '@/components/useBackdropClose'
import { SAVE_ERROR } from '@/lib/db-error'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Plus, X, PiggyBank, Trash2, Check, Loader2 } from 'lucide-react'
import { getNowChile } from '@/lib/utils'
import { buildGoalProgress, type GoalDeposit, type GoalMovement } from '@/lib/goal-progress'
import GoalCard from '@/components/GoalCard'

export interface SavingsGoalRow {
  id: string
  name: string
  target_amount: number
  /** Solo la parte en cuentas; los depósitos se suman aparte. */
  current_amount: number
  target_date: string | null
  icon: string | null
  color: string
}

interface Props {
  userId: string
  goals: SavingsGoalRow[]
  deposits?: GoalDeposit[]
  movements?: GoalMovement[]
}

const COLORS = ['#1FBE8D', '#2B7CF6', '#F59E0B', '#EF5B52', '#7C3AED', '#0D9488']

function fmtInput(raw: string): string {
  const n = raw.replace(/\D/g, '')
  if (!n) return ''
  return parseInt(n).toLocaleString('es-CL')
}

interface FormState {
  name: string
  targetAmount: string
  currentAmount: string
  targetDate: string
  color: string
}
const emptyForm: FormState = { name: '', targetAmount: '', currentAmount: '', targetDate: '', color: COLORS[0] }

/**
 * E3 — metas de ahorro con nombre y fecha. Desde ene 2027 cada meta suma sus
 * depósitos a plazo (term_deposits.goal_id) más current_amount, la parte en
 * cuentas, que se anota a mano.
 */
export default function SavingsGoalsManager({ userId, goals, deposits = [], movements = [] }: Props) {
  const supabase = createClient()
  const router = useRouter()

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const todayStr = getNowChile().dateStr

  function openAdd() {
    setForm(emptyForm); setEditingId(null); setError(''); setDeleteConfirm(false); setShowForm(true)
  }
  function openEdit(g: SavingsGoalRow) {
    setForm({
      name: g.name,
      targetAmount: String(g.target_amount),
      currentAmount: String(g.current_amount),
      targetDate: g.target_date ?? '',
      color: g.color,
    })
    setEditingId(g.id); setError(''); setDeleteConfirm(false); setShowForm(true)
  }
  function close() {
    setShowForm(false); setEditingId(null); setForm(emptyForm); setError(''); setDeleteConfirm(false)
  }
  // Hook llamado siempre — el backdrop es condicional (`{showForm && ...}`)
  // más abajo, pero el hook no puede serlo.
  const backdropClose = useBackdropClose(close)

  const save = useCallback(async () => {
    const name = form.name.trim()
    const targetAmount = parseInt(form.targetAmount.replace(/\D/g, '') || '0')
    const currentAmount = parseInt(form.currentAmount.replace(/\D/g, '') || '0')

    if (!name) { setError('Ponle un nombre a tu meta'); return }
    if (!targetAmount || targetAmount < 1) { setError('Ingresa el monto a juntar'); return }

    setSaving(true); setError('')
    const payload = {
      name, target_amount: targetAmount, current_amount: currentAmount,
      target_date: form.targetDate || null, color: form.color,
      updated_at: new Date().toISOString(),
    }

    if (editingId) {
      const { error: err } = await supabase.from('savings_goals').update(payload).eq('id', editingId).eq('user_id', userId)
      setSaving(false)
      if (err) { setError(SAVE_ERROR); return }
    } else {
      const { error: err } = await supabase.from('savings_goals')
        .insert({ ...payload, user_id: userId, icon: 'PiggyBank' })
      setSaving(false)
      if (err) { setError(SAVE_ERROR); return }
    }
    router.refresh(); close()
  }, [form, editingId, userId, supabase, router])

  async function deleteGoal() {
    if (!editingId) return
    setDeleting(true)
    await supabase.from('savings_goals').delete().eq('id', editingId).eq('user_id', userId)
    setDeleting(false)
    router.refresh(); close()
  }

  return (
    <div className="mb-5">
      <div className="flex items-center justify-between mb-3 px-0.5">
        <div className="flex items-center gap-2">
          <PiggyBank className="w-4 h-4" style={{ color: 'var(--mint)' }} />
          <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Metas de ahorro</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-1 text-xs font-bold" style={{ color: 'var(--primary)' }}>
          <Plus className="w-3.5 h-3.5" /> Nueva meta
        </button>
      </div>

      {goals.length === 0 ? (
        <button onClick={openAdd} className="card w-full flex items-center gap-3 px-4 py-4 text-left transition-colors hover:opacity-90">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(31,190,141,0.12)' }}>
            <PiggyBank className="w-5 h-5" style={{ color: 'var(--mint)' }} />
          </div>
          <div>
            <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>Crea tu primera meta</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-3)' }}>ej. "Notebook nuevo" — $900.000 para diciembre</p>
          </div>
        </button>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
          {goals.map(g => (
            <GoalCard key={g.id} goal={g} progress={buildGoalProgress(g, deposits, movements, todayStr)} today={todayStr} onEdit={() => openEdit(g)} />
          ))}
        </div>
      )}

      {/* ── Sheet ── */}
      {showForm && (
        <div className="fixed inset-0 z-[100] flex items-end lg:items-center justify-center bg-black/50" {...backdropClose}>
          <div className="w-full lg:max-w-md rounded-t-3xl lg:rounded-3xl max-h-[92vh] overflow-y-auto" style={{ background: 'var(--surface)' }} onClick={e => e.stopPropagation()}>
            <div className="w-10 h-1 rounded-full mx-auto mt-3 mb-1 lg:hidden" style={{ background: 'var(--border)' }} />
            <div className="flex items-center justify-between px-5 pt-3 pb-3 lg:px-6 border-b" style={{ borderColor: 'var(--border)' }}>
              <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>{editingId ? 'Editar meta' : 'Nueva meta de ahorro'}</h2>
              <button onClick={close} className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface-2)' }}>
                <X className="w-4 h-4" style={{ color: 'var(--ink-3)' }} />
              </button>
            </div>

            <div className="px-5 pt-4 pb-5 lg:px-6 flex flex-col gap-4">
              <div>
                <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--ink-3)' }}>Nombre</label>
                <input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  placeholder="ej: Notebook nuevo, Viaje, Fondo de emergencia" maxLength={50} autoFocus
                  className="sheet-input w-full rounded-xl px-4 py-2.5 text-sm outline-none transition-colors"
                  style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--ink)' }} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--ink-3)' }}>Meta</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold pointer-events-none" style={{ color: 'var(--ink-3)' }}>$</span>
                    <input type="text" inputMode="numeric" value={form.targetAmount ? fmtInput(form.targetAmount) : ''}
                      onChange={e => setForm(f => ({ ...f, targetAmount: e.target.value.replace(/\D/g, '') }))}
                      placeholder="0" className="sheet-input w-full rounded-xl pl-7 pr-4 py-2.5 text-sm outline-none transition-colors"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--ink)' }} />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--ink-3)' }}>En tus cuentas</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold pointer-events-none" style={{ color: 'var(--ink-3)' }}>$</span>
                    <input type="text" inputMode="numeric" value={form.currentAmount ? fmtInput(form.currentAmount) : ''}
                      onChange={e => setForm(f => ({ ...f, currentAmount: e.target.value.replace(/\D/g, '') }))}
                      placeholder="0" className="sheet-input w-full rounded-xl pl-7 pr-4 py-2.5 text-sm outline-none transition-colors"
                      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--ink)' }} />
                  </div>
                </div>
              </div>

              <p className="text-xs -mt-2" style={{ color: 'var(--ink-3)' }}>Los depósitos a plazo se suman solos: asígnalos a la meta al crear o editar cada uno.</p>

              <div>
                <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--ink-3)' }}>Fecha objetivo (opcional)</label>
                <input type="date" value={form.targetDate} min={todayStr}
                  onChange={e => setForm(f => ({ ...f, targetDate: e.target.value }))}
                  className="sheet-input w-full rounded-xl px-4 py-2.5 text-sm outline-none transition-colors"
                  style={{ background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--ink)' }} />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-2" style={{ color: 'var(--ink-3)' }}>Color</label>
                <div className="flex gap-2">
                  {COLORS.map(c => (
                    <button key={c} onClick={() => setForm(f => ({ ...f, color: c }))}
                      className="w-8 h-8 rounded-full flex-shrink-0 transition-transform"
                      style={{ background: c, transform: form.color === c ? 'scale(1.15)' : 'scale(1)', boxShadow: form.color === c ? `0 0 0 2px var(--surface), 0 0 0 4px ${c}` : 'none' }} />
                  ))}
                </div>
              </div>

              {error && <p className="text-xs text-red-500 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">{error}</p>}

              {deleteConfirm ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-center" style={{ color: 'var(--ink-2)' }}>¿Eliminar esta meta?</p>
                  <div className="flex gap-2">
                    <button onClick={() => setDeleteConfirm(false)} className="flex-1 py-2.5 border text-sm font-semibold rounded-xl transition-colors" style={{ borderColor: 'var(--border)', color: 'var(--ink-2)' }}>Cancelar</button>
                    <button onClick={deleteGoal} disabled={deleting} className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
                      {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4" /> Eliminar</>}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  {editingId && (
                    <button onClick={() => setDeleteConfirm(true)} className="p-2.5 border text-red-400 rounded-xl transition-colors" style={{ borderColor: 'var(--border)' }}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={close} className="flex-1 py-2.5 border text-sm font-semibold rounded-xl transition-colors" style={{ borderColor: 'var(--border)', color: 'var(--ink-2)' }}>Cancelar</button>
                  <button onClick={save} disabled={saving} className="flex-1 py-2.5 text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5" style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Check className="w-4 h-4" />{editingId ? 'Guardar' : 'Crear meta'}</>}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
