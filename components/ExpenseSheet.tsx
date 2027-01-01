'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useBackdropClose } from '@/components/useBackdropClose'
import { X, Delete, CalendarDays, ChevronDown, ChevronRight, Trash2, Check, FileText, SlidersHorizontal, CreditCard, Sparkles, Users } from 'lucide-react'
import SplitSheet, { type SplitTarget } from '@/components/SplitSheet'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { cn, formatCLP, isEmoji } from '@/lib/utils'
import { getCategoryIcon } from '@/lib/category-icons'
import { suggestCategory, recordCategoryRule, type CategorySuggestion } from '@/app/actions/suggest-category'
import { useToast } from '@/components/ToastProvider'
import { dropReceipt } from '@/components/Moments'
import { saveSharedExpense } from '@/app/actions/shared'
import { TRIP_CATEGORIES, guessTripCategory, type TripCategory } from '@/lib/shared-split'
import type { Category, PaymentMethod, ExpenseWithRelations } from '@/types'

interface Props {
  categories?: Category[]
  paymentMethods?: PaymentMethod[]
  isOpen?: boolean
  onClose?: () => void
  fetchData?: boolean
  editExpense?: ExpenseWithRelations | null
}

function CatChip({ c, selected, onSelect }: { c: Category; selected: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(c.id)}
      className={cn(
        'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition-all',
        selected ? 'cat-badge border-transparent font-semibold' : 'sheet-chip'
      )}
      style={selected
        ? { '--cat-bg': c.bg_color, '--cat-color': c.color } as React.CSSProperties
        : undefined
      }
    >
      {isEmoji(c.icon)
        ? <span className="text-base">{c.icon}</span>
        : (() => { const Icon = getCategoryIcon(c.icon); return <Icon className="w-4 h-4" style={{ color: selected ? c.color : undefined }} /> })()
      }
      {c.name}
    </button>
  )
}

