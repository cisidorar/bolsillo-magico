'use client'

import { stamp } from '@/components/Moments'
import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useBackdropClose } from '@/components/useBackdropClose'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Check, X, RefreshCw, Pause, Play, CreditCard, ChevronRight, Lock, Info, Sparkles, ArrowUp, ArrowDown } from 'lucide-react'
import { cn, formatCLP, isEmoji, getNowChile } from '@/lib/utils'
import { getCategoryIcon } from '@/lib/category-icons'
import { detectDomain } from '@/lib/services'
import { suggestCategory, type CategorySuggestion } from '@/app/actions/suggest-category'
import { annualizedCost, totalPaid, detectPriceChange, type AuditExpense } from '@/lib/recurring-audit'
import { intervalDueDate, projectedIntervalDate } from '@/lib/recurring-due'
import ServiceLogo from './ServiceLogo'
import type { RecurringExpense, Category, PaymentMethod } from '@/types'

function fmtNum(raw: string): string {
  if (!raw) return ''
  return raw.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

const MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

interface Props {
  items: RecurringExpense[]
  categories: Category[]
  paymentMethods: PaymentMethod[]
  userId: string
  /** E6: historial de gastos por recurrente (id → gastos), para costo anualizado / total pagado / alza de precio. */
  expensesByItem?: Record<string, AuditExpense[]>
}

type Form = {
  name: string
  amount: string
  billing_day: string
  billing_month: string  // '' = mensual, '1'-'12' = anual
  ddmm: string           // input visual anual: "dd/mm"
  interval_months: string // '1' = mensual, 'N' = cada N meses (solo si !cuotas && !anual)
  category_id: string
  payment_method_id: string
  auto_register: boolean
  is_active: boolean
  cuotas: boolean
  anual: boolean
  totalAmount: string
  numCuotas: string
  pastCuotas: string   // cuotas ya cobradas antes de hoy (para backfill)
}

const DEFAULT: Form = {
  name: '', amount: '', billing_day: '', billing_month: '', ddmm: '', interval_months: '1',
  category_id: '', payment_method_id: '',
  auto_register: false, is_active: true,
  cuotas: false, anual: false, totalAmount: '', numCuotas: '3', pastCuotas: '0',
}

/** Opciones de cadencia para recurrentes que no son cuotas ni anuales. */
const INTERVAL_OPTIONS: { value: string; label: string }[] = [
  { value: '1', label: 'Mensual' },
  { value: '2', label: 'Cada 2 meses' },
  { value: '3', label: 'Cada 3 meses' },
  { value: '4', label: 'Cada 4 meses' },
  { value: '6', label: 'Cada 6 meses' },
]

function nextBillingDate(billingDay: number, billingMonth?: number | null, from?: Date): Date {
  const now = from ?? new Date()
  if (billingMonth) {
    const y    = now.getFullYear()
    const last = new Date(y, billingMonth, 0).getDate()
    const cand = new Date(y, billingMonth - 1, Math.min(billingDay, last))
    if (cand >= now) return cand
    const last2 = new Date(y + 1, billingMonth, 0).getDate()
    return new Date(y + 1, billingMonth - 1, Math.min(billingDay, last2))
  }
  const d    = now.getDate()
  const m    = now.getMonth() + 1
  const y    = now.getFullYear()
  const last = new Date(y, m, 0).getDate()
  const day  = Math.min(billingDay, last)
  if (day >= d) return new Date(y, m - 1, day)
  const nm    = m === 12 ? 1  : m + 1
  const ny    = m === 12 ? y + 1 : y
  const nLast = new Date(ny, nm, 0).getDate()
  return new Date(ny, nm - 1, Math.min(billingDay, nLast))
}

export default function RecurringManager({ items: init, categories, paymentMethods, userId, expensesByItem = {} }: Props) {
  const router   = useRouter()
  const supabase = createClient()

  const [items, setItems]           = useState<RecurringExpense[]>(init)
  useEffect(() => { setItems(init) }, [init])

  // Sheet state
  const [sheetOpen, setSheetOpen]   = useState(false)
  const [editTarget, setEditTarget] = useState<RecurringExpense | null>(null)
  const [form, setForm]             = useState<Form>(DEFAULT)
  const [saving, setSaving]         = useState(false)
  const [deleting, setDeleting]     = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [error, setError]           = useState('')
  const [showAllCats, setShowAllCats] = useState(false)

  // Sugerencia de categoría por nombre
  const [suggestion, setSuggestion]         = useState<CategorySuggestion | null>(null)
  const [autoSelectedByAI, setAutoSelectedByAI] = useState(false)
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (editTarget) return   // no sugerir al editar
    if (suggestTimer.current) clearTimeout(suggestTimer.current)
    const name = form.name.trim()
    if (name.length < 2) { setSuggestion(null); return }
    suggestTimer.current = setTimeout(async () => {
      const result = await suggestCategory(name)
      if (result) {
        setSuggestion(result)
        if (!form.category_id) {
          setForm(f => ({ ...f, category_id: result.categoryId }))
          setAutoSelectedByAI(true)
        }
      }
    }, 500)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.name])

  const computedMonthly = useMemo(() => {
    if (!form.cuotas) return null
    const total = parseInt(form.totalAmount)
    const n = parseInt(form.numCuotas)
    if (!total || !n || n < 1) return null
    return Math.round(total / n)
  }, [form.cuotas, form.totalAmount, form.numCuotas])

  // Categorías ordenadas por uso (top 5 por defecto)
  const sortedCategories = useMemo(() => {
    const count: Record<string, number> = {}
    items.forEach(it => { if (it.category_id) count[it.category_id] = (count[it.category_id] || 0) + 1 })
    return [...categories].sort((a, b) => {
      const diff = (count[b.id] || 0) - (count[a.id] || 0)
      return diff !== 0 ? diff : ((a as Record<string, unknown>).sort_order as number ?? 99) - ((b as Record<string, unknown>).sort_order as number ?? 99)
    })
  }, [items, categories])

  // Cuotas: sólo tarjetas de crédito
  const creditCards = useMemo(() => paymentMethods.filter(p => p.card_type === 'credit'), [paymentMethods])
  const visiblePaymentMethods = useMemo(
    () => form.cuotas ? creditCards : paymentMethods,
    [form.cuotas, creditCards, paymentMethods]
  )

  // Tarjeta seleccionada y día de cobro automático
  const selectedCard = useMemo(
    () => paymentMethods.find(p => p.id === form.payment_method_id),
    [paymentMethods, form.payment_method_id]
  )
  const autoBillingDay = form.cuotas && selectedCard?.billing_day ? selectedCard.billing_day : null
  // El gasto se registra el primer día del período: billing_day + 1 (con wrap de mes)
  const chargeDay = autoBillingDay != null ? (autoBillingDay >= 28 ? 1 : autoBillingDay + 1) : null

  // Cuando cuotas=ON y cambia la tarjeta, sincronizar billing_day automáticamente
  useEffect(() => {
    if (!form.cuotas) return
    const card = paymentMethods.find(p => p.id === form.payment_method_id)
    if (card?.billing_day != null) {
      setForm(f => ({ ...f, billing_day: String(card.billing_day) }))
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.payment_method_id, form.cuotas])

  function set<K extends keyof Form>(k: K, v: Form[K]) {
    setForm(f => ({ ...f, [k]: v }))
  }

  function handleCuotasToggle() {
    if (!form.cuotas) {
      // Activar: auto-seleccionar primera tarjeta de crédito
      const defaultCC = creditCards.find(c => c.is_default) ?? creditCards[0]
      setForm(f => ({
        ...f,
        cuotas: true,
        interval_months: '1',
        numCuotas: f.numCuotas || '3',
        payment_method_id: defaultCC?.id ?? f.payment_method_id,
        billing_day: defaultCC?.billing_day != null ? String(defaultCC.billing_day) : f.billing_day,
      }))
    } else {
      setForm(f => ({ ...f, cuotas: false }))
    }
  }

  function openNew() {
    const defaultPm = paymentMethods.find(p => p.is_default)
    setForm({ ...DEFAULT, payment_method_id: defaultPm?.id ?? '' })
    setSuggestion(null); setAutoSelectedByAI(false)
    setEditTarget(null); setError(''); setDeleteConfirm(false); setSheetOpen(true)
  }

  function openEdit(item: RecurringExpense) {
    const isCuotas = item.total_installments != null && item.total_installments > 0
    const isAnual  = item.billing_month != null
    const bm = item.billing_month
    setForm({
      name: item.name,
      amount: String(item.amount),
      billing_day: String(item.billing_day),
      billing_month: bm != null ? String(bm) : '',
      ddmm: bm != null
        ? `${String(item.billing_day).padStart(2, '0')}/${String(bm).padStart(2, '0')}`
        : '',
      interval_months: String(item.interval_months ?? 1),
      category_id: item.category_id ?? '',
      payment_method_id: item.payment_method_id ?? '',
      auto_register: item.auto_register,
      is_active: item.is_active,
      cuotas: isCuotas,
      anual: isAnual,
      totalAmount: isCuotas ? String(item.amount * (item.total_installments ?? 0)) : '',
      numCuotas: isCuotas ? String(item.total_installments) : '',
      pastCuotas: '0', // en edición no se retroactúa
    })
    setEditTarget(item); setError(''); setDeleteConfirm(false); setSheetOpen(true)
  }

  function closeSheet() {
    setSheetOpen(false); setForm(DEFAULT); setEditTarget(null); setError(''); setDeleteConfirm(false); setShowAllCats(false)
  }
  // Hook llamado siempre — el backdrop es condicional (`{sheetOpen && ...}`)
  // más abajo, pero el hook no puede serlo.
  const backdropClose = useBackdropClose(closeSheet)

  async function save() {
    if (!form.name.trim()) { setError('Escribe un nombre'); return }

    let day: number
    let annualMonth: number | null = null

    if (form.anual) {
      const parts = form.ddmm.split('/')
      day = parseInt(parts[0])
      annualMonth = parseInt(parts[1])
      if (!day || day < 1 || day > 31) { setError('Día inválido en dd/mm'); return }
      if (!annualMonth || annualMonth < 1 || annualMonth > 12) { setError('Mes inválido en dd/mm (01–12)'); return }
    } else {
      day = parseInt(form.billing_day)
      if (!day || day < 1 || day > 31) { setError('Día de cobro debe ser entre 1 y 31'); return }
    }

    if (!form.payment_method_id) { setError('Selecciona un método de pago'); return }

    let amt: number
    let totalInstallments: number | null = null

    if (form.cuotas) {
      const total = parseInt(form.totalAmount)
      const n = parseInt(form.numCuotas)
      const past = parseInt(form.pastCuotas) || 0
      if (!total || total <= 0) { setError('Ingresa el total a pagar'); return }
      if (!n || n < 2 || n > 120) { setError('El número de cuotas debe ser entre 2 y 120'); return }
      if (past >= n) { setError(`Las cuotas cobradas (${past}) deben ser menos que el total (${n})`); return }
      amt = Math.round(total / n)
      totalInstallments = n
    } else {
      amt = parseInt(form.amount)
      if (!amt || amt <= 0) { setError('Ingresa un monto válido'); return }
    }

    setSaving(true); setError('')
    const past = form.cuotas ? Math.max(0, Math.min(parseInt(form.pastCuotas) || 0, (totalInstallments ?? 1) - 1)) : 0

    // interval_months solo tiene sentido para recurrentes simples (no cuotas,
    // no anuales) — esos ya tienen su propia cadencia (mensual fija por
    // definición / una vez al año).
    const intervalMonths = (form.cuotas || form.anual) ? 1 : (parseInt(form.interval_months) || 1)

    const payload = {
      name: form.name.trim(),
      amount: amt,
      billing_day: day,
      billing_month: form.anual ? annualMonth : null,
      interval_months: intervalMonths,
      category_id: form.category_id || null,
      payment_method_id: form.payment_method_id || null,
      auto_register: form.auto_register,
      is_active: form.is_active,
      domain: detectDomain(form.name.trim()) ?? null,
      total_installments: totalInstallments,
    }

    if (!editTarget) {
      const { data, error: err } = await supabase
        .from('recurring_expenses')
        .insert({ user_id: userId, ...payload, paid_installments: past })
        .select('*, category:categories(*), payment_method:payment_methods(*)')
        .single()
      setSaving(false)
      if (err) { setError(`Error: ${err.message}`); return }

      // Registrar cuotas: backfill de períodos anteriores + período actual de inmediato
      if (data && totalInstallments != null) {
        const today    = new Date()
        const todayStr = today.toISOString().split('T')[0]
        const { billingPeriod, billingPeriodRange } = await import('@/lib/utils')

        const { month: currM, year: currY } = billingPeriod(todayStr, day)
        const expensesToInsert: object[] = []

        // Backfill: cuotas anteriores (primer día de cada período)
        for (let i = past; i >= 1; i--) {
          let m = currM - i
          let y = currY
          while (m <= 0) { m += 12; y-- }
          const { start } = billingPeriodRange(m, y, day)
          expensesToInsert.push({
            user_id:              userId,
            amount:               amt,
            category_id:          form.category_id || null,
            payment_method_id:    form.payment_method_id || null,
            recurring_expense_id: data.id,
            description:          form.name.trim(),
            date:                 start,
          })
        }

        // Cuota del período actual — registrar de inmediato (primer día)
        const { start: currStart } = billingPeriodRange(currM, currY, day)
        expensesToInsert.push({
          user_id:              userId,
          amount:               amt,
          category_id:          form.category_id || null,
          payment_method_id:    form.payment_method_id || null,
          recurring_expense_id: data.id,
          description:          form.name.trim(),
          date:                 currStart,
        })

        await supabase.from('expenses').insert(expensesToInsert)

        // Actualizar paid_installments: backfill + cuota actual
        const newPaid = past + 1
        const isDone  = newPaid >= totalInstallments
        await supabase
          .from('recurring_expenses')
          .update({ paid_installments: newPaid, ...(isDone ? { is_active: false } : {}) })
          .eq('id', data.id)
      }

      setItems(prev => [...prev, data].sort((a, b) => a.billing_day - b.billing_day))
    } else {
      const { error: err } = await supabase
        .from('recurring_expenses').update(payload).eq('id', editTarget.id)
      setSaving(false)
      if (err) { setError(`Error: ${err.message}`); return }
      setItems(prev =>
        prev.map(i => i.id === editTarget.id ? { ...i, ...payload } : i)
          .sort((a, b) => a.billing_day - b.billing_day)
      )
    }
    router.refresh(); closeSheet()
  }

  async function deleteItem() {
    if (!editTarget) return
    setDeleting(true)
    await supabase.from('recurring_expenses').delete().eq('id', editTarget.id)
    setItems(prev => prev.filter(i => i.id !== editTarget.id))
    setDeleting(false)
    router.refresh(); closeSheet()
  }

  async function toggleActive(item: RecurringExpense, e: React.MouseEvent) {
    e.stopPropagation()
    const next = !item.is_active
    const extra = next ? { reactivated_at: new Date().toISOString() } : {}
    await supabase.from('recurring_expenses').update({ is_active: next, ...extra }).eq('id', item.id)
    setItems(prev => prev.map(i => i.id === item.id ? { ...i, is_active: next, ...extra } : i))
    router.refresh()
  }

  // "Registrar ahora" — per-item state: null | 'loading' | 'done'
  const [registerState, setRegisterState] = useState<Record<string, 'loading' | 'done'>>({})

  async function registerNow(item: RecurringExpense, e: React.MouseEvent) {
    e.stopPropagation()
    if (registerState[item.id]) return

    // Guarda de última línea (ago 2026, Cas: "el refrigerador sigue
    // cobrandose" — apareció un 4to cargo de una cuota ya completa 3/3). El
    // botón ya está oculto para items completos vía `canRegister` más abajo,
    // pero eso depende de que `item` (prop, puede quedar obsoleto si el
    // usuario no refrescó) refleje el estado real — sin este chequeo acá
    // adentro, cualquier desfase entre lo que ve la UI y la BD deja pasar un
    // cobro de más en una cuota que ya terminó de pagarse.
    if (item.total_installments != null && (item.paid_installments ?? 0) >= item.total_installments) return

    setRegisterState(prev => ({ ...prev, [item.id]: 'loading' }))

    // Fecha de hoy en hora Chile — no usar toISOString() (hora UTC del
    // navegador), que se corre un día en la noche (ver CLAUDE.md, Date Handling).
    const dateStr = getNowChile().dateStr

    const { error: insertErr } = await supabase.from('expenses').insert({
      user_id:              userId,
      amount:               item.amount,
      category_id:          item.category_id ?? null,
      payment_method_id:    item.payment_method_id ?? null,
      recurring_expense_id: item.id,
      description:          item.name,
      date:                 dateStr,
    })

    // Si esta cuota era la última, cerrar el plan igual que en auto-register.ts
    // — sin esto, "Registrar ahora" podía dejar paid_installments desalineado
    // del conteo real de gastos y is_active en true para un plan ya terminado.
    if (item.total_installments != null) {
      const newPaid = (item.paid_installments ?? 0) + 1
      if (newPaid >= item.total_installments) {
        await supabase.from('recurring_expenses').update({ paid_installments: newPaid, is_active: false }).eq('id', item.id)
      } else {
        await supabase.from('recurring_expenses').update({ paid_installments: newPaid }).eq('id', item.id)
      }
    }

    setRegisterState(prev => ({ ...prev, [item.id]: 'done' }))
    if (!insertErr) stamp('Pagado', item.name)
    router.refresh()
    setTimeout(() => setRegisterState(prev => {
      const next = { ...prev }; delete next[item.id]; return next
    }), 2500)
  }

  const previewDomain = detectDomain(form.name) ?? null
  const previewAmount = form.cuotas ? (computedMonthly ?? 0) : (parseInt(form.amount) || 0)
  const previewPeriod = form.cuotas ? '/ cuota' : form.anual ? '/ año' : '/ mes'

  // ── UX3: agrupado por tipo, colapsable, con subtotal ─────────────────────
  // Antes una lista plana larga sin distinguir mensuales de cuotas de
  // anuales. El orden dentro de cada grupo se mantiene (billing_day, ya
  // ordenado por el server). Un item nunca cae en dos grupos: cuotas gana
  // sobre anual si por algún motivo coincidieran ambos campos.
  // sep 2026 (Cas: cuotas "Completado" ocupaban el mismo espacio que las
  // activas — 3/3 pagadas con su barra llena de sobra en la vista principal)
  // — las cuotas ya terminadas de pagar se sacan del grupo "En cuotas" a su
  // propio grupo "Completados", colapsado por defecto y con fila compacta
  // (sin barra de progreso — un 3/3 fijo no aporta nada nuevo).
  type GroupKey = 'cuotas' | 'anuales' | 'mensuales' | 'completados'
  const GROUP_LABELS: Record<GroupKey, string> = { cuotas: 'En cuotas', anuales: 'Anuales', mensuales: 'Mensuales', completados: 'Completados' }
  const groups: Record<GroupKey, RecurringExpense[]> = { cuotas: [], anuales: [], mensuales: [], completados: [] }
  for (const item of items) {
    const isCuotas    = item.total_installments != null && item.total_installments > 0
    const isAnual     = item.billing_month != null
    const isCompleted = isCuotas && (item.paid_installments ?? 0) >= (item.total_installments ?? 0)
    if (isCompleted) groups.completados.push(item)
    else if (isCuotas) groups.cuotas.push(item)
    else if (isAnual) groups.anuales.push(item)
    else groups.mensuales.push(item)
  }
  // Dentro de cada grupo, lo que se cobra primero va arriba (antes iban por
  // billing_day: lo de hoy quedaba al final y lo del 5 de noviembre primero).
  // Pausados y "cada N meses" (fecha propia) van después de los fechados.
  // Un mensual ya registrado este mes (p. ej. auto-registrado hoy) no cobra de
  // nuevo hasta el próximo: sin esto la fila decía "Hoy" para un cargo ya pagado.
  const monthKeyNow = getNowChile().dateStr.slice(0, 7)
  const lastPaidOf = (id: string): string | null => {
    const exps = expensesByItem[id] ?? []
    return exps.length > 0 ? exps.reduce((m, e) => (e.date > m ? e.date : m), exps[0].date) : null
  }
  const nextDateFor = (it: RecurringExpense): Date => {
    const monthly = it.billing_month == null && (it.interval_months ?? 1) <= 1
    if (monthly && lastPaidOf(it.id)?.slice(0, 7) === monthKeyNow) {
      const t = new Date()
      return nextBillingDate(it.billing_day, null, new Date(t.getFullYear(), t.getMonth() + 1, 1))
    }
    return nextBillingDate(it.billing_day, it.billing_month)
  }
  const sortKey = (it: RecurringExpense): number => {
    if (!it.is_active) return 2e15
    if (it.billing_month == null && (it.interval_months ?? 1) > 1) {
      return new Date(projectedIntervalDate(it.interval_months, lastPaidOf(it.id), it.created_at).date + 'T12:00:00').getTime()
    }
    return nextDateFor(it).getTime()
  }
  for (const g of ['mensuales', 'cuotas', 'anuales'] as const) groups[g].sort((a, b) => sortKey(a) - sortKey(b))
  const groupOrder: GroupKey[] = ['mensuales', 'cuotas', 'anuales', 'completados']
  const [collapsedGroups, setCollapsedGroups] = useState<Set<GroupKey>>(new Set(['completados']))
  const toggleGroup = (g: GroupKey) => setCollapsedGroups(prev => {
    const next = new Set(prev)
    next.has(g) ? next.delete(g) : next.add(g)
    return next
  })
  // Solo agrupar cuando hay más de un tipo presente — con un solo tipo, el
  // header sería puro ruido repitiendo lo que ya dice la lista completa.
  // "Completados" siempre se separa si tiene algo, aunque sea el único otro
  // grupo — es justamente lo que hay que comprimir.
  const activeGroupCount = groupOrder.filter(g => groups[g].length > 0).length
  const showGroups = activeGroupCount > 1 || groups.completados.length > 0

  return (
    <>
      {/* ── Lista ── */}
      <div className="flex flex-col gap-4">
        <div className="space-y-6">
          {items.length === 0 && (
            <div className="card-flat"><p className="text-sm text-center py-10" style={{ color: 'var(--ink-3)' }}>Sin gastos recurrentes aún</p></div>
          )}

          {(showGroups ? groupOrder : (['all'] as const)).map(groupKey => {
            const groupItems = showGroups ? groups[groupKey as GroupKey] : items
            if (groupItems.length === 0) return null
            const collapsed = showGroups && collapsedGroups.has(groupKey as GroupKey)
            const subtotal  = groupItems.reduce((s, it) => s + it.amount, 0)
            return (
              <div key={groupKey}>
                {showGroups && (
                  <button
                    onClick={() => toggleGroup(groupKey as GroupKey)}
                    aria-expanded={!collapsed}
                    className="w-full flex items-center justify-between gap-3 mb-2 min-h-[44px] text-left"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>{GROUP_LABELS[groupKey as GroupKey]}</span>
                      <span className="text-xs" style={{ color: 'var(--ink-3)' }}>({groupItems.length})</span>
                      <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 ease-out" style={{ color: 'var(--ink-3)', transform: collapsed ? 'none' : 'rotate(90deg)' }} aria-hidden />
                    </span>
                    <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--ink-2)' }}>{formatCLP(subtotal)}</span>
                  </button>
                )}
                <div className="grid transition-[grid-template-rows] duration-200 ease-out" style={{ gridTemplateRows: collapsed ? '0fr' : '1fr' }}
                  inert={collapsed || undefined}>
                  <div className="min-h-0 overflow-hidden">
                  <div className="space-y-2">
                {groupItems.map(item => {
            const isCuotas    = item.total_installments != null && item.total_installments > 0
            const isAnual     = item.billing_month != null
            const isInterval  = !isCuotas && !isAnual && (item.interval_months ?? 1) > 1
            const isCompleted = isCuotas && (item.paid_installments ?? 0) >= (item.total_installments ?? 0)

            // E6 — auditoría determinista: costo anualizado, total pagado histórico
            // y detección de alza/baja de precio. Solo para mensuales/anuales — las
            // cuotas ya muestran su propio progreso (barra + "termina en") y el
            // monto ahí es fijo por definición, así que no aporta detectar cambios.
            const auditExpenses = expensesByItem[item.id] ?? []
            const priceChange   = !isCuotas ? detectPriceChange(auditExpenses) : null
            const annualized    = annualizedCost(item)
            const paidSoFar     = totalPaid(auditExpenses)

            // Cadencia "cada N meses": el próximo cargo se ancla al último
            // gasto REAL registrado (no a billing_day, que acá es solo un
            // recordatorio aproximado) — ver lib/recurring-due.ts.
            const lastPaidDate = auditExpenses.length > 0
              ? auditExpenses.reduce((max, e) => e.date > max ? e.date : max, auditExpenses[0].date)
              : null
            const intervalDue = isInterval
              ? intervalDueDate(item.interval_months, lastPaidDate, item.created_at, getNowChile().dateStr)
              : null

            const next        = nextDateFor(item)
            // Relativo cuando es cercano (Hoy / Mañana / En N días): "29 oct 2026"
            // obligaba a restar fechas para saber si el cargo era hoy.
            const relativeDay = (d: Date): string => {
              const t = new Date(getNowChile().dateStr + 'T12:00:00')
              const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() - t.getTime()) / 86_400_000)
              if (days === 0) return 'Hoy'
              if (days === 1) return 'Mañana'
              if (days > 1 && days <= 7) return `En ${days} días`
              return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: d.getFullYear() !== t.getFullYear() ? 'numeric' : undefined })
            }
            const nextLabel   = isAnual
              ? relativeDay(next)
              : isInterval
                ? (intervalDue
                    ? `Vencido · ${new Date(intervalDue.date + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}`
                    : relativeDay(new Date(projectedIntervalDate(item.interval_months, lastPaidDate, item.created_at).date + 'T12:00:00')))
                : relativeDay(next)
            // La fecha va como hoja de calendario al inicio de la fila
            const dueDate     = !isInterval
              ? next
              : new Date((intervalDue?.date ?? projectedIntervalDate(item.interval_months, lastPaidDate, item.created_at).date) + 'T12:00:00')
            const isLate      = nextLabel.startsWith('Vencido')
            const progress    = isCuotas
              ? Math.min((item.paid_installments ?? 0) / item.total_installments!, 1)
              : null
            const regState    = registerState[item.id] ?? null
            const canRegister = item.is_active && !isCompleted && !item.auto_register

            return (
              <div
                key={item.id}
                className={cn(
                  'card-flat w-full px-3 lg:px-4 transition-[background-color,transform] duration-150 hover:bg-[var(--surface-2)] hover:-translate-y-0.5',
                  isCompleted ? 'py-2.5' : 'py-3',
                  !item.is_active && 'opacity-60'
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    {!isCompleted && (
                      <span className="w-12 h-12 rounded-2xl flex flex-col items-center justify-center flex-shrink-0 tabular-nums"
                        style={isLate
                          ? { background: 'color-mix(in srgb, var(--gold) 20%, var(--surface))', color: 'var(--gold-ink)' }
                          : { background: 'var(--surface-2)', color: 'var(--ink)' }}>
                        <span className="text-lg font-semibold leading-none" style={{ fontFamily: 'var(--font-fredoka), sans-serif' }}>{dueDate.getDate()}</span>
                        <span className="text-[10px] font-semibold mt-0.5">{dueDate.toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')}</span>
                      </span>
                    )}
                    <div className="relative flex-shrink-0">
                      <ServiceLogo domain={item.domain} name={item.name} size={isCompleted ? 28 : 40} />
                      {!item.is_active && !isCompleted && (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[var(--surface)]"
                          style={{ background: 'var(--gold-ink)' }}
                          role="img"
                          aria-label="Pausado"
                        />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate text-[color:var(--ink)]">{item.name}</p>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        {item.category && (
                          <span className="cat-badge text-[10px] font-semibold px-1.5 py-0.5 rounded-full"
                            style={{ '--cat-bg': item.category.bg_color, '--cat-color': item.category.color } as React.CSSProperties}>
                            {item.category.name}
                          </span>
                        )}
                        {isAnual && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                            style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}>anual</span>
                        )}
                        {isInterval && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                            style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}>
                            cada {item.interval_months} meses
                          </span>
                        )}
                        {priceChange?.changed && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                            style={priceChange.delta > 0
                              ? { background: 'color-mix(in srgb, var(--gold) 14%, var(--surface))', color: 'var(--gold-ink)' }
                              : { background: 'color-mix(in srgb, var(--mint) 14%, var(--surface))', color: 'var(--mint-ink)' }}
                          >
                            {priceChange.delta > 0 ? <ArrowUp className="w-2.5 h-2.5" /> : <ArrowDown className="w-2.5 h-2.5" />}
                            {priceChange.delta > 0 ? 'subió' : 'bajó'} {formatCLP(Math.abs(priceChange.delta))}
                          </span>
                        )}
                      </div>
                      {!isCuotas && auditExpenses.length > 0 && (
                        <p className="hidden lg:block text-[10px] mt-1" style={{ color: 'var(--ink-3)' }}>
                          ≈ {formatCLP(annualized)}/año · {formatCLP(paidSoFar)} pagado en total
                        </p>
                      )}
                    </div>

                    {/* Una cuota ya completa no tiene próximo cargo: ni fecha ni hoja */}
                    {!isCompleted && (
                      <p className="hidden sm:block text-xs font-medium text-right flex-shrink-0 min-w-[80px] tabular-nums"
                        style={{ color: isLate ? 'var(--gold-ink)' : 'var(--ink-2)' }}>
                        {isLate ? 'Vencido' : nextLabel}
                      </p>
                    )}

                    <div className="text-right flex-shrink-0">
                      <p className="text-sm font-bold text-[color:var(--ink)] tabular-nums">{formatCLP(item.amount)}</p>
                      <p className="text-[11px] text-[color:var(--ink-3)]">{isCuotas ? '/ cuota' : isAnual ? '/ año' : isInterval ? `/ ${item.interval_months}m` : '/ mes'}</p>
                    </div>

                    {(isCompleted || !item.is_active) && (
                      <span className={cn(
                        'hidden sm:inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0',
                        isCompleted ? 'bg-[var(--surface-2)] text-[color:var(--ink-2)]' : 'bg-[color-mix(in_srgb,var(--gold)_16%,var(--surface))] text-[color:var(--gold-ink)]'
                      )}>
                        {isCompleted ? 'Completado' : 'Pausado'}
                      </span>
                    )}

                    <ChevronRight className="w-4 h-4 text-[color:var(--ink-3)] flex-shrink-0" />
                  </button>

                  {/* Botón "Registrar ahora" — icono visible en todos los
                      anchos (antes `hidden sm:flex` lo dejaba inalcanzable en
                      mobile, el único lugar donde no hay otro camino para
                      registrar el cobro del día). */}
                  {canRegister && (
                    <button
                      onClick={e => registerNow(item, e)}
                      disabled={!!regState}
                      title="Registrar gasto hoy"
                      aria-label="Registrar gasto hoy"
                      className={cn(
                        'flex items-center justify-center gap-1 rounded-xl text-[11px] font-semibold border transition-[background-color,color,transform] duration-150 ease-out flex-shrink-0',
                        'w-11 h-11 sm:w-auto sm:h-auto sm:min-h-[44px] sm:px-3',
                        regState === 'done'
                          ? 'bg-[color-mix(in_srgb,var(--mint)_14%,var(--surface))] border-transparent text-[color:var(--mint-ink)]'
                          : regState === 'loading'
                            ? 'bg-[var(--surface-2)] border-transparent text-[color:var(--ink-3)] cursor-wait'
                            : 'bg-[var(--surface-2)] border-transparent text-[color:var(--ink-2)] hover:text-[color:var(--primary)] hover:bg-[var(--primary-soft)] active:scale-[.96]'
                      )}
                    >
                      {regState === 'done' ? (
                        <><Check className="w-3.5 h-3.5 sm:w-3 sm:h-3" /><span className="hidden sm:inline">Registrado</span></>
                      ) : regState === 'loading' ? (
                        <><RefreshCw className="w-3.5 h-3.5 sm:w-3 sm:h-3 animate-spin" /><span className="hidden sm:inline">Guardando</span></>
                      ) : (
                        <><Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" /><span className="hidden sm:inline">Registrar</span></>
                      )}
                    </button>
                  )}
                </div>

                {isCuotas && !isCompleted && (() => {
                  const remaining = (item.total_installments ?? 0) - (item.paid_installments ?? 0)
                  // Última cuota cae en el mes actual + cuotas restantes (misma convención que "Ya comprometido")
                  const endDate = new Date()
                  endDate.setMonth(endDate.getMonth() + remaining)
                  const endLabel = endDate.toLocaleDateString('es-CL', { month: 'long', year: endDate.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined }).replace(' de ', ' ')
                  return (
                    <div className="mt-2.5 ml-[52px] flex items-center gap-2">
                      <div className="flex-1 h-1 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                        <div className="h-full rounded-full rc-grow" style={{ width: `${(progress ?? 0) * 100}%`, background: 'var(--primary)' }} />
                      </div>
                      <span className="text-[10px] text-[color:var(--ink-3)] tabular-nums flex-shrink-0">
                        {item.paid_installments ?? 0}/{item.total_installments} cuotas
                        {remaining > 0 && !isCompleted && (
                          <span style={{ color: 'var(--mint-ink)' }} className="font-semibold"> · termina en {endLabel}</span>
                        )}
                      </span>
                    </div>
                  )
                })()}
              </div>
            )
          })}
                  </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <button
          onClick={openNew}
          className="flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl text-sm font-bold text-[color:var(--primary)] transition-colors"
          style={{ background: 'var(--surface)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'var(--primary-soft)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'var(--surface)')}
        >
          <Plus className="w-4 h-4" />
          Agregar recurrente
        </button>
      </div>

      {/* ── Sheet ── */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end lg:items-center justify-center bg-black/50"
          {...backdropClose}
        >
          <div
            className="w-full lg:max-w-lg bg-white rounded-t-3xl lg:rounded-3xl max-h-[92vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            {/* Drag handle mobile */}
            <div className="w-10 h-1 bg-gray-200 rounded-full mx-auto mt-3 mb-1 lg:hidden" />

            {/* Header */}
            <div className="flex items-start justify-between px-5 pt-3 pb-3 lg:px-6 border-b border-gray-100">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {editTarget ? 'Editar recurrente' : 'Nuevo recurrente'}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Suscripciones y cuotas que se repiten cada mes</p>
              </div>
              <button onClick={closeSheet} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors flex-shrink-0">
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>

            <div className="px-5 pt-4 pb-5 lg:px-6 flex flex-col gap-4">
              {/* Preview */}
              <div className="flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                <ServiceLogo domain={previewDomain} name={form.name || '?'} size={44} className="flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-900 text-sm truncate">{form.name || 'Nombre del servicio'}</p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {formatCLP(previewAmount)}{' '}{previewPeriod}
                    {' · cobro día '}
                    {form.cuotas && chargeDay ? chargeDay : form.billing_day || '—'}
                    {form.anual && form.ddmm ? ` (${form.ddmm})` : ''}
                    {form.cuotas && form.numCuotas ? ` · ${form.numCuotas} cuotas` : ''}
                  </p>
                </div>
                <span className="text-[10px] font-medium text-gray-400 flex-shrink-0">Vista previa</span>
              </div>

              {/* Nombre */}
              <div>
                <label className="text-xs font-semibold text-gray-500 block mb-1.5">Nombre del servicio</label>
                <input
                  type="text" value={form.name}
                  onChange={e => set('name', e.target.value)}
                  placeholder="ej: Netflix, Arriendo, Gimnasio…" maxLength={40} autoFocus
                  className="sheet-input w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-brand-400 transition-colors"
                />
              </div>

              {/* Toggle cuotas */}
              <button
                onClick={handleCuotasToggle}
                disabled={form.anual}
                className={cn('flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left', form.cuotas ? 'sheet-toggle-active' : 'sheet-toggle', form.anual && 'opacity-40 cursor-not-allowed')}
              >
                <CreditCard className={cn('w-4 h-4 flex-shrink-0', form.cuotas ? 'text-brand-600' : 'text-gray-300')} />
                <div>
                  <p className="text-sm font-semibold text-gray-800">Pago en cuotas</p>
                  <p className="text-xs text-gray-400">Divide el total en N pagos mensuales</p>
                </div>
                <div className={cn('ml-auto w-9 h-5 rounded-full relative transition-colors flex-shrink-0', form.cuotas ? 'bg-brand-600' : 'bg-gray-200')}>
                  <div className={cn('absolute top-0.5 w-4 h-4 rounded-full shadow transition-transform', form.cuotas ? 'bg-white translate-x-4' : 'bg-white translate-x-0.5')} />
                </div>
              </button>

              {/* Toggle anual */}
              <button
                onClick={() => setForm(f => ({ ...f, anual: !f.anual, billing_month: f.anual ? '' : f.billing_month, cuotas: false, interval_months: '1' }))}
                disabled={form.cuotas}
                className={cn('flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left', form.anual ? 'sheet-toggle-active' : 'sheet-toggle', form.cuotas && 'opacity-40 cursor-not-allowed')}
              >
                <RefreshCw className={cn('w-4 h-4 flex-shrink-0 rotate-0', form.anual ? 'text-brand-600' : 'text-gray-300')} />
                <div>
                  <p className="text-sm font-semibold text-gray-800">Cobro anual</p>
                  <p className="text-xs text-gray-400">Se cobra una vez al año en el mes que elijas</p>
                </div>
                <div className={cn('ml-auto w-9 h-5 rounded-full relative transition-colors flex-shrink-0', form.anual ? 'bg-brand-600' : 'bg-gray-200')}>
                  <div className={cn('absolute top-0.5 w-4 h-4 rounded-full shadow transition-transform', form.anual ? 'bg-white translate-x-4' : 'bg-white translate-x-0.5')} />
                </div>
              </button>

              {/* Monto */}
              {form.cuotas ? (
                <div className="flex flex-col gap-3">
                  {/* Monto total + N° cuotas en misma fila */}
                  <div className="grid grid-cols-[1fr_160px] gap-3">
                    <div>
                      <label className="text-xs font-semibold text-gray-500 block mb-1.5">Monto total</label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400 pointer-events-none">$</span>
                        <input type="text" inputMode="numeric"
                          value={form.totalAmount ? fmtNum(form.totalAmount) : ''}
                          onChange={e => set('totalAmount', e.target.value.replace(/\D/g, ''))}
                          placeholder="0"
                          className="sheet-input w-full bg-gray-50 border border-gray-200 rounded-xl pl-7 pr-4 py-2.5 text-sm text-gray-800 outline-none focus:border-brand-400 transition-colors"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-gray-500 block mb-1.5">N° de cuotas</label>
                      <div className="flex items-center rounded-xl overflow-hidden h-[42px]" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
                        <button
                          type="button"
                          onClick={() => set('numCuotas', String(Math.max(2, (parseInt(form.numCuotas) || 3) - 1)))}
                          className="w-10 h-full flex items-center justify-center font-bold text-lg transition-colors flex-shrink-0"
                          style={{ color: 'var(--primary)' }}
                        >−</button>
                        <span className="flex-1 text-center text-sm font-extrabold tabular-nums" style={{ color: 'var(--ink)' }}>
                          {parseInt(form.numCuotas) || 3}
                        </span>
                        <button
                          type="button"
                          onClick={() => set('numCuotas', String(Math.min(120, (parseInt(form.numCuotas) || 3) + 1)))}
                          className="w-10 h-full flex items-center justify-center font-bold text-lg transition-colors flex-shrink-0"
                          style={{ color: 'var(--primary)' }}
                        >+</button>
                      </div>
                    </div>
                  </div>

                  {/* Cuota mensual calculada */}
                  <div
                    className="flex items-center justify-between px-4 py-2.5 rounded-xl transition-all"
                    style={computedMonthly != null
                      ? { background: 'var(--primary-soft)', border: '1px solid var(--primary)', borderColor: 'color-mix(in srgb, var(--primary) 40%, transparent)' }
                      : { background: 'var(--surface-2)', border: '1px solid var(--border)' }
                    }
                  >
                    <span className="text-xs font-semibold" style={{ color: computedMonthly != null ? 'var(--primary)' : 'var(--ink-3)' }}>Cuota mensual</span>
                    <span className="text-sm font-bold tabular-nums" style={{ color: computedMonthly != null ? 'var(--ink)' : 'var(--ink-3)' }}>
                      {computedMonthly != null ? formatCLP(computedMonthly) : '—'}
                    </span>
                  </div>

                  {/* Día de cobro — auto (bloqueado) */}
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1.5">Día de cobro</label>
                    <div
                      className="flex items-center gap-2 px-4 py-2.5 rounded-xl"
                      style={chargeDay
                        ? { background: 'var(--primary-soft)', border: '1px solid color-mix(in srgb, var(--primary) 35%, transparent)' }
                        : { background: 'var(--bg)', border: '1px solid var(--border)' }
                      }
                    >
                      <span className="flex-1 text-sm font-semibold" style={{ color: chargeDay ? 'var(--primary)' : 'var(--ink-3)' }}>
                        {chargeDay ? `Día ${chargeDay} de cada mes` : 'Selecciona una tarjeta primero'}
                      </span>
                      <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                        style={{ color: 'var(--primary)', background: 'color-mix(in srgb, var(--primary) 15%, var(--surface-2))' }}>
                        <Lock className="w-2.5 h-2.5" /> auto
                      </span>
                    </div>
                  </div>

                  {/* Info box */}
                  {chargeDay != null && parseInt(form.numCuotas) >= 2 && (
                    <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl"
                      style={{ background: 'var(--primary-soft)', border: '1px solid color-mix(in srgb, var(--primary) 30%, transparent)' }}>
                      <Info className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} />
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-2)' }}>
                        La cuota del período actual se registra al guardar. Las siguientes se registrarán el{' '}
                        <strong style={{ color: 'var(--primary)' }}>día {chargeDay} de cada mes</strong> durante{' '}
                        <strong style={{ color: 'var(--primary)' }}>{form.numCuotas} meses</strong>.{' '}
                        Basado en el corte de {selectedCard?.name ?? 'la tarjeta'} (día {autoBillingDay}).
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                /* Monto + Día de cobro (mensual o anual) */
                <div className="grid grid-cols-[1fr_120px] gap-3">
                  <div>
                    <label className="text-xs font-semibold text-gray-500 block mb-1.5">
                      {form.anual ? 'Monto anual' : 'Monto mensual'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400 pointer-events-none">$</span>
                      <input type="text" inputMode="numeric"
                        value={form.amount ? fmtNum(form.amount) : ''}
                        onChange={e => set('amount', e.target.value.replace(/\D/g, ''))}
                        placeholder="0"
                        className="sheet-input w-full bg-gray-50 border border-gray-200 rounded-xl pl-7 pr-4 py-2.5 text-sm text-gray-800 outline-none focus:border-brand-400 transition-colors"
                      />
                    </div>
                  </div>
                  {form.anual ? (
                    <div>
                      <label className="text-xs font-semibold text-gray-500 block mb-1.5">Día/Mes</label>
                      <input
                        type="text" inputMode="numeric"
                        value={form.ddmm}
                        onChange={e => {
                          const raw = e.target.value.replace(/[^\d/]/g, '')
                          // Auto-insert "/" after 2 digits
                          let v = raw.replace('/', '')
                          if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2, 4)
                          set('ddmm', v)
                        }}
                        placeholder="dd/mm" maxLength={5}
                        className="sheet-input w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 text-center outline-none focus:border-brand-400 transition-colors tabular-nums"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="text-xs font-semibold text-gray-500 block mb-1.5">Día de cobro</label>
                      <input type="number" inputMode="numeric" value={form.billing_day}
                        onChange={e => set('billing_day', e.target.value)}
                        placeholder="1–31" min="1" max="31"
                        className="sheet-input w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 text-center outline-none focus:border-brand-400 transition-colors"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Frecuencia — solo para recurrentes simples (no cuotas, no
                  anual): compras reales que no siempre caen el mismo día ni
                  el mismo mes (ej: comida de mascota cada ~2 meses). El día
                  de cobro de arriba queda como referencia; el próximo cargo
                  real se calcula desde la última vez que se registró. */}
              {!form.cuotas && !form.anual && (
                <div>
                  <label className="text-xs font-semibold text-gray-500 block mb-1.5">Frecuencia</label>
                  <div className="flex flex-wrap gap-2">
                    {INTERVAL_OPTIONS.map(opt => (
                      <button key={opt.value} type="button"
                        onClick={() => set('interval_months', opt.value)}
                        className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
                          form.interval_months === opt.value ? 'sheet-chip-active' : 'sheet-chip'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {form.interval_months !== '1' && (
                    <p className="text-[11px] mt-1.5" style={{ color: 'var(--ink-3)' }}>
                      El próximo cargo se calcula desde la última vez que se registró, no desde el día de cobro.
                    </p>
                  )}
                </div>
              )}

              {/* Categoría */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-semibold text-gray-500">Categoría</label>
                    {suggestion && (() => {
                      const sugCat = categories.find(c => c.id === suggestion.categoryId)
                      if (!sugCat) return null
                      const isSame = suggestion.categoryId === form.category_id
                      const sourceLabel = suggestion.source === 'rule_exact' ? 'regla guardada'
                        : suggestion.source === 'embedding' || suggestion.source === 'ai' ? 'IA' : 'historial'
                      return isSame ? (
                        <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <Sparkles className="w-2.5 h-2.5" />
                          {sourceLabel}
                        </span>
                      ) : (
                        <button type="button"
                          onClick={() => { set('category_id', suggestion.categoryId); setAutoSelectedByAI(true) }}
                          className="flex items-center gap-1 text-[10px] font-semibold text-brand-600 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-full hover:bg-brand-100 transition-colors">
                          <Sparkles className="w-2.5 h-2.5" />
                          {sugCat.name} · {sourceLabel}
                        </button>
                      )
                    })()}
                  </div>
                  {categories.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllCats(v => !v)}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700 transition-colors"
                    >
                      {showAllCats ? 'Ver menos' : `Ver todas (${categories.length})`}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(showAllCats ? sortedCategories : sortedCategories.slice(0, 5)).map(c => {
                    const selected = form.category_id === c.id
                    return (
                      <button key={c.id}
                        onClick={() => set('category_id', selected ? '' : c.id)}
                        className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all',
                          selected ? 'cat-badge border-transparent font-semibold' : 'sheet-chip'
                        )}
                        style={selected ? { '--cat-bg': c.bg_color, '--cat-color': c.color } as React.CSSProperties : undefined}
                      >
                        {isEmoji(c.icon)
                          ? <span className="text-base">{c.icon}</span>
                          : (() => { const Icon = getCategoryIcon(c.icon); return <Icon className="w-3.5 h-3.5" style={{ color: selected ? c.color : undefined }} /> })()
                        }
                        {c.name}
                      </button>
                    )
                  })}
                  {/* Si la categoría seleccionada no está visible, mostrarla igual */}
                  {!showAllCats && form.category_id && !sortedCategories.slice(0, 5).find(c => c.id === form.category_id) && (() => {
                    const c = categories.find(c => c.id === form.category_id)
                    if (!c) return null
                    return (
                      <button key={c.id}
                        onClick={() => set('category_id', '')}
                        className="cat-badge flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border-transparent font-semibold"
                        style={{ '--cat-bg': c.bg_color, '--cat-color': c.color } as React.CSSProperties}
                      >
                        {isEmoji(c.icon)
                          ? <span className="text-base">{c.icon}</span>
                          : (() => { const Icon = getCategoryIcon(c.icon); return <Icon className="w-3.5 h-3.5" style={{ color: c.color }} /> })()
                        }
                        {c.name}
                      </button>
                    )
                  })()}
                </div>
              </div>

              {/* Método de pago */}
              <div>
                <label className="text-xs font-semibold text-gray-500 block mb-2">
                  Método de pago{form.cuotas && <span className="text-brand-500 ml-1">· Solo tarjetas de crédito</span>}
                  <span className="text-red-400 ml-0.5">*</span>
                </label>
                {visiblePaymentMethods.length === 0 ? (
                  <a href="/metodos" className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-dashed border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 transition-colors">
                    <CreditCard className="w-4 h-4 flex-shrink-0" />
                    <span className="text-xs font-semibold">
                      {form.cuotas ? 'Agrega una tarjeta de crédito para usar cuotas →' : 'Agrega un método de pago →'}
                    </span>
                  </a>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {visiblePaymentMethods.map(p => (
                      <button key={p.id}
                        onClick={() => set('payment_method_id', form.payment_method_id === p.id ? '' : p.id)}
                        className={cn('px-3 py-1.5 rounded-full text-xs border transition-all',
                          form.payment_method_id === p.id ? 'sheet-chip-active' : 'sheet-chip'
                        )}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Auto-registrar */}
              <button
                onClick={() => set('auto_register', !form.auto_register)}
                className={cn('flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left', form.auto_register ? 'sheet-toggle-active' : 'sheet-toggle')}
              >
                <RefreshCw className={cn('w-4 h-4 flex-shrink-0', form.auto_register ? 'text-brand-600' : 'text-gray-300')} />
                <div>
                  <p className="text-sm font-semibold text-gray-800">Registrar automáticamente</p>
                  <p className="text-xs text-gray-400">
                    {form.cuotas
                      ? 'Cada cuota se registra sola al inicio del período de facturación'
                      : 'La app crea el gasto sola el día de cobro'}
                  </p>
                </div>
                <div className={cn('ml-auto w-9 h-5 rounded-full relative transition-colors flex-shrink-0', form.auto_register ? 'bg-brand-600' : 'bg-gray-200')}>
                  <div className={cn('absolute top-0.5 w-4 h-4 rounded-full shadow transition-transform', form.auto_register ? 'bg-white translate-x-4' : 'bg-white translate-x-0.5')} />
                </div>
              </button>

              {/* Cuotas ya cobradas — en creación de cuotas */}
              {form.cuotas && !editTarget && (() => {
                const total = parseInt(form.numCuotas) || 0
                const past  = parseInt(form.pastCuotas) || 0
                return (
                  <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                    <div className="px-4 pt-3 pb-3" style={{ background: 'var(--surface-2)' }}>
                      <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>¿Cuántas cuotas ya fueron cobradas?</p>
                      <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--ink-3)' }}>
                        Se registrarán en los estados de facturación anteriores.
                      </p>
                    </div>
                    <div className="flex items-center" style={{ background: 'var(--bg)' }}>
                      <button
                        type="button"
                        onClick={() => set('pastCuotas', String(Math.max(0, past - 1)))}
                        className="w-14 h-12 flex items-center justify-center font-bold text-xl transition-colors flex-shrink-0"
                        style={{ color: 'var(--primary)' }}
                      >−</button>
                      <div className="flex-1 text-center">
                        <span className="text-3xl font-extrabold tabular-nums" style={{ color: 'var(--primary)' }}>{past}</span>
                        {total > 0 && (
                          <span className="text-xs ml-1.5" style={{ color: 'var(--ink-3)' }}>de {total}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => set('pastCuotas', String(Math.min(total > 0 ? total - 1 : 99, past + 1)))}
                        className="w-14 h-12 flex items-center justify-center font-bold text-xl transition-colors flex-shrink-0"
                        style={{ color: 'var(--primary)' }}
                      >+</button>
                    </div>
                    <p className="text-[11px] font-semibold text-center px-4 py-2" style={{ color: 'var(--primary)', background: 'var(--primary-soft)', borderTop: '1px solid color-mix(in srgb, var(--primary) 25%, transparent)' }}>
                      {past > 0
                        ? `${past} cuota${past > 1 ? 's' : ''} anterior${past > 1 ? 'es' : ''} + cuota actual → ${past + 1} gastos en total`
                        : 'Se registrará la cuota del período actual'}
                    </p>
                  </div>
                )
              })()}

              {/* Pausar/Reactivar (solo edición) */}
              {editTarget && (() => {
                const isCuotas    = editTarget.total_installments != null && editTarget.total_installments > 0
                const isCompleted = isCuotas && (editTarget.paid_installments ?? 0) >= (editTarget.total_installments ?? 0)
                if (isCuotas || isCompleted) return null
                return (
                  <button
                    onClick={() => set('is_active', !form.is_active)}
                    className={cn('flex items-center gap-3 px-4 py-3 rounded-xl border transition-all text-left', !form.is_active ? 'sheet-toggle-warn' : 'sheet-toggle')}
                  >
                    {form.is_active
                      ? <Pause className="w-4 h-4 flex-shrink-0 text-gray-300" />
                      : <Play className="w-4 h-4 flex-shrink-0 text-amber-500" />
                    }
                    <div>
                      <p className="text-sm font-semibold text-gray-800">{form.is_active ? 'Pausar suscripción' : 'Reactivar suscripción'}</p>
                      <p className="text-xs text-gray-400">{form.is_active ? 'No se registrará mientras esté pausada' : 'Volverá a registrarse normalmente'}</p>
                    </div>
                    <div className={cn('ml-auto w-9 h-5 rounded-full relative transition-colors flex-shrink-0', form.is_active ? 'bg-gray-200' : 'bg-amber-400')}>
                      <div className={cn('absolute top-0.5 w-4 h-4 rounded-full shadow transition-transform', form.is_active ? 'bg-white translate-x-0.5' : 'bg-white translate-x-4')} />
                    </div>
                  </button>
                )
              })()}

              {error && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5">{error}</p>
              )}

              {/* Acciones */}
              {deleteConfirm ? (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-gray-700 text-center">¿Eliminar este recurrente?</p>
                  <div className="flex gap-2">
                    <button onClick={() => setDeleteConfirm(false)} className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 transition-colors">
                      Cancelar
                    </button>
                    <button onClick={deleteItem} disabled={deleting} className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5">
                      {deleting ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> : <><Trash2 className="w-4 h-4" /> Eliminar</>}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  {editTarget && (
                    <button onClick={() => setDeleteConfirm(true)} className="logout-btn p-2.5 border text-red-400 rounded-xl transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={closeSheet} className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 transition-colors">
                    Cancelar
                  </button>
                  <button onClick={save} disabled={saving} className="flex-1 py-2.5 text-sm font-semibold rounded-xl transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5" style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-ink)' }}>
                    {saving
                      ? <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      : <><Check className="w-4 h-4" />{editTarget ? 'Guardar' : 'Agregar'}</>
                    }
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