export default function ExpenseSheet({
  categories: initCats = [],
  paymentMethods: initPMs = [],
  isOpen: externalOpen,
  onClose,
  fetchData,
  editExpense,
}: Props) {
  const router = useRouter()
  const supabase = createClient()
  const { showToast } = useToast()

  const [internalOpen, setInternalOpen] = useState(false)
  const isOpen = externalOpen !== undefined ? externalOpen : internalOpen

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], [])
  const yesterdayStr = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toISOString().split('T')[0] }, [])
  const dayBeforeStr = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - 2); return d.toISOString().split('T')[0] }, [])

  const [amount, setAmount]   = useState('')
  const [catId, setCatId]     = useState<string | null>(null)
  const [pmId, setPmId]       = useState<string | null>(null)
  const [dateStr, setDateStr] = useState(todayStr)
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [calOpen, setCalOpen]       = useState(false)
  const [calViewYear, setCalViewYear]   = useState(() => new Date().getFullYear())
  const [calViewMonth, setCalViewMonth] = useState(() => new Date().getMonth())
  const [desc, setDesc]       = useState('')
  const [saving, setSaving]       = useState(false)
  const [error, setError]         = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [deleting, setDeleting]   = useState(false)

  const [cats, setCats]         = useState<Category[]>(initCats)
  const [pms, setPMs]           = useState<PaymentMethod[]>(initPMs)
  const [topCatIds, setTopCatIds] = useState<string[]>([])
  const [catsExpanded, setCatsExpanded] = useState(false)
  const [catPickerOpen, setCatPickerOpen] = useState(false)
  const [pmPickerOpen, setPmPickerOpen] = useState(false)

  // Sugerencia de categoría
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null)
  const [autoSelectedByAI, setAutoSelectedByAI] = useState(false)
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Indica si el usuario eligió el método manualmente (evita que el autoselect sobreescriba)
  const pmUserPicked = useRef(false)

  const isEditing = !!editExpense

  // Fase 3 compartidos: "¿Es de un viaje?" — el gasto se registra en el viaje
  // (todos los miembros, modo de reparto del grupo) y en tu historial queda solo tu parte.
  const [trips, setTrips] = useState<{ id: string; name: string; split_mode: string; split_error: string | null; start_date: string | null; end_date: string | null }[]>([])
  const [tripId, setTripId] = useState<string | null>(null)
  const [tripCat, setTripCat] = useState<TripCategory>('otros')
  const [tripOpen, setTripOpen] = useState(false)

  // Por cobrar (nov 2026): "pagué por otros y me van a transferir". En un gasto
  // nuevo se marca antes de guardar y al guardar se abre el reparto; en uno ya
  // guardado se abre desde el bloque "Dividir con otros".
  const [splitAfterSave, setSplitAfterSave] = useState(false)
  const [splitTarget, setSplitTarget] = useState<SplitTarget | null>(null)

  // Pre-fill when editing
  useEffect(() => {
    if (isOpen && editExpense) {
      setAmount(String(editExpense.amount))
      setCatId(editExpense.category_id)
      setPmId(editExpense.payment_method_id)
      setDateStr(editExpense.date)
      setDesc(editExpense.description ?? '')
      setError('')
    }
  }, [isOpen, editExpense, todayStr, yesterdayStr, dayBeforeStr])

  // Fetch data when opening (FAB mode or edit mode)
  // RLS filtra automáticamente por usuario autenticado — no necesita eq('user_id')
  useEffect(() => {
    if ((fetchData || isEditing) && isOpen) {
      supabase.from('categories').select('*').order('sort_order')
        .then(({ data }) => data && setCats(data))
      supabase.from('payment_methods').select('*').order('sort_order')
        .then(({ data }) => {
          if (data) {
            setPMs(data)
            if (!editExpense) {
              const def = data.find((p: PaymentMethod) => p.is_default)
              if (def) setPmId(def.id)
            }
          }
        })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, fetchData, isEditing])

  // Viajes abiertos en los que participo (solo al crear un gasto nuevo)
  useEffect(() => {
    if (!isOpen || isEditing) return
    let cancelled = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data: mem } = await supabase.from('shared_group_members')
        .select('group_id').eq('user_id', user.id).eq('status', 'accepted')
      const ids = (mem ?? []).map(m => m.group_id as string)
      if (!ids.length) { if (!cancelled) setTrips([]); return }
      const { data: gs } = await supabase.from('shared_groups')
        .select('id, name, split_mode, split_error, start_date, end_date').in('id', ids).is('closed_at', null)
      if (cancelled) return
      // El viaje está "vivo" desde que lo creas hasta 7 días después de la vuelta (por
      // cargos que llegan tarde). Antes de la salida solo se ve un enlace discreto
      // ("Asignar a un viaje") para pasajes y alojamiento; durante el viaje el gasto
      // parte asignado. Fuera de ese período no aparece nada: un gasto ya registrado
      // se pasa al viaje desde su detalle en Historial.
      const d = new Date()
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const lateLimit = (end: string) => {
        const e = new Date(end + 'T12:00:00'); e.setDate(e.getDate() + 7)
        return `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`
      }
      const list = ((gs ?? []) as typeof trips)
        .filter(t => lateLimit(t.end_date ?? t.start_date ?? today) >= today)
      setTrips(list)
      // Si hoy estás entre la salida y la vuelta, el gasto parte asignado a ese viaje.
      const ongoing = list.filter(t => t.start_date && t.start_date <= today && (t.end_date ?? t.start_date) >= today)
      setTripId(ongoing.length === 1 ? ongoing[0].id : null)
      setTripOpen(ongoing.length > 0)
    })()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEditing])

  // Categoría del viaje según la descripción (mientras no la elijas a mano)
  const tripCatTouched = useRef(false)
  useEffect(() => {
    if (!tripId || tripCatTouched.current) return
    const g = guessTripCategory(desc)
    if (g) setTripCat(g)
  }, [desc, tripId])

  // Calcular las 3 categorías más usadas en los últimos 30 días
  useEffect(() => {
    if (!isOpen || isEditing) return
    const since = new Date()
    since.setDate(since.getDate() - 30)
    supabase
      .from('expenses')
      .select('category_id')
      .gte('date', since.toISOString().split('T')[0])
      .not('category_id', 'is', null)
      .then(({ data }) => {
        if (!data?.length) return
        const freq: Record<string, number> = {}
        for (const e of data) {
          if (e.category_id) freq[e.category_id] = (freq[e.category_id] ?? 0) + 1
        }
        const top = Object.entries(freq)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([id]) => id)
        setTopCatIds(top)
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEditing])

  // Preselect default PM para nuevos gastos — solo si el usuario NO eligió manualmente
  useEffect(() => {
    if (!isEditing && !pmUserPicked.current && pms.length) {
      const def = pms.find(p => p.is_default)
      if (def) setPmId(def.id)
      // Si no hay default → queda null (Efectivo)
    }
  }, [pms, isEditing])

  // Sugerencia de categoría basada en descripción (debounced 500ms)
  useEffect(() => {
    if (isEditing) return
    if (suggestTimer.current) clearTimeout(suggestTimer.current)

    if (desc.trim().length < 2) {
      setSuggestion(null)
      return
    }

    suggestTimer.current = setTimeout(async () => {
      const result = await suggestCategory(desc)
      if (result) {
        setSuggestion(result)
        // Auto-select solo si el usuario no ha elegido categoría todavía
        if (!catId) {
          setCatId(result.categoryId)
          setAutoSelectedByAI(true)
        }
      } else {
        setSuggestion(null)
      }
    }, 500)

    return () => {
      if (suggestTimer.current) clearTimeout(suggestTimer.current)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desc, isEditing])

  const close = useCallback(() => {
    setAmount(''); setCatId(null); setPmId(null); setDateStr(todayStr); setShowDatePicker(false)
    setDesc(''); setError(''); setCatsExpanded(false); setDeleteConfirm(false); setCatPickerOpen(false); setPmPickerOpen(false)
    setSuggestion(null); setAutoSelectedByAI(false)
    setSplitAfterSave(false); setSplitTarget(null)
    setCalOpen(false); setCalViewYear(new Date().getFullYear()); setCalViewMonth(new Date().getMonth())
    pmUserPicked.current = false
    if (onClose) onClose()
    else setInternalOpen(false)
  }, [onClose, todayStr])

  // Evita perder datos ingresados si el usuario toca fuera del sheet o presiona
  // Escape por error. En modo edición, compara contra los valores originales.
  const hasUnsavedChanges = isEditing && editExpense
    ? (
        amount !== String(editExpense.amount) ||
        catId !== editExpense.category_id ||
        pmId !== editExpense.payment_method_id ||
        desc !== (editExpense.description ?? '') ||
        dateStr !== editExpense.date
      )
    : (amount.trim() !== '' || desc.trim() !== '' || catId !== null)

  const requestClose = useCallback(() => {
    if (hasUnsavedChanges && !window.confirm('Tienes cambios sin guardar. ¿Descartarlos?')) return
    close()
  }, [hasUnsavedChanges, close])
  // Un solo hook para los dos backdrops del sheet (hay dos `return` con su
  // propio div fixed inset-0 más abajo) — llamarlo inline en cada JSX
  // arriesgaría orden de hooks distinto entre renders según qué return se
  // tome; acá se llama una sola vez, siempre, y se reusa el resultado.
  const backdropClose = useBackdropClose(requestClose)

  // Cerrar con Escape (sin perder datos por accidente)
  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') requestClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isOpen, requestClose])

  async function handleDelete() {
    if (!editExpense) return
    setDeleting(true)
    const snapshot = editExpense
    const { error: err } = await supabase.from('expenses').delete().eq('id', snapshot.id)
    setDeleting(false)
    if (err) { setError('Error al eliminar. Intenta de nuevo.'); return }
    router.refresh()
    close()
    showToast('Gasto eliminado', {
      action: {
        label: 'Deshacer',
        onClick: async () => {
          const { error: undoErr } = await supabase.from('expenses').insert({
            user_id: snapshot.user_id,
            amount: snapshot.amount,
            category_id: snapshot.category_id,
            payment_method_id: snapshot.payment_method_id,
            recurring_expense_id: snapshot.recurring_expense_id,
            description: snapshot.description,
            date: snapshot.date,
            tags: snapshot.tags,
          })
          if (!undoErr) {
            router.refresh()
            showToast('Gasto restaurado')
          }
        },
      },
    })
  }

  function numpad(key: string) {
    setError('')
    if (key === 'del') { setAmount(a => a.slice(0, -1)); return }
    if (amount.length >= 9) return
    setAmount(a => a + key)
  }

  const displayAmount = amount ? formatCLP(parseInt(amount) || 0) : '$0'

  const quickDates = [
    { label: 'Anteayer', value: dayBeforeStr },
    { label: 'Ayer',     value: yesterdayStr },
    { label: 'Hoy',      value: todayStr },
  ]
  const isQuickDate = quickDates.some(q => q.value === dateStr)

  async function save() {
    if (!amount || parseInt(amount) === 0) { setError('Ingresa un monto'); return }
    if (!catId && !tripId) { setError('Elige una categoría'); return }

    setSaving(true); setError('')

    if (tripId && !isEditing) {
      const trip = trips.find(t => t.id === tripId)
      const { data: { user: u } } = await supabase.auth.getUser()
      if (!trip || !u) { setSaving(false); setError('No se pudo identificar el viaje.'); return }
      const res = await saveSharedExpense({
        id: null, groupId: tripId, tripCategory: tripCat,
        description: desc.trim() || trip.name, date: dateStr, amount: parseInt(amount), paidBy: u.id,
        paymentMethodId: pmId,
        splitKind: trip.split_mode === 'income' && !trip.split_error ? 'group' : 'equal',
        participants: null, exact: null,
      })
      setSaving(false)
      if (!res.ok) { setError(res.error); return }
      router.refresh()
      close()
      dropReceipt(desc.trim() || trip.name, parseInt(amount))
      showToast(`Gasto del viaje «${trip.name}» guardado`)
      return
    }

    if (isEditing && editExpense) {
      const { error: err } = await supabase
        .from('expenses')
        .update({
          amount: parseInt(amount),
          category_id: catId,
          payment_method_id: pmId,
          description: desc || null,
          date: dateStr,
        })
        .eq('id', editExpense.id)

      setSaving(false)
      if (err) { setError('Error al guardar. Intenta de nuevo.'); return }
      router.refresh()
      close()
      showToast('Cambios guardados')
      return
    } else {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setSaving(false); setError('Sesión expirada. Recarga la página.'); return }

      const { data: inserted, error: err } = await supabase.from('expenses').insert({
        user_id: user.id,
        amount: parseInt(amount),
        category_id: catId,
        payment_method_id: pmId,
        description: desc || null,
        date: dateStr,
      }).select('id').single()

      setSaving(false)
      if (err) { setError('Error al guardar. Intenta de nuevo.'); return }

      // Aprender de esta categorización para sugerencias futuras
      if (desc && catId) {
        recordCategoryRule(desc, catId, 'manual').catch(() => {})
      }

      dropReceipt(desc.trim() || cats.find(c => c.id === catId)?.name || 'Gasto', parseInt(amount))

      // "Pagué por otros": el gasto ya quedó guardado completo; ahora el reparto.
      if (splitAfterSave && inserted) {
        const pm = pms.find(p => p.id === pmId) ?? null
        setSplitTarget({ id: inserted.id as string, total: parseInt(amount), description: desc || null, date: dateStr, paymentMethod: pm })
        return
      }
    }

    const savedAmount = formatCLP(parseInt(amount))
    router.refresh()
    close()
    showToast(`Gasto guardado — ${savedAmount}`)
  }

  if (!isOpen) return null

  if (splitTarget) {
    return (
      <SplitSheet
        target={splitTarget}
        // Cerrar sin guardar el reparto: el gasto ya existe (completo), así que
        // se cierra todo igual — se puede dividir después desde "Editar gasto".
        onClose={() => { router.refresh(); close() }}
        onDone={msg => { router.refresh(); close(); showToast(msg) }}
      />
    )
  }

  // Bloque "Dividir con otros" (editar) / toggle "Pagué por otros" (nuevo)
  const editCardExtra = editExpense?.card_extra ?? 0
  const splitBlock = isEditing && editExpense && !editExpense.shared_expense_id ? (
    <button
      type="button"
      onClick={() => setSplitTarget({
        id: editExpense.id,
        total: editExpense.amount + editCardExtra,
        description: editExpense.description,
        date: editExpense.date,
        paymentMethod: pms.find(p => p.id === editExpense.payment_method_id) ?? editExpense.payment_method ?? null,
      })}
      className="w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition-opacity hover:opacity-80"
      style={{ background: 'var(--surface-2)' }}
    >
      <Users className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--primary)' }} />
      <span className="flex-1 min-w-0">
        {editCardExtra > 0 ? (
          <>
            <span className="block text-sm font-semibold text-gray-800">Pagaste por otros · te deben {formatCLP(editCardExtra)}</span>
            <span className="block text-[11px] text-gray-400">El monto de arriba es tu parte. La tarjeta cobró {formatCLP(editExpense.amount + editCardExtra)}.</span>
          </>
        ) : (
          <>
            <span className="block text-sm font-semibold text-gray-800">Dividir con otros</span>
            <span className="block text-[11px] text-gray-400">¿Pagaste por amigos que te van a transferir?</span>
          </>
        )}
      </span>
      <ChevronRight className="w-4 h-4 flex-shrink-0 text-gray-300" />
    </button>
  ) : null

  const splitToggle = !isEditing && !tripId ? (
    <button
      type="button"
      onClick={() => setSplitAfterSave(v => !v)}
      aria-pressed={splitAfterSave}
      className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all', splitAfterSave ? 'sheet-chip-active' : 'sheet-chip')}
    >
      <Users className="w-3.5 h-3.5" />
      {splitAfterSave ? 'Pagué por otros · al guardar lo divides' : 'Pagué por otros'}
    </button>
  ) : null

  // ─── Shared sub-components ────────────────────────────────────────────────
  const tripPicker = !isEditing && trips.length > 0 && !tripOpen ? (
    <button type="button" onClick={() => { setTripOpen(true); if (!tripId && trips.length === 1) setTripId(trips[0].id) }}
      className="text-xs font-semibold text-left" style={{ color: 'var(--primary)' }}>
      + Asignar a un viaje
    </button>
  ) : !isEditing && trips.length > 0 ? (
    <div>
      <p className="text-xs font-semibold text-gray-500 mb-2">¿Es de un viaje?</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => { setTripId(null); setTripOpen(false) }} aria-pressed={tripId === null}
          className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', tripId === null ? 'sheet-chip-active' : 'sheet-chip')}>No</button>
        {trips.map(t => (
          <button key={t.id} type="button" onClick={() => setTripId(t.id)} aria-pressed={tripId === t.id}
            className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', tripId === t.id ? 'sheet-chip-active' : 'sheet-chip')}>{t.name}</button>
        ))}
      </div>
      {tripId && (
        <>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {TRIP_CATEGORIES.map(c => (
              <button key={c.key} type="button" onClick={() => { tripCatTouched.current = true; setTripCat(c.key) }} aria-pressed={tripCat === c.key}
                className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', tripCat === c.key ? 'sheet-chip-active' : 'sheet-chip')}>{c.label}</button>
            ))}
          </div>
          <p className="text-[11px] text-gray-400 mt-2">Se reparte entre todos los del viaje y en tus gastos queda solo tu parte (fuera de tu presupuesto del mes).</p>
        </>
      )}
    </div>
  ) : null

  const methodChips = (
    <div className="flex flex-wrap gap-1.5">
      <button
        onClick={() => { pmUserPicked.current = true; setPmId(null) }}
        className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
          pmId === null ? 'sheet-chip-active' : 'sheet-chip')}
      >Efectivo</button>
      {pms.map(pm => (
        <button key={pm.id}
          onClick={() => { pmUserPicked.current = true; setPmId(pm.id) }}
          className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
            pmId === pm.id ? 'sheet-chip-active' : 'sheet-chip')}
        >{pm.name}</button>
      ))}
    </div>
  )

  // selectCat must be defined before catChips (which is used in both edit and new modes)
  const selectCat = (id: string) => { setCatId(id); setError(''); setAutoSelectedByAI(false) }

  // Mini-calendar helpers
  const nowObj     = new Date()
  const calDaysInMonth = new Date(calViewYear, calViewMonth + 1, 0).getDate()
  const calOffset      = (new Date(calViewYear, calViewMonth, 1).getDay() + 6) % 7 // Mon=0
  const calAtMaxMonth  = calViewYear === nowObj.getFullYear() && calViewMonth === nowObj.getMonth()

  function navCalMonth(delta: number) {
    let m = calViewMonth + delta, y = calViewYear
    if (m < 0)  { m = 11; y-- }
    if (m > 11) { m = 0;  y++ }
    setCalViewMonth(m); setCalViewYear(y)
  }

  function pickCalDate(day: number) {
    const d = `${calViewYear}-${String(calViewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    setDateStr(d)
    setCalOpen(false)
  }

  const CAL_DAYS = ['Lu','Ma','Mi','Ju','Vi','Sá','Do']
  const MONTHS_ES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']

  const selectedDateLabel = !isQuickDate
    ? (() => {
        try {
          const d = new Date(dateStr + 'T12:00:00')
          const s = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
          return s.charAt(0).toUpperCase() + s.slice(1)
        } catch { return dateStr }
      })()
    : null

  // Mini-calendar JSX (shared, used inside popovers)
  const calendarPopover = calOpen ? (
    <div className="absolute bottom-full right-0 mb-1 z-50 border border-gray-200 rounded-xl overflow-hidden bg-white shadow-lg w-[280px]">
      {/* Month nav */}
      <div className="flex items-center justify-between px-2 py-1.5 border-b border-gray-100 bg-gray-50">
        <button
          onClick={() => navCalMonth(-1)}
          aria-label="Mes anterior"
          className="w-9 h-9 flex items-center justify-center rounded text-gray-500 hover:bg-gray-200 transition-colors"
        >
          <ChevronDown className="w-3 h-3 rotate-90" />
        </button>
        <span className="text-[11px] font-semibold text-gray-700 capitalize">
          {MONTHS_ES[calViewMonth]} {calViewYear}
        </span>
        <button
          onClick={() => navCalMonth(1)}
          disabled={calAtMaxMonth}
          aria-label="Mes siguiente"
          className={cn('w-9 h-9 flex items-center justify-center rounded transition-colors', calAtMaxMonth ? 'text-gray-300 cursor-default' : 'text-gray-500 hover:bg-gray-200')}
        >
          <ChevronDown className="w-3 h-3 -rotate-90" />
        </button>
      </div>
      {/* Grid */}
      <div className="p-1.5">
        <div className="grid grid-cols-7 mb-0.5">
          {CAL_DAYS.map(d => (
            <div key={d} className="text-center text-[9px] font-bold text-gray-400 py-0.5">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px">
          {Array.from({ length: calOffset }).map((_, i) => <div key={`e-${i}`} />)}
          {Array.from({ length: calDaysInMonth }, (_, i) => i + 1).map(day => {
            const dStr = `${calViewYear}-${String(calViewMonth + 1).padStart(2,'0')}-${String(day).padStart(2,'0')}`
            const isFuture   = dStr > todayStr
            const isToday    = dStr === todayStr
            const isSelected = dStr === dateStr
            return (
              <button
                key={day}
                disabled={isFuture}
                onClick={() => pickCalDate(day)}
                className={cn(
                  'w-full aspect-square min-h-[38px] flex items-center justify-center rounded-full text-[11px] font-medium transition-colors',
                  isSelected ? 'font-bold' :
                  isToday    ? 'bg-brand-50 text-brand-700 font-bold' :
                  isFuture   ? 'text-gray-300 cursor-default' :
                  'text-gray-700 hover:bg-gray-100'
                )}
                style={isSelected ? { backgroundColor: 'var(--primary)', color: 'var(--primary-ink)' } : undefined}
              >
                {day}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  ) : null

  const dateChips = (
    <div className="space-y-2">
      {/* Quick chips + Más antiguo */}
      <div className="flex flex-wrap gap-1.5">
        {quickDates.map(d => (
          <button key={d.value}
            onClick={() => { setDateStr(d.value); setCalOpen(false) }}
            className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
              dateStr === d.value && isQuickDate ? 'sheet-chip-active' : 'sheet-chip')}
          >{d.label}</button>
        ))}
        {/* Más antiguo — anchor for popover */}
        <div className="relative">
          <button
            onClick={() => {
              setCalOpen(v => !v)
              if (!calOpen) { setCalViewYear(nowObj.getFullYear()); setCalViewMonth(nowObj.getMonth()) }
            }}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all',
              calOpen || !isQuickDate ? 'sheet-chip-active' : 'sheet-chip'
            )}
          >
            <CalendarDays className="w-3 h-3" />
            Más antiguo
          </button>
          {calendarPopover}
        </div>
      </div>

      {/* Selected non-quick date pill */}
      {!isQuickDate && selectedDateLabel && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-brand-50 border border-brand-200 w-fit">
          <CalendarDays className="w-3 h-3 text-brand-600 flex-shrink-0" />
          <span className="text-xs font-semibold text-brand-800 leading-tight">{selectedDateLabel}</span>
          <button
            onClick={() => { setDateStr(todayStr); setCalOpen(false) }}
            className="text-brand-400 hover:text-brand-700 transition-colors ml-0.5"
            aria-label="Borrar fecha"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  )

  // Mobile date chips: only "Hoy" + calendar button (compact, single row)
  const mobileDateChips = (
    <div className="flex gap-1.5">
      <button
        onClick={() => { setDateStr(todayStr); setCalOpen(false) }}
        className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
          dateStr === todayStr ? 'sheet-chip-active' : 'sheet-chip'
        )}
      >Hoy</button>
      <div className="relative">
        <button
          onClick={() => { setCalOpen(v => !v); if (!calOpen) { setCalViewYear(nowObj.getFullYear()); setCalViewMonth(nowObj.getMonth()) } }}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all',
            calOpen || dateStr !== todayStr ? 'sheet-chip-active' : 'sheet-chip'
          )}
        >
          <CalendarDays className="w-3 h-3" />
          {dateStr !== todayStr
            ? (() => { try { return new Date(dateStr + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }) } catch { return 'Otro' } })()
            : 'Antiguo'}
        </button>
        {calendarPopover}
      </div>
    </div>
  )

  // Edit mode: solo muestra la fecha actual + botón calendario para cambiar
  const editDateChips = (
    <div className="relative">
      <div className="flex items-center gap-1.5 flex-wrap">
        {/* Fecha seleccionada como chip */}
        <button
          onClick={() => {
            setCalOpen(v => !v)
            if (!calOpen) { setCalViewYear(nowObj.getFullYear()); setCalViewMonth(nowObj.getMonth()) }
          }}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all',
            calOpen ? 'sheet-chip-active' : 'sheet-chip'
          )}
        >
          <CalendarDays className="w-3 h-3 flex-shrink-0" />
          {selectedDateLabel ?? (dateStr === todayStr ? 'Hoy' : dateStr)}
        </button>
      </div>
      {calendarPopover}
    </div>
  )

  // selectCat for mobile new mode — also closes picker and collapses
  const selectCatMobile = (id: string) => { selectCat(id); setCatPickerOpen(false); setCatsExpanded(false) }

  // Mobile category section — collapses to selected chip once a category is chosen
  const mobileCatSection = (() => {
    const selectedCat = cats.find(c => c.id === catId)

    // Collapsed: a category is selected and picker is not open
    if (selectedCat && !catPickerOpen) {
      return (
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border border-brand-600 bg-brand-50 text-brand-800 font-medium">
            {isEmoji(selectedCat.icon)
              ? <span className="text-base leading-none">{selectedCat.icon}</span>
              : (() => { const Icon = getCategoryIcon(selectedCat.icon); return <Icon className="w-4 h-4" style={{ color: selectedCat.color }} /> })()
            }
            {selectedCat.name}
          </div>
          <button
            type="button"
            onClick={() => setCatPickerOpen(true)}
            aria-label="Cambiar categoría"
            className="w-9 h-9 flex items-center justify-center rounded-full border border-gray-200 bg-gray-50 text-gray-400 hover:bg-gray-100 transition-colors"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      )
    }

    // Expanded: full category picker
    if (topCatIds.length === 0) {
      return (
        <div className="flex flex-wrap gap-2">
          {cats.map(c => <CatChip key={c.id} c={c} selected={catId === c.id} onSelect={selectCatMobile} />)}
        </div>
      )
    }
    const pinnedCats = topCatIds.map(id => cats.find(c => c.id === id)).filter(Boolean) as Category[]
    const otherCats  = cats.filter(c => !topCatIds.includes(c.id))
    return (
      <>
        <div className="flex flex-wrap gap-2">
          {pinnedCats.map(c => <CatChip key={c.id} c={c} selected={catId === c.id} onSelect={selectCatMobile} />)}
        </div>
        {otherCats.length > 0 && (
          <>
            {catsExpanded ? (
              <div className="flex flex-wrap gap-2 mt-2">
                {otherCats.map(c => (
                  <CatChip key={c.id} c={c} selected={catId === c.id}
                    onSelect={id => { selectCatMobile(id) }} />
                ))}
              </div>
            ) : (
              <button type="button" onClick={() => setCatsExpanded(true)}
                className="mt-2 flex items-center gap-1 text-xs font-semibold text-brand-500 hover:text-brand-700 transition-colors">
                <ChevronDown className="w-3.5 h-3.5" />
                Ver {otherCats.length} más
              </button>
            )}
          </>
        )}
      </>
    )
  })()

  const catChips = (() => {
    if (topCatIds.length === 0) {
      return (
        <div className="flex flex-wrap gap-2">
          {cats.map(c => <CatChip key={c.id} c={c} selected={catId === c.id} onSelect={selectCat} />)}
        </div>
      )
    }
    const pinnedCats = topCatIds.map(id => cats.find(c => c.id === id)).filter(Boolean) as Category[]
    const otherCats  = cats.filter(c => !topCatIds.includes(c.id))
    const selInOther = catId && otherCats.some(c => c.id === catId)
    return (
      <>
        <div className="flex flex-wrap gap-2">
          {pinnedCats.map(c => <CatChip key={c.id} c={c} selected={catId === c.id} onSelect={selectCat} />)}
          {!catsExpanded && selInOther && (() => {
            const selCat = otherCats.find(c => c.id === catId)
            return selCat ? <CatChip key={selCat.id} c={selCat} selected onSelect={() => {}} /> : null
          })()}
        </div>
        {otherCats.length > 0 && (
          <>
            {catsExpanded && (
              <div className="flex flex-wrap gap-2 mt-2">
                {otherCats.map(c => (
                  <CatChip key={c.id} c={c} selected={catId === c.id}
                    onSelect={id => { selectCat(id); setCatsExpanded(false) }} />
                ))}
              </div>
            )}
            {!catsExpanded && (
              <button type="button" onClick={() => setCatsExpanded(true)}
                className="mt-2 flex items-center gap-1 text-xs font-semibold text-brand-500 hover:text-brand-700 transition-colors">
                <ChevronDown className="w-3.5 h-3.5" />
                Ver {otherCats.length} más
              </button>
            )}
          </>
        )}
      </>
    )
  })()

  // ─── EDIT MODE ────────────────────────────────────────────────────────────
  if (isEditing) {
    const selectedCat = cats.find(c => c.id === catId)
    const selectedPm  = pms.find(p => p.id === pmId)

    const isCustom = dateStr !== todayStr && dateStr !== yesterdayStr

    const formattedDate = (() => {
      try {
        return new Date(dateStr + 'T12:00:00').toLocaleDateString('es-CL', {
          day: 'numeric', month: 'long', year: 'numeric',
        })
      } catch { return dateStr }
    })()

    // Botones de acción compartidos
    const editActions = deleteConfirm ? (
      <div className="space-y-2">
        <p className="text-sm text-center text-gray-500">¿Seguro que quieres eliminar este gasto?</p>
        <div className="flex gap-3">
          <button onClick={() => setDeleteConfirm(false)} className="flex-1 py-3 text-sm font-semibold text-gray-600 bg-gray-100 rounded-2xl hover:bg-gray-200 transition-colors">
            Cancelar
          </button>
          <button onClick={handleDelete} disabled={deleting} className="flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold text-white bg-red-500 rounded-2xl hover:bg-red-600 transition-colors disabled:opacity-60">
            <Trash2 className="w-4 h-4" />
            {deleting ? 'Eliminando...' : 'Sí, eliminar'}
          </button>
        </div>
      </div>
    ) : (
      <div className="flex gap-3">
        <button onClick={() => setDeleteConfirm(true)} className="logout-btn flex items-center gap-2 px-4 py-3 text-sm font-semibold text-red-500 border rounded-2xl transition-colors flex-shrink-0">
          <Trash2 className="w-4 h-4" />
          Eliminar
        </button>
        <button onClick={save} disabled={saving || deleting} className="flex-1 flex items-center justify-center gap-2 py-3 text-sm font-bold rounded-2xl disabled:opacity-60 transition-colors" style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-ink)' }}>
          {saving ? 'Guardando...' : <><Check className="w-4 h-4" /> Guardar cambios</>}
        </button>
      </div>
    )

    return (
      <div
        className="fixed inset-0 z-[100] flex items-end lg:items-center justify-center bg-black/50"
        {...backdropClose}
        role="dialog"
        aria-modal="true"
        aria-label="Editar gasto"
      >
        <div className="w-full lg:max-w-2xl bg-white rounded-t-3xl lg:rounded-3xl overflow-y-auto" style={{ maxHeight: '92dvh' }}>
          {/* Handle */}
          <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mt-3 mb-1 lg:hidden" />

          {/* Header */}
          <div className="flex items-center justify-between px-5 pt-3 pb-3 lg:px-6 border-b border-gray-100">
            <h2 className="text-base font-bold text-gray-900">Editar gasto</h2>
            <button onClick={requestClose} className="w-11 h-11 flex items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 transition-colors" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* ── DESKTOP layout ──────────────────────────────────────────── */}
          <div className="hidden lg:block px-6 pt-4 pb-5 space-y-4">
            {/* Descripción */}
            <div className="sheet-input flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 focus-within:border-brand-400 transition-colors">
              <FileText className="w-4 h-4 text-gray-300 flex-shrink-0" />
              <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Descripción (opcional)…" className="flex-1 text-sm text-gray-800 placeholder-gray-400 bg-transparent outline-none" />
            </div>
            {/* Monto */}
            <div>
              <div className={cn('sheet-input flex items-center gap-2 border rounded-2xl px-5 py-3 transition-colors focus-within:border-brand-400', error && !amount ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50')}>
                <span className="text-2xl font-bold text-gray-300">$</span>
                <input type="text" inputMode="numeric" value={amount ? parseInt(amount).toLocaleString('es-CL') : ''} onChange={e => { const raw = e.target.value.replace(/\./g, '').replace(/\D/g, ''); if (raw.length <= 9) { setAmount(raw); setError('') } }} placeholder="0" className="flex-1 text-3xl font-bold text-gray-900 bg-transparent outline-none min-w-0 tabular-nums" />
              </div>
              {error && !amount && <p className="text-xs text-red-500 mt-1">{error}</p>}
            </div>
            {tripPicker}
            {splitBlock}
            {/* Categoría */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-gray-500">Categoría</p>
                {!catPickerOpen && (
                  <button onClick={() => setCatPickerOpen(true)} className="text-xs font-semibold text-brand-600 hover:text-brand-800 transition-colors">
                    Cambiar
                  </button>
                )}
              </div>
              {catPickerOpen ? (
                <div>
                  <div className="max-h-40 overflow-y-auto">{catChips}</div>
                  <button onClick={() => setCatPickerOpen(false)} className="mt-2 text-xs font-semibold text-gray-400 hover:text-gray-600 transition-colors">
                    ↑ Colapsar
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(() => {
                    const selCat = cats.find(c => c.id === catId)
                    if (!selCat) return (
                      <button onClick={() => setCatPickerOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border border-dashed border-gray-300 text-gray-400 hover:border-brand-400 hover:text-brand-600 transition-colors">
                        + Elegir categoría
                      </button>
                    )
                    return (
                      <button
                        onClick={() => setCatPickerOpen(true)}
                        className="cat-badge flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border-transparent font-semibold"
                        style={{ '--cat-bg': selCat.bg_color, '--cat-color': selCat.color } as React.CSSProperties}
                      >
                        {isEmoji(selCat.icon)
                          ? <span>{selCat.icon}</span>
                          : (() => { const I = getCategoryIcon(selCat.icon); return <I className="w-3.5 h-3.5" style={{ color: selCat.color }} /> })()
                        }
                        {selCat.name}
                      </button>
                    )
                  })()}
                </div>
              )}
              {error && !catId && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
            </div>
            {/* Método + Fecha */}
            <div className="flex items-start gap-6">
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-2">Método</p>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => { pmUserPicked.current = true; setPmId(null) }} className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', pmId === null ? 'sheet-chip-active' : 'sheet-chip')}>Efectivo</button>
                  {pms.map(pm => (
                    <button key={pm.id} onClick={() => { pmUserPicked.current = true; setPmId(pm.id) }} className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', pmId === pm.id ? 'sheet-chip-active' : 'sheet-chip')}>{pm.name}</button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-2">Fecha</p>
                {editDateChips}
              </div>
            </div>
            {/* Acciones */}
            {editActions}
          </div>

          {/* ── MOBILE layout ───────────────────────────────────────────── */}
          <div className="lg:hidden px-5 pt-4 space-y-4" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 16px))' }}>
            {/* Monto */}
            <div>
              <div className={cn('sheet-input flex items-center gap-3 border rounded-2xl px-4 py-3 transition-colors focus-within:border-brand-400', error && !amount ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50')}>
                <span className="text-xl font-bold text-gray-300">$</span>
                <input type="text" inputMode="numeric" value={amount ? parseInt(amount).toLocaleString('es-CL') : ''} onChange={e => { const raw = e.target.value.replace(/\./g, '').replace(/\D/g, ''); if (raw.length <= 9) { setAmount(raw); setError('') } }} placeholder="0" className="flex-1 text-2xl font-bold text-gray-900 bg-transparent outline-none min-w-0 tabular-nums" />
              </div>
              {error && !amount && <p className="text-xs text-red-500 mt-1">{error}</p>}
            </div>
            {tripPicker}
            {splitBlock}
            {/* Categoría */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-gray-500">Categoría</p>
                {!catPickerOpen && (
                  <button onClick={() => setCatPickerOpen(true)} className="text-xs font-semibold text-brand-600">Cambiar</button>
                )}
              </div>
              {catPickerOpen ? (
                <div>
                  <div className="max-h-36 overflow-y-auto">{catChips}</div>
                  <button onClick={() => setCatPickerOpen(false)} className="mt-2 text-xs font-semibold text-gray-400">↑ Colapsar</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(() => {
                    const selCat = cats.find(c => c.id === catId)
                    if (!selCat) return (
                      <button onClick={() => setCatPickerOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border border-dashed border-gray-300 text-gray-400">+ Elegir categoría</button>
                    )
                    return (
                      <button
                        onClick={() => setCatPickerOpen(true)}
                        className="cat-badge flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border-transparent font-semibold"
                        style={{ '--cat-bg': selCat.bg_color, '--cat-color': selCat.color } as React.CSSProperties}
                      >
                        {isEmoji(selCat.icon)
                          ? <span>{selCat.icon}</span>
                          : (() => { const I = getCategoryIcon(selCat.icon); return <I className="w-3.5 h-3.5" style={{ color: selCat.color }} /> })()
                        }
                        {selCat.name}
                      </button>
                    )
                  })()}
                </div>
              )}
              {error && !catId && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
            </div>
            {/* Método + Fecha */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-2">Método</p>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => { pmUserPicked.current = true; setPmId(null) }} className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', pmId === null ? 'sheet-chip-active' : 'sheet-chip')}>Efectivo</button>
                  {pms.map(pm => (
                    <button key={pm.id} onClick={() => { pmUserPicked.current = true; setPmId(pm.id) }} className={cn('px-3 py-1.5 rounded-full text-xs border transition-all', pmId === pm.id ? 'sheet-chip-active' : 'sheet-chip')}>{pm.name}</button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 mb-2">Fecha</p>
                {editDateChips}
              </div>
            </div>
            {/* Descripción */}
            <div className="sheet-input flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 focus-within:border-brand-400 transition-colors">
              <FileText className="w-4 h-4 text-gray-300 flex-shrink-0" />
              <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Descripción (opcional)..." className="flex-1 text-sm text-gray-800 placeholder-gray-400 bg-transparent outline-none" />
            </div>
            {/* Acciones */}
            {editActions}
          </div>
        </div>
      </div>
    )
  }

  const suggestionBadge = suggestion && (() => {
    const sugCat = cats.find(c => c.id === suggestion.categoryId)
    if (!sugCat) return null
    const isSame = suggestion.categoryId === catId
    const sourceLabel =
      suggestion.source === 'rule_exact'                      ? 'regla guardada' :
      suggestion.source === 'embedding' || suggestion.source === 'ai' ? 'IA' : 'historial'
    return isSame ? (
      <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
        <Sparkles className="w-2.5 h-2.5" />
        Sugerido por {sourceLabel}
      </span>
    ) : (
      <button
        type="button"
        onClick={() => { setCatId(suggestion.categoryId); setAutoSelectedByAI(true) }}
        className="flex items-center gap-1 text-[10px] font-semibold text-brand-600 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-full hover:bg-brand-100 transition-colors"
      >
        <Sparkles className="w-2.5 h-2.5" />
        Usar: {sugCat.name}
      </button>
    )
  })()

  // ─── NEW EXPENSE MODE ─────────────────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 z-[100] flex items-end lg:items-center justify-center bg-black/50"
      {...backdropClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nuevo gasto"
    >
      <div className="w-full lg:max-w-2xl bg-white rounded-t-3xl lg:rounded-3xl overflow-y-auto" style={{ maxHeight: '92dvh' }}>

        {/* Handle + header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-gray-100">
          <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto absolute left-1/2 -translate-x-1/2 top-3 lg:hidden" />
          <h2 className="text-base font-semibold text-gray-900 mt-2 lg:mt-0">Nuevo gasto</h2>
          <button onClick={requestClose} className="w-11 h-11 -mr-2 flex items-center justify-center text-gray-400 hover:text-gray-600" aria-label="Cerrar">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── DESKTOP layout ─────────────────────────────────────────── */}
        <div className="hidden lg:block px-6 pt-4 pb-5 space-y-4">

          {/* 1. Descripción */}
          <div className="flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 focus-within:border-brand-400 transition-colors">
            <FileText className="w-4 h-4 text-gray-300 flex-shrink-0" />
            <input
              autoFocus
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="Descripción (opcional) — Ej: Netflix, Almuerzo, Metro..."
              className="flex-1 text-sm text-gray-800 placeholder-gray-400 bg-transparent outline-none"
            />
          </div>

          {/* 2. Monto — protagonista */}
          <div>
            <div className={cn(
              'flex items-center gap-2 border rounded-2xl px-5 py-3 transition-colors focus-within:border-brand-400 focus-within:bg-white',
              error && !amount ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'
            )}>
              <span className="text-2xl font-bold text-gray-300">$</span>
              <input
                type="text"
                inputMode="numeric"
                value={amount ? parseInt(amount).toLocaleString('es-CL') : ''}
                onChange={e => {
                  const raw = e.target.value.replace(/\./g, '').replace(/\D/g, '')
                  if (raw.length <= 9) { setAmount(raw); setError('') }
                }}
                placeholder="0"
                className="flex-1 text-3xl font-bold text-gray-900 bg-transparent outline-none min-w-0 tabular-nums"
              />
            </div>
            {error && !amount && <p className="text-xs text-red-500 mt-1">{error}</p>}
          </div>

          {tripPicker && <div>{tripPicker}</div>}
          {/* 3. Categoría */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-gray-500">Categoría</p>
              {suggestionBadge}
            </div>
            {catChips}
            {error && !catId && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
          </div>

          {/* 4. Método + Fecha — misma fila, calendário como popover */}
          <div className="flex items-start gap-6">
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-2">Método</p>
              {methodChips}
            </div>
            <div>
              <p className="text-xs font-semibold text-gray-500 mb-2">Fecha</p>
              {dateChips}
            </div>
          </div>

          {splitToggle}

          {/* 5. Guardar */}
          <button
            onClick={save}
            disabled={saving}
            className="w-full py-3 font-semibold rounded-2xl transition-colors disabled:opacity-60 text-base"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-ink)' }}
          >
            {saving ? 'Guardando...' : splitAfterSave ? 'Guardar y dividir' : 'Guardar gasto'}
          </button>
        </div>

        {/* ── MOBILE layout (numpad) ──────────────────────────────────── */}
        <div className="lg:hidden">

          {/* Amount display */}
          <div className="text-center py-3 px-5 border-b border-gray-100">
            <p className={cn('text-4xl font-semibold transition-colors', error && !amount ? 'text-red-500' : 'text-gray-900')}>
              {displayAmount}
            </p>
            {error && !amount && <p className="text-xs text-red-500 mt-1">{error}</p>}
          </div>

          {/* Description — right after amount */}
          <div className="px-5 pt-3">
            <input
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="Descripción (opcional)..."
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-brand-400 transition-colors"
            />
          </div>

          {/* Categories — collapses after selection */}
          {tripPicker && <div className="px-5 pt-3">{tripPicker}</div>}
          <div className="px-5 pt-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-gray-400">Categoría</p>
              {suggestionBadge}
            </div>
            {mobileCatSection}
            {error && !catId && <p className="text-xs text-red-500 mt-1.5">{error}</p>}
          </div>

          {/* Payment + date */}
          <div className="px-5 pt-3 flex items-start gap-5">
            {/* Método — colapsable */}
            <div>
              <p className="text-xs font-medium text-gray-400 mb-2">Método</p>
              {pmPickerOpen ? (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => { pmUserPicked.current = true; setPmId(null); setPmPickerOpen(false) }}
                    className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
                      pmId === null ? 'border-brand-600 bg-brand-50 text-brand-800 font-medium' : 'border-gray-200 bg-gray-50 text-gray-600')}
                  >Efectivo</button>
                  {pms.map(pm => (
                    <button key={pm.id}
                      onClick={() => { pmUserPicked.current = true; setPmId(pm.id); setPmPickerOpen(false) }}
                      className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
                        pmId === pm.id ? 'border-brand-600 bg-brand-50 text-brand-800 font-medium' : 'border-gray-200 bg-gray-50 text-gray-600')}
                    >{pm.name}</button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="px-3 py-1.5 rounded-full text-xs border border-brand-600 bg-brand-50 text-brand-800 font-medium">
                    {pmId === null ? 'Efectivo' : (pms.find(p => p.id === pmId)?.name ?? 'Efectivo')}
                  </span>
                  <button
                    onClick={() => setPmPickerOpen(true)}
                    aria-label="Cambiar método de pago"
                    className="w-9 h-9 flex items-center justify-center rounded-full border border-gray-200 bg-gray-50 text-gray-400 hover:bg-gray-100 transition-colors"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
            {/* Fecha — solo Hoy + calendario */}
            <div>
              <p className="text-xs font-medium text-gray-400 mb-2">Fecha</p>
              {mobileDateChips}
            </div>
          </div>

          {splitToggle && <div className="px-5 pt-3">{splitToggle}</div>}

          {/* Numpad */}
          <div className="mt-2 border-t border-gray-100 grid grid-cols-3">
            {['1','2','3','4','5','6','7','8','9','000','0','del'].map(k => (
              <button key={k}
                onClick={() => k === 'del' ? numpad('del') : numpad(k)}
                className={cn('py-3 text-lg text-gray-800 font-medium active:bg-gray-100 transition-colors border-r border-b border-gray-100',
                  k === 'del' && 'text-gray-400')}
              >
                {k === 'del' ? <Delete className="w-5 h-5 mx-auto" /> : k}
              </button>
            ))}
          </div>

          {/* Save button */}
          <div className="px-5 pt-2" style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 16px))' }}>
            <button
              onClick={save}
              disabled={saving}
              className="w-full py-3.5 font-semibold rounded-2xl transition-colors disabled:opacity-60 text-base"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-ink)' }}
            >
              {saving ? 'Guardando...' : splitAfterSave ? 'Guardar y dividir' : 'Guardar gasto'}
            </button>
          </div>
        </div>

      </div>
    </div>
  )
}
