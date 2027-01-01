import React, { Suspense } from 'react'
import PendingTripInvites from '@/components/PendingTripInvites'
import { createClient, getServerSession, getUserAccess } from '@/lib/supabase/server'
import { formatCLP, monthName, pct, isEmoji, currentStatementRange, lastClosedStatementRange, lastDueStatementRange, billingPeriod, billingPeriodRange, getNowChile, lastBusinessDay, statementDueDate, daysBetween } from '@/lib/utils'
import { intervalDueDate, projectedIntervalDate } from '@/lib/recurring-due'
import { fixedStillDue, projectMonthEnd } from '@/lib/month-projection'
import { getCategoryIcon } from '@/lib/category-icons'
import {
  CreditCard, Calendar, Sun, Moon, AlertTriangle,
  Wallet, BarChart3, ArrowRight, Zap, ArrowUp, ArrowDown,
} from 'lucide-react'
import ExpenseSheet from '@/components/ExpenseSheet'
import FlipNumber from '@/components/FlipNumber'
import EmptyStateCTA from '@/components/EmptyStateCTA'
import MonthStart from '@/components/MonthStart'
import MonthRecap, { type RecapCategory } from '@/components/MonthRecap'
import GettingStartedCard from '@/components/GettingStartedCard'
import AddExpenseInline from '@/components/AddExpenseInline'
import OverduePaySheet from '@/components/OverduePaySheet'
import ServiceLogo from '@/components/ServiceLogo'
import CicloSueldo from '@/components/CicloSueldo'
import ReceivablesCard from '@/components/ReceivablesCard'
import SavingsGoalsCard, { type GoalCardRow } from '@/components/SavingsGoalsCard'
import type { ReceivableWithExpense } from '@/lib/receivables'
import { GOAL_DEPOSIT_COLS } from '@/lib/goal-deposits'
import { withGoalTotals, type GoalDeposit } from '@/lib/goal-progress'
import { SHOW_TRIPS } from '@/lib/features'
import NextTripCard, { TripSettleChips } from '@/components/NextTripCard'
import { getNextTrip, getTripsToSettle } from '@/lib/next-trip'
import InfoTap from '@/components/InfoTap'
import ExpenseList from '@/components/ExpenseList'
import BudgetBarDetail, { type BarItem } from '@/components/BudgetBarDetail'
import Link from 'next/link'
import { sumCardAmounts } from '@/lib/shared-split'
import type { ExpenseWithRelations, RecurringExpense, CategoryBudget, PaymentMethod, Category } from '@/types'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const [user, supabase] = await Promise.all([getServerSession(), createClient()])

  const { now, year, month, todayDate, dateStr } = getNowChile()

  const nextMonth = month === 12 ? 1 : month + 1
  const nextYear  = month === 12 ? year + 1 : year
  const monthStr  = String(month).padStart(2, '0')

  const prevM     = month === 1 ? 12 : month - 1
  const prevY     = month === 1 ? year - 1 : year
  const prevMStr  = String(prevM).padStart(2, '0')
  const prevNextM = prevM === 12 ? 1 : prevM + 1
  const prevNextY = prevM === 12 ? prevY + 1 : prevY

  // 3 meses (no 2): Ciclo de sueldo puede retroceder un ciclo extra más allá
  // del último cerrado (lastDueStatementRange, cuando su vencimiento todavía
  // no llega), así que el rango a buscar puede empezar casi 3 meses atrás.
  const threeMonthsAgoStmt  = new Date(year, now.getMonth() - 3, 1)
  const statementFetchStart = threeMonthsAgoStmt.toISOString().split('T')[0]

  // ── Preferencia budget_period: mes calendario o período de facturación ────
  // Se resuelve ANTES del fetch principal porque define el rango de gastos.
  // payday_last_business_day va en un select aparte: si esa columna todavía
  // no existe en la DB, no debe tumbar el fetch de budget_period/period_card_id
  // (Postgrest falla la consulta COMPLETA cuando una sola columna no existe).
  const [{ data: profile }, { data: paymentMethods }, { data: paydayPrefRow }, { data: investGoalRow }] = await Promise.all([
    supabase.from('profiles').select('display_name, payday, budget_period, period_card_id').eq('id', user!.id).maybeSingle(),
    supabase.from('payment_methods').select('*').eq('user_id', user!.id).order('sort_order'),
    supabase.from('profiles').select('payday_last_business_day').eq('id', user!.id).maybeSingle(),
    supabase.from('profiles').select('monthly_invest_goal').eq('id', user!.id).maybeSingle(),
  ])

  const creditCandidates = ((paymentMethods ?? []) as PaymentMethod[])
    .filter(pm => pm.card_type === 'credit' && pm.billing_day)
  const prefPeriod   = (profile as { budget_period?: string } | null)?.budget_period ?? 'calendar'
  const prefCardId   = (profile as { period_card_id?: string | null } | null)?.period_card_id ?? null
  const periodCard   = creditCandidates.find(c => c.id === prefCardId)
    ?? creditCandidates.find(c => (c as { is_default?: boolean }).is_default)
    ?? creditCandidates[0]
    ?? null
  const isBillingMode = prefPeriod === 'billing' && periodCard !== null

  // Rango del período: statement de la tarjeta o mes calendario
  const stmt = isBillingMode ? currentStatementRange(periodCard!.billing_day!) : null
  const addDay = (d: string) => {
    const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1)
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
  }
  const mainStart  = isBillingMode ? stmt!.start : `${year}-${monthStr}-01`
  const mainEndEx  = isBillingMode ? addDay(stmt!.end) : `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`
  // Período anterior (para el pro-rata "vs anterior")
  const prevStmtM  = stmt ? (stmt.month === 1 ? 12 : stmt.month - 1) : prevM
  const prevStmtY  = stmt ? (stmt.month === 1 ? stmt.year - 1 : stmt.year) : prevY
  const prevRange  = stmt ? billingPeriodRange(prevStmtM, prevStmtY, periodCard!.billing_day!) : null
  const prevStart  = prevRange ? prevRange.start : `${prevY}-${prevMStr}-01`
  const prevEndEx  = prevRange ? addDay(prevRange.end) : `${prevNextY}-${String(prevNextM).padStart(2, '0')}-01`

  // Ciclo de sueldo: gasto no-crédito e inversión REALES del mes calendario en
  // curso hasta hoy (no proyección/promedio — lo que ya pasó en este ciclo).
  const thisMonthStartStr = `${year}-${monthStr}-01`
  const nextMonthStartStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`

  // Ciclo de sueldo muestra el ciclo salario↔tarjeta ya COMPLETO y resuelto
  // (lastDueStatementRange: la factura cuyo vencimiento ya pasó), no el que
  // acaba de cerrar pero cuyo vencimiento sigue semanas en el futuro y cuyo
  // sueldo todavía no se registra. mainCreditCard se calcula acá, antes del
  // fetch grande, solo con paymentMethods, para saber qué mes de sueldo pedir.
  const creditCardsEarly  = ((paymentMethods ?? []) as PaymentMethod[])
    .filter(pm => pm.card_type === 'credit' && pm.billing_day)
  const mainCreditCard    = periodCard ?? creditCardsEarly[0] ?? null
  const mainCardDueDay    = (mainCreditCard as { payment_due_day?: number | null } | null)?.payment_due_day ?? null
  const fundingRange      = mainCreditCard
    ? (mainCardDueDay ? lastDueStatementRange(mainCreditCard.billing_day!, mainCardDueDay) : lastClosedStatementRange(mainCreditCard.billing_day!))
    : null
  const fundingMonth      = fundingRange?.month ?? month
  const fundingYear       = fundingRange?.year  ?? year

  const tripsOn = SHOW_TRIPS || (await getUserAccess())?.features.viajes === true
  // Las metas se administran en Ahorro; sin ese módulo, en Presupuesto
  const goalsHref = (await getUserAccess())?.features.ahorro ? '/inversiones?view=ahorro' : '/presupuesto'

  // "Para empezar": solo cuentas de menos de 30 días; cuenta gastos en total (no solo del mes).
  const accountAgeDays = (Date.now() - new Date(user!.created_at).getTime()) / 86_400_000
  const showStart = accountAgeDays <= 30
  const expenseTotal = showStart
    ? (await supabase.from('expenses').select('id', { count: 'exact', head: true }).eq('user_id', user!.id)).count ?? 0
    : 0

  const [
    { data: expenses },
    { data: budget },
    { data: categories },
    { data: recurring },
    { data: categoryBudgets },
    { data: allRecurringExpenses },
    { data: statementExpenses },
    { data: prevMonthExpenses },
    { data: lastIncome },
    { data: debitThisMonth },
    { data: usdDepositsThisMonth },
    nextTrip,
    tripsToSettle,
    { data: receivablesRaw },
    { data: goalsRaw }, { data: goalDeposits },
  ] = await Promise.all([
    supabase
      .from('expenses')
      .select('*, category:categories(*), payment_method:payment_methods(*), recurring_expense:recurring_expenses(id,name,domain)')
      .eq('user_id', user!.id)
      .gte('date', mainStart)
      .lt('date',  mainEndEx)
      .is('shared_expense_id', null)   // los viajes compartidos van fuera del presupuesto mensual
      .order('date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('budgets').select('amount, month, year')
      .eq('user_id', user!.id).order('year', { ascending: false }).order('month', { ascending: false }).limit(12),
    supabase.from('categories').select('*').eq('user_id', user!.id).order('sort_order'),
    supabase
      .from('recurring_expenses')
      .select('*, category:categories(*), payment_method:payment_methods(*)')
      .eq('user_id', user!.id).eq('is_active', true).order('billing_day'),
    supabase.from('category_budgets').select('*').eq('user_id', user!.id),
    supabase
      .from('expenses')
      .select('recurring_expense_id, date')
      .eq('user_id', user!.id)
      .not('recurring_expense_id', 'is', null)
      .gte('date', `${year - 10}-01-01`),
    supabase
      .from('expenses')
      .select('amount, card_extra, date, payment_method_id, payment_method:payment_methods(id, name, billing_day, card_type, domain)')
      .eq('user_id', user!.id)
      .gte('date', statementFetchStart)
      .lte('date', now.toISOString().split('T')[0]),
    supabase
      .from('expenses')
      .select('amount, date, category:categories(name, color, bg_color, icon)')
      .eq('user_id', user!.id)
      .gte('date', prevStart)
      .lt('date',  prevEndEx)
      .is('shared_expense_id', null),
    supabase
      .from('incomes')
      .select('amount, month, year')
      .eq('user_id', user!.id)
      .eq('month', fundingMonth)
      .eq('year',  fundingYear)
      .maybeSingle(),
    supabase
      .from('expenses')
      .select('amount, date, payment_method:payment_methods(card_type)')
      .eq('user_id', user!.id)
      .gte('date', thisMonthStartStr)
      .lt('date', nextMonthStartStr),
    supabase
      .from('usd_purchases')
      .select('total_paid_clp')
      .eq('user_id', user!.id)
      .eq('kind', 'deposit')
      .gte('purchase_date', thisMonthStartStr)
      .lt('purchase_date', nextMonthStartStr),
    getNextTrip(supabase, user!.id, dateStr),
    getTripsToSettle(supabase, user!.id, dateStr),
    // Por cobrar: lo que adelantaste con tu tarjeta por otras personas
    supabase
      .from('expense_receivables')
      .select('*, expense:expenses(description, date, payment_method_id)')
      .eq('user_id', user!.id)
      .is('received_at', null)
      .eq('forgiven', false)
      .order('created_at', { ascending: true }),
    // Metas de ahorro activas (ene 2027)
    supabase.from('savings_goals').select('id, name, target_amount, current_amount, target_date, icon, color')
      .eq('user_id', user!.id).eq('is_active', true).order('created_at').order('target_date'),
    supabase.from('term_deposits').select(GOAL_DEPOSIT_COLS).eq('user_id', user!.id),
  ])
  const goalTotals = withGoalTotals((goalsRaw ?? []) as GoalCardRow[], (goalDeposits ?? []) as GoalDeposit[], dateStr)
  const receivables = (receivablesRaw ?? []) as unknown as ReceivableWithExpense[]

  // ── Derivaciones ─────────────────────────────────────────────────────────
  const paidMap = (allRecurringExpenses ?? []).reduce<Record<string, number>>((acc, e) => {
    if (e.recurring_expense_id) acc[e.recurring_expense_id] = (acc[e.recurring_expense_id] ?? 0) + 1
    return acc
  }, {})
  const recurringWithCounts = ((recurring ?? []) as RecurringExpense[]).map(r => ({
    ...r,
    paid_installments: r.total_installments ? (paidMap[r.id] ?? 0) : r.paid_installments,
  }))

  const typedExpenses = (expenses ?? []) as ExpenseWithRelations[]
  const total         = typedExpenses.reduce((s, e) => s + e.amount, 0)

  // Presupuesto: en modo billing aplica el del mes del estado de cuenta
  type BudgetRow = { amount: number; month: number; year: number }
  const allBudgets   = (budget ?? []) as BudgetRow[]
  const budgetMonth  = stmt ? stmt.month : month
  const budgetYear   = stmt ? stmt.year : year
  const thisBudget   = allBudgets.find(b => b.month === budgetMonth && b.year === budgetYear)
  const budgetAmount = thisBudget?.amount ?? allBudgets[0]?.amount ?? null
  const progressPct   = budgetAmount ? Math.round((total / budgetAmount) * 100) : 0
  const isOver        = budgetAmount ? total > budgetAmount : false

  // Días del período (mes calendario o statement)
  const dayDiff = (a: string, b: string) =>
    Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86_400_000)
  const periodDays      = stmt ? dayDiff(stmt.start, stmt.end) + 1 : new Date(year, month, 0).getDate()
  const periodDayNumber = stmt ? Math.min(dayDiff(stmt.start, dateStr) + 1, periodDays) : todayDate

  // Período anterior — al mismo día (pro-rata)
  const prevCutoff = prevRange
    ? (() => { const c = new Date(prevRange.start + 'T12:00:00'); c.setDate(c.getDate() + periodDayNumber - 1)
        return `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}` })()
    : null
  const prevMonthSameDate = (prevMonthExpenses ?? []).filter(
    (e: { date: string }) => prevCutoff ? e.date <= prevCutoff : parseInt(e.date.split('-')[2]) <= todayDate
  )
  const prevTotal    = prevMonthSameDate.reduce((s: number, e: { amount: number }) => s + e.amount, 0)
  const deltaVsLast  = total > 0 && prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null
  const savings      = total > 0 && prevTotal > 0 ? prevTotal - total : null  // positivo = gasté menos
  const savingsPct   = savings !== null && prevTotal > 0 ? Math.round((savings / prevTotal) * 100) : null

  const catBudgetMap = new Map(
    ((categoryBudgets ?? []) as CategoryBudget[]).map(b => [b.category_id, b.amount])
  )

  // Resumen por categoría — top 6
  const byCat = typedExpenses.reduce<Record<string, {
    id: string; name: string; color: string; bg_color: string; icon: string; total: number
  }>>((acc, e) => {
    if (!e.category) return acc
    const id = e.category.id
    if (!acc[id]) acc[id] = { id, name: e.category.name, color: e.category.color, bg_color: e.category.bg_color, icon: e.category.icon, total: 0 }
    acc[id].total += e.amount
    return acc
  }, {})
  const catSummary = Object.values(byCat).sort((a, b) => b.total - a.total).slice(0, 6)

  const recurringByCatInicio: Record<string, number> = {}
  typedExpenses.forEach(e => {
    if (!e.category || !e.recurring_expense_id) return
    recurringByCatInicio[e.category.id] = (recurringByCatInicio[e.category.id] ?? 0) + e.amount
  })

  // Resumen rápido — SOLO categorías con límite definido.
  // Fix: antes incluía las categorías SIN límite como "dentro" siempre — eso
  // premiaba no definir límites ("8 de 10 dentro" con solo 3 categorías
  // realmente acotadas). El denominador ahora es catsConLimite, no allCats.
  const allCats       = (categories ?? []) as { id: string }[]
  const catsConLimite = allCats.filter(c => catBudgetMap.has(c.id))
  const catsDentro    = catsConLimite.filter(c => {
    const limit = catBudgetMap.get(c.id)!
    return (byCat[c.id]?.total ?? 0) <= limit
  }).length
  const catsExcedidas = catsConLimite.filter(c => {
    const limit = catBudgetMap.get(c.id)!
    return (byCat[c.id]?.total ?? 0) > limit
  }).length
  const allCatsWithBudget = allCats  // para el JSX existente

  // Saludo
  const hour           = now.getHours()
  const greeting       = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
  const GreetIcon      = hour < 19 ? Sun : Moon
  const greetIconColor = hour < 12 ? '#FBBF24' : hour < 19 ? '#F59E0B' : '#818CF8'
  const rawName        = profile?.display_name ?? user!.email ?? ''
  const displayName    = rawName.includes('@') ? rawName.split('@')[0] : rawName
  const dateLabelRaw   = now.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const dateLabel      = dateLabelRaw.charAt(0).toUpperCase() + dateLabelRaw.slice(1)
  const monthLabel     = now.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })
  const monthLabelCap  = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)

  // Cuenta regresiva al día de sueldo (configurable en Ajustes)
  const payday = (profile as { payday?: number | null } | null)?.payday ?? null
  const paydayIsLastBusinessDay = (paydayPrefRow as { payday_last_business_day?: boolean } | null)?.payday_last_business_day ?? false
  const hasMethod = ((paymentMethods ?? []) as PaymentMethod[]).length > 0
  const startCard = showStart && (expenseTotal === 0 || !hasMethod || !(payday || paydayIsLastBusinessDay))
    ? <GettingStartedCard hasExpense={expenseTotal > 0} hasMethod={hasMethod} hasPayday={!!(payday || paydayIsLastBusinessDay)}
        categories={(categories ?? []) as Category[]} paymentMethods={(paymentMethods ?? []) as PaymentMethod[]} />
    : null
  let daysToPayday: number | null = null
  if (paydayIsLastBusinessDay) {
    const dim = new Date(year, month, 0).getDate()
    const effectiveThis = lastBusinessDay(year, month)
    if (todayDate <= effectiveThis) {
      daysToPayday = effectiveThis - todayDate
    } else {
      const nextM = month === 12 ? 1 : month + 1
      const nextY = month === 12 ? year + 1 : year
      daysToPayday = (dim - todayDate) + lastBusinessDay(nextY, nextM)
    }
  } else if (payday) {
    const dim = new Date(year, month, 0).getDate()
    const effectivePayday = Math.min(payday, dim)  // ej: día 30 en febrero
    if (todayDate <= effectivePayday) {
      daysToPayday = effectivePayday - todayDate
    } else {
      const nextDim = new Date(year, month + 1, 0).getDate()
      daysToPayday = (dim - todayDate) + Math.min(payday, nextDim)
    }
  }
  const paydayLabel = daysToPayday === null ? null
    : daysToPayday === 0 ? '¡Hoy llega tu sueldo!'
    : daysToPayday === 1 ? 'Sueldo mañana'
    : `Sueldo en ${daysToPayday} días`

  // KPIs — sobre el período activo (mes calendario o statement)
  const daysElapsed   = periodDayNumber
  const daysInMonth   = periodDays
  const daysRemaining = periodDays - periodDayNumber
  const dailyAvg      = daysElapsed > 0 && total > 0 ? Math.round(total / daysElapsed) : 0

  // Labels del período para el hero
  const fmtShort = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')
  const gastadoLabel     = isBillingMode ? 'Gastado este período' : 'Gastado este mes'
  const periodWord       = isBillingMode ? 'este período' : 'este mes'
  const periodRangeLabel = stmt ? `${fmtShort(stmt.start)} – ${fmtShort(stmt.end)} · ${periodCard!.name}` : null

  // Estados de cuenta
  const creditCards = creditCardsEarly

  type StatementCard = {
    id: string; name: string; domain: string | null; billingDay: number
    statementMonth: number; statementYear: number
    opensOn: string; closesOn: string
    total: number; count: number
  }
  const statementCards: StatementCard[] = creditCards.map(card => {
    const range   = currentStatementRange(card.billing_day!)
    const inRange = (statementExpenses ?? []).filter(e => {
      if (e.payment_method_id !== card.id) return false
      const bp = billingPeriod(e.date, card.billing_day!)
      return bp.month === range.month && bp.year === range.year
    })
    return {
      id: card.id, name: card.name, domain: card.domain, billingDay: card.billing_day!,
      statementMonth: range.month, statementYear: range.year,
      opensOn: range.start, closesOn: range.end,
      // card_extra: lo que el banco cobra de más por gastos compartidos que pagaste tú
      total: sumCardAmounts(inRange),
      count: inRange.length,
    }
  }).filter(c => c.count > 0)

  // ── Ciclo de sueldo ─────────────────────────────────────────────────────
  // mainCreditCard y su estado YA CERRADO (lo que realmente hay que pagar,
  // con fecha de vencimiento concreta) ya se calcularon arriba como
  // fundingRange, antes del fetch grande, para poder pedir el sueldo del mes
  // correcto — se reutilizan acá en vez de recalcularlos.
  const cicloSueldoCard = mainCreditCard ? (() => {
    const range   = fundingRange!
    const inRange = (statementExpenses ?? []).filter(e => {
      if (e.payment_method_id !== mainCreditCard.id) return false
      const bp = billingPeriod(e.date, mainCreditCard.billing_day!)
      return bp.month === range.month && bp.year === range.year
    })
    const statementTotal = sumCardAmounts(inRange)
    const dueDate   = mainCardDueDay ? statementDueDate(range.month, range.year, mainCardDueDay) : null
    const daysToDue = dueDate ? daysBetween(dateStr, dueDate) : null
    return {
      id: mainCreditCard.id, name: mainCreditCard.name, domain: mainCreditCard.domain,
      statementTotal, closesOn: range.end, dueDate, daysToDue,
      statementMonth: range.month, statementYear: range.year,
    }
  })() : null

  const monthlyInvestGoal = (investGoalRow as { monthly_invest_goal?: number | null } | null)?.monthly_invest_goal ?? null

  // UX1 — cuando hay una sola tarjeta de crédito, su monto y vencimiento ya
  // están completos en Ciclo de sueldo: la card "Tarjeta {name} · Cupo usado"
  // aparte repetiría el mismo número. Con 2+ tarjetas, la lista se mantiene
  // (Ciclo de sueldo solo cubre la principal).
  const showSeparateStatementCards = !(statementCards.length === 1 && cicloSueldoCard !== null)

  // Sueldo que financia el ciclo mostrado: el ingreso registrado para
  // fundingMonth/fundingYear específicamente (no "el último que se haya
  // registrado alguna vez" — ese podría ser de un mes anterior cuyo sueldo ya
  // se gastó pagando el estado ANTERIOR, y reusarlo acá duplicaría plata que
  // ya no existe). Si todavía no registras el ingreso de ese mes, sueldo
  // queda en null y la card pide registrarlo en vez de mostrar un monto viejo.
  type IncomeRow = { amount: number; month: number; year: number }
  const fundingIncomeRow = lastIncome as IncomeRow | null
  const sueldoEstimado = fundingIncomeRow?.amount ?? null
  const sueldoMonthLabel = `de ${monthName(fundingMonth).slice(0, 3)}`

  type DebitExpenseRow = { amount: number; date: string; payment_method: { card_type: string } | { card_type: string }[] | null }
  const nonCreditExpensesThisMonth = ((debitThisMonth ?? []) as DebitExpenseRow[]).filter(e => {
    const pm = Array.isArray(e.payment_method) ? e.payment_method[0] : e.payment_method
    return (pm?.card_type ?? 'debit') !== 'credit'
  })
  const debitSpentThisMonth = nonCreditExpensesThisMonth.reduce((s, e) => s + e.amount, 0)
  const investedThisMonth   = ((usdDepositsThisMonth ?? []) as { total_paid_clp: number }[])
    .reduce((s, r) => s + r.total_paid_clp, 0)

  // Recurrentes ya pagados ESTE MES (tienen gasto registrado en expenses del mes actual)
  const paidThisMonthSet = new Set(
    typedExpenses.filter(e => e.recurring_expense_id).map(e => e.recurring_expense_id!)
  )

  // Recurrentes pagados el MES ANTERIOR (para detectar atrasos cross-month, ej: billing_day=29 y hoy=1)
  const paidPrevMonthSet = new Set(
    (allRecurringExpenses ?? [])
      .filter((e: { date: string; recurring_expense_id: string | null }) =>
        e.recurring_expense_id && e.date.startsWith(`${prevY}-${prevMStr}`)
      )
      .map((e: { recurring_expense_id: string }) => e.recurring_expense_id)
  )

  // Días en el mes anterior (para calcular daysLate cross-month)
  const lastDayOfPrevMonth = new Date(year, now.getMonth(), 0).getDate()

  // Recurrentes "cada N meses" (sep 2026, Comida Kida: se compra cada ~2
  // meses, no cada mes, y el monto varía — no es un cargo fijo). Estos NO
  // caen en un día fijo del mes: su vencimiento se ancla al último gasto
  // REAL registrado, no a billing_day. Ver lib/recurring-due.ts.
  const isIntervalItem = (r: { billing_month: number | null; interval_months: number }) =>
    r.billing_month === null && (r.interval_months ?? 1) > 1
  const lastPaidByItem: Record<string, string> = {}
  ;(allRecurringExpenses ?? []).forEach((e: { recurring_expense_id: string | null; date: string }) => {
    if (!e.recurring_expense_id) return
    const cur = lastPaidByItem[e.recurring_expense_id]
    if (!cur || e.date > cur) lastPaidByItem[e.recurring_expense_id] = e.date
  })

  // Atrasados: billing_day ya pasó este mes O en el mes anterior (primeros 15 días del nuevo mes)
  type PagoAtrasado = {
    id: string; name: string; amount: number; domain: string | null; daysLate: number
    category_id: string | null; payment_method_id: string | null
  }
  const atrasados: PagoAtrasado[] = recurringWithCounts
    .filter(r => r.is_active)
    // auto_register=true: el sistema lo registra solo — aunque el billing_day
    // ya pasó y el gasto todavía no existe (race con AutoRegister, que corre
    // client-side después del render, o un insert que falló silenciosamente
    // y no se reintenta hasta mañana), NO es "atrasado" para el usuario: él
    // no tiene que hacer nada. Mismo fix ya aplicado en /recurrentes
    // (overdueItems) — este cálculo de /inicio (atrasados) se había quedado
    // sin él y seguía mostrando "Pago atrasado" para Netflix pese a tener
    // Registrar automáticamente activado.
    .filter(r => !r.auto_register)
    .filter(r => {
      if (isIntervalItem(r)) {
        return intervalDueDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at, dateStr) !== null
      }
      if (r.billing_day < todayDate) {
        // Vencido en el ciclo del mes actual
        if (r.billing_month !== null && r.billing_month !== month) return false
        // Si fue reactivado DESPUÉS del billing_day de este mes → no es atraso (lo pausó a propósito)
        if (r.reactivated_at && new Date(r.reactivated_at) > new Date(year, month - 1, r.billing_day)) return false
        return !paidThisMonthSet.has(r.id)
      } else if (r.billing_day > todayDate && todayDate <= 15) {
        // billing_day > hoy: posible atraso del ciclo del mes anterior (cruce de mes)
        if (r.billing_month !== null && r.billing_month !== prevM) return false
        // Si fue reactivado DESPUÉS del billing_day del mes anterior → lo tenía pausado, no es atraso
        if (r.reactivated_at && new Date(r.reactivated_at) > new Date(prevY, prevM - 1, r.billing_day)) return false
        // Considerar pagado si está en julio O si el usuario lo pagó tarde en el mes actual
        return !paidPrevMonthSet.has(r.id) && !paidThisMonthSet.has(r.id)
      }
      return false
    })
    .map(r => {
      if (isIntervalItem(r)) {
        const due = intervalDueDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at, dateStr)!
        const daysLate = Math.round(
          (new Date(dateStr + 'T12:00:00').getTime() - new Date(due.date + 'T12:00:00').getTime()) / 86400000
        )
        return {
          id: r.id, name: r.name, amount: r.amount, domain: r.domain ?? null, daysLate,
          category_id: r.category_id ?? null, payment_method_id: r.payment_method_id ?? null,
        }
      }
      const daysLate = r.billing_day < todayDate
        ? todayDate - r.billing_day
        : (lastDayOfPrevMonth - r.billing_day) + todayDate
      return {
        id: r.id, name: r.name, amount: r.amount, domain: r.domain ?? null, daysLate,
        category_id: r.category_id ?? null, payment_method_id: r.payment_method_id ?? null,
      }
    })
    .sort((a, b) => b.daysLate - a.daysLate)

  // Próximos pagos (7 días) — excluye atrasados (ya cubiertos arriba)
  type ProximoPago = {
    id: string; name: string; amount: number; domain: string | null
    daysUntil: number; label: string; isToday: boolean
  }
  const proximosPagos: ProximoPago[] = recurringWithCounts
    .filter(r => r.is_active)
    .filter(r => {
      if (isIntervalItem(r)) {
        // Si está atrasado, ya aparece en la sección de arriba
        return intervalDueDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at, dateStr) === null
      }
      if (r.billing_month !== null && r.billing_month !== month) return false
      // Si está atrasado este mes, ya aparece en la sección de arriba
      if (r.billing_day < todayDate && !paidThisMonthSet.has(r.id)) return false
      // Si está atrasado del mes anterior (cruce de mes), también excluir
      if (r.billing_day > todayDate && todayDate <= 15 && !paidPrevMonthSet.has(r.id)) return false
      return true
    })
    .map(r => {
      if (isIntervalItem(r)) {
        const proj = projectedIntervalDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at)
        const daysUntil = Math.round(
          (new Date(proj.date + 'T12:00:00').getTime() - new Date(dateStr + 'T12:00:00').getTime()) / 86400000
        )
        const isToday = daysUntil === 0
        const projDay  = parseInt(proj.date.slice(8, 10), 10)
        const label    = isToday ? 'Hoy' : daysUntil === 1 ? 'Mañana' : `${projDay} ${monthName(proj.month).slice(0, 3)}`
        return { id: r.id, name: r.name, amount: r.amount, domain: r.domain ?? null, daysUntil, label, isToday }
      }
      let d = r.billing_day, m = month, y = year
      // Si ya fue pagado este mes → calcular próxima ocurrencia (mes siguiente),
      // sin importar si billing_day ya pasó o no. Bug reportado por Cas: pagó
      // "Corretaje departamento" (billing_day 5) el día 4, un día ANTES de su
      // fecha — quedaba registrado en paidThisMonthSet, pero el `&& d <=
      // todayDate` de antes solo rolleaba al mes siguiente cuando el pago
      // llegaba en la fecha o después. Pagar por adelantado dejaba el mismo
      // billing_day de este mes sin resolver, así que seguía apareciendo acá
      // como "Mañana · en 1 día" pese a estar ya pagado.
      if (paidThisMonthSet.has(r.id)) {
        m = month === 12 ? 1 : month + 1
        y = month === 12 ? year + 1 : year
      }
      const nextDate  = new Date(y, m - 1, d)
      const daysUntil = Math.round(
        (nextDate.getTime() - new Date(year, month - 1, todayDate).getTime()) / 86400000
      )
      const isToday = daysUntil === 0
      const label   = isToday ? 'Hoy' : daysUntil === 1 ? 'Mañana' : `${d} ${monthName(m).slice(0, 3)}`
      return { id: r.id, name: r.name, amount: r.amount, domain: r.domain ?? null, daysUntil, label, isToday }
    })
    .filter(r => r.daysUntil >= 0 && r.daysUntil <= 7)
    .sort((a, b) => a.daysUntil - b.daysUntil)

  // Cuotas/recurrentes cuyo día de cobro ya llegó este período pero que
  // todavía no tienen un gasto registrado (Cas, sep 2026: "esto es falso
  // porque cuando llegue el 24 se me van a cobrar todas las cosas que tengo
  // en cuotas de una" — el "gastado este mes" no las incluye hasta que se
  // registran, a veces con retraso — ver AutoRegister). Se muestra como un
  // segundo segmento, en amarillo más claro, para anticipar cuánto se va a
  // sumar sin contarlo todavía como gastado. Los "cada N meses" se calculan
  // aparte (misma lógica que atrasados: ancla al último pago real).
  // Mismas reglas de siempre, pero ahora devuelven la LISTA (no solo el total)
  // para poder abrir el detalle de la barra: qué cobros hay detrás de cada tramo.
  const toBarItem = (r: (typeof recurringWithCounts)[number], day: number): BarItem => ({
    id: r.id, name: r.name, amount: r.amount, day, domain: r.domain,
    installment: r.total_installments ? `cuota ${Math.min(r.paid_installments + 1, r.total_installments)} de ${r.total_installments}` : null,
  })
  const pendingItems: BarItem[] = [
    ...recurringWithCounts
      .filter(r => r.is_active && !isIntervalItem(r))
      .filter(r => r.billing_month === null || r.billing_month === month)
      .filter(r => r.billing_day <= todayDate)
      .filter(r => !paidThisMonthSet.has(r.id))
      .map(r => toBarItem(r, r.billing_day)),
    ...recurringWithCounts
      .filter(r => r.is_active && isIntervalItem(r))
      .flatMap(r => {
        const due = intervalDueDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at, dateStr)
        return due ? [toBarItem(r, Number(due.date.slice(8, 10)))] : []
      }),
  ].sort((x, y) => x.day - y.day)
  const pendingChargesAmount = pendingItems.reduce((s, i) => s + i.amount, 0)

  // Gastos recurrentes que TODAVÍA NO vencen este mes (billing_day futuro, o
  // "cada N meses" proyectado más adelante en el mes) — Cas, oct 2026: quiere
  // ver en la barra, con poca opacidad, cuánto de lo que queda del mes ya
  // está comprometido por cosas que se van a cobrar sí o sí (arriendo,
  // suscripciones), no solo lo ya vencido sin registrar (pendingChargesAmount,
  // arriba). Un tercer segmento, más sutil que ese, para no competir con él.
  const upcomingItems: BarItem[] = [
    ...recurringWithCounts
      .filter(r => r.is_active && !isIntervalItem(r))
      .filter(r => r.billing_month === null || r.billing_month === month)
      .filter(r => r.billing_day > todayDate)
      .filter(r => !paidThisMonthSet.has(r.id))
      .map(r => toBarItem(r, r.billing_day)),
    ...recurringWithCounts
      .filter(r => r.is_active && isIntervalItem(r))
      .filter(r => intervalDueDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at, dateStr) === null)
      .flatMap(r => {
        const proj = projectedIntervalDate(r.interval_months, lastPaidByItem[r.id] ?? null, r.created_at)
        return proj.month === month && proj.year === year ? [toBarItem(r, Number(proj.date.slice(8, 10)))] : []
      }),
  ].sort((x, y) => x.day - y.day)
  const upcomingChargesAmount = upcomingItems.reduce((s, i) => s + i.amount, 0)

  // Misma proyección que /analisis (lib/month-projection.ts)
  const recurringSpent = typedExpenses.reduce((s, e) => s + (e.recurring_expense_id ? e.amount : 0), 0)
  const projection = total > 0
    ? projectMonthEnd({
        variableSpent: total - recurringSpent,
        recurringSpent,
        stillDue: fixedStillDue((recurring ?? []) as RecurringExpense[], allRecurringExpenses ?? [], paidThisMonthSet, dateStr),
        day: daysElapsed,
        daysInPeriod: daysInMonth,
      })
    : null
  const projOverBudget = budgetAmount && projection !== null && projection > budgetAmount ? projection - budgetAmount : null

  const monthLabelForBar = `${monthName(month)} ${year}`

  // Mes sin gastos: el héroe mira hacia adelante y las listas vacías dan paso
  // al cierre del mes anterior.
  const emptyMonth = total === 0 && !stmt
  // El héroe ya lista los cobros: la tarjeta «Próximos pagos» los repetiría
  const fixedInHero = emptyMonth && pendingItems.length + upcomingItems.length > 0
  const monthStart = emptyMonth ? (
    <MonthStart month={monthName(month).toLowerCase()} budget={budgetAmount} fixed={[...pendingItems, ...upcomingItems]}
      today={todayDate} days={daysInMonth}
      payday={daysToPayday !== null && todayDate + daysToPayday <= daysInMonth ? todayDate + daysToPayday : null}
      categories={(categories ?? []) as Category[]} paymentMethods={(paymentMethods ?? []) as PaymentMethod[]} />
  ) : null

  const prevRows = (prevMonthExpenses ?? []) as unknown as { amount: number; category: Omit<RecapCategory, 'total'> | null }[]
  const prevAll = prevRows.reduce((s, e) => s + e.amount, 0)
  const prevByCat = prevRows.reduce<Record<string, RecapCategory>>((acc, e) => {
    if (!e.category) return acc
    acc[e.category.name] ??= { ...e.category, total: 0 }
    acc[e.category.name].total += e.amount
    return acc
  }, {})
  const recap = emptyMonth && prevAll > 0 ? (
    <MonthRecap month={monthName(prevM).toLowerCase()} total={prevAll}
      budget={allBudgets.find(b => b.month === prevM && b.year === (month === 1 ? year - 1 : year))?.amount ?? null}
      categories={Object.values(prevByCat).sort((a, b) => b.total - a.total).slice(0, 5)} />
  ) : null
  const usedPct    = Math.min(100, progressPct)
  const pendingPct = budgetAmount
    ? Math.max(0, Math.min(100 - usedPct, Math.round((pendingChargesAmount / budgetAmount) * 100)))
    : 0
  const upcomingPct = budgetAmount
    ? Math.max(0, Math.min(100 - usedPct - pendingPct, Math.round((upcomingChargesAmount / budgetAmount) * 100)))
    : 0

  // ── Helpers ───────────────────────────────────────────────────────────────
  const StatementCardList = () => (
    <div className="card-flat overflow-hidden">
      {statementCards.map((card, i) => {
        const openDate  = new Date(card.opensOn  + 'T12:00:00')
        const closeDate = new Date(card.closesOn + 'T12:00:00')
        const fmt = (d: Date) => d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })
        const today0   = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const close0   = new Date(closeDate.getFullYear(), closeDate.getMonth(), closeDate.getDate())
        const daysLeft = Math.round((close0.getTime() - today0.getTime()) / 86_400_000)
        const daysLabel = daysLeft === 0 ? 'Cierra hoy'
          : daysLeft === 1 ? 'Cierra mañana'
          : daysLeft > 0   ? `Cierra en ${daysLeft}d`
          : 'Cerrado'
        return (
          <Link
            key={card.id}
            href={`/cuenta/${card.id}`}
            className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:opacity-80"
          >
            <ServiceLogo domain={card.domain} name={card.name} size={36} className="flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{card.name}</p>
              <p className="text-xs" style={{ color: 'var(--ink-3)' }}>{fmt(openDate)} – {fmt(closeDate)}</p>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{formatCLP(card.total)}</p>
              <p className="text-[11px] font-semibold" style={{ color: daysLeft <= 3 && daysLeft >= 0 ? 'var(--gold-ink)' : 'var(--ink-2)' }}>{daysLabel}</p>
            </div>
            <ArrowRight className="w-3.5 h-3.5 flex-shrink-0 ml-1" style={{ color: 'var(--ink-3)' }} />
          </Link>
        )
      })}
    </div>
  )

  const CategoryRows = ({ mobile = false }: { mobile?: boolean }) => {
    const maxCatTotal = catSummary[0]?.total ?? 1
    return (
      <>
        {catSummary.map((c, i) => {
          const limit        = catBudgetMap.get(c.id) ?? null
          const catPct       = limit ? Math.min(100, Math.round((c.total / limit) * 100)) : Math.round((c.total / maxCatTotal) * 100)
          const over         = limit ? c.total > limit : false
          const overPct      = limit && over ? Math.round(((c.total - limit) / limit) * 100) : 0
          const recurringAmt = recurringByCatInicio[c.id] ?? 0
          const isAllRec     = recurringAmt > 0 && recurringAmt >= c.total
          const mildOver     = over && !isAllRec && overPct < 15
          const hardOver     = over && !isAllRec && overPct >= 15
          const barColor     = isAllRec && over ? c.color : hardOver ? 'var(--coral)' : mildOver ? 'var(--gold)' : limit && catPct >= 80 ? 'var(--gold)' : c.color
          const status       = isAllRec && over ? 'Gasto fijo' : hardOver ? `+${formatCLP(c.total - limit!)} sobre` : mildOver ? `+${overPct}% · cuidado` : limit ? `${catPct}% de ${formatCLP(limit)}` : 'Sin límite'
          const statusColor  = hardOver ? 'var(--coral-ink)' : mildOver ? 'var(--gold-ink)' : 'var(--ink-2)'
          return (
            <Link
              key={c.id}
              href={`/analisis/${c.id}?month=${month}&year=${year}`}
              className="flex items-center gap-3 px-4 py-3.5 lg:py-4 transition-opacity hover:opacity-80 active:opacity-70"
            >
              <div
                className="w-10 h-10 lg:w-9 lg:h-9 rounded-xl flex items-center justify-center flex-shrink-0 cat-icon-bg"
                style={{ '--cat-bg': c.bg_color, '--cat-color': c.color } as React.CSSProperties}
              >
                {isEmoji(c.icon)
                  ? <span className="text-lg lg:text-sm">{c.icon}</span>
                  : (() => { const Icon = getCategoryIcon(c.icon); return <Icon className="w-5 h-5 lg:w-4 lg:h-4" style={{ color: c.color }} /> })()
                }
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <p className="text-[14px] font-semibold truncate" style={{ color: 'var(--ink)' }}>{c.name}</p>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[14px] font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{formatCLP(c.total)}</p>
                    {mobile && <p className="text-[11px] font-semibold" style={{ color: statusColor }}>{status}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="progress-track flex-1 h-1.5 rounded-full overflow-hidden" style={{ '--bar-color': barColor } as React.CSSProperties}>
                    <div className="h-full rounded-full rc-grow" style={{ width: `${catPct}%`, backgroundColor: barColor, ['--d' as string]: `${Math.min(i, 5) * 30}ms` }} />
                  </div>
                  {!mobile && <p className="text-[11px] font-semibold flex-shrink-0 w-32 text-right" style={{ color: statusColor }}>{status}</p>}
                </div>
              </div>
            </Link>
          )
        })}
      </>
    )
  }

  // Filas tocables: abren el mismo detalle que Historial (ver, editar, eliminar, cobrar).
  const RecentRows = ({ limit, mobile = false }: { limit: number; mobile?: boolean }) => (
    <ExpenseList variant="compact" mobile={mobile} todayStr={dateStr} expenses={typedExpenses.slice(0, limit)} />
  )

  const atrasadosUserId = user!.id

  const ProximosPagosList = () => (
    <div className="card-flat overflow-hidden">
      {proximosPagos.map((r, i) => (
        <div key={r.id} className="flex items-center gap-3 px-4 py-3">
          <ServiceLogo domain={r.domain} name={r.name} size={32} className="flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>{r.name}</p>
            <p className="text-[11px] font-semibold" style={{ color: r.isToday ? 'var(--coral-ink)' : r.daysUntil <= 3 ? 'var(--gold-ink)' : 'var(--ink-2)' }}>
              {r.isToday ? 'Hoy' : `${r.label} · en ${r.daysUntil} día${r.daysUntil !== 1 ? 's' : ''}`}
            </p>
          </div>
          <p className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(r.amount)}</p>
        </div>
      ))}
    </div>
  )

  return (
    <>
      {/* Invitaciones a viajes sin responder: se ven al entrar y se responden acá mismo. */}
      <Suspense fallback={null}><PendingTripInvites userId={user!.id} /></Suspense>
      <div className="px-4 lg:px-8 pt-2 lg:pt-6 pb-2">

        {/* ══════════════════════ DESKTOP (≥ lg) ══════════════════════ */}

        {/* ── Header desktop ── */}
        <div className="hidden lg:flex items-center justify-between mb-5">
          <div>
            <h1 className="font-display text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--ink)' }}>
              ¡{greeting}, {displayName}!
              <GreetIcon className="w-5 h-5 flex-shrink-0" style={{ color: greetIconColor }} />
            </h1>
            <p className="text-sm mt-0.5" style={{ color: 'var(--ink-3)' }}>{dateLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Payday badge */}
            {paydayLabel && (
              <div
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold"
                style={{ background: 'var(--surface)', color: daysToPayday === 0 ? 'var(--mint-ink)' : 'var(--ink-2)' }}
              >
                <Wallet className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--mint-ink)' }} />
                {paydayLabel}
              </div>
            )}
            {/* Month badge */}
            <div
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold"
              style={{ background: 'var(--surface)', color: 'var(--ink-2)' }}
            >
              <Calendar className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--primary)' }} />
              {monthLabelCap}
            </div>
          </div>
        </div>

        {/* ── Hero (UX1: absorbe las 4 KPI cards — una sola fuente de verdad,
            no dos números distintos para "cuánto te queda") ── */}
        <div className="hidden lg:block mb-5">

          {/* Hero card */}
          <div className="hero-gradient rounded-3xl px-8 py-7 text-white flex flex-col justify-between" style={{ minHeight: '190px' }}>
            {monthStart ?? (total === 0 ? (
              /* ── Empty state hero ── */
              <div className="flex flex-col gap-5">
                <div className="flex items-start justify-between gap-6">
                  <div>
                    <p className="text-sm text-white font-medium mb-2">{gastadoLabel}</p>
                    <p className="text-6xl font-extrabold text-white tabular-nums leading-none tracking-tight">$0</p>
                    <p className="text-sm text-white mt-2">
                      {budgetAmount
                        ? `Tienes ${formatCLP(budgetAmount)} disponibles ${periodWord}`
                        : 'Aún no hay gastos registrados'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 pt-4">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(255,255,255,0.15)' }}>
                    <Zap className="w-4 h-4 text-white" />
                  </div>
                  <p className="text-sm text-white">
                    ¡Nuevo mes! Registra tu primer gasto para empezar a hacer seguimiento.
                  </p>
                </div>
              </div>
            ) : (
              /* ── Normal state hero ── */
              <>
                {/* Top row: gastado + te quedan / por día */}
                <div className="flex items-start justify-between gap-6">
                  <div>
                    <p className="text-sm text-white font-medium mb-2">{gastadoLabel}</p>
                    <p className="text-6xl font-extrabold text-white tabular-nums leading-none tracking-tight"><FlipNumber value={total}>{formatCLP(total)}</FlipNumber></p>
                    <p className="text-sm text-white mt-2">
                      {budgetAmount ? `de ${formatCLP(budgetAmount)} presupuestado` : `${typedExpenses.length} gasto${typedExpenses.length !== 1 ? 's' : ''} registrado${typedExpenses.length !== 1 ? 's' : ''}`}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm text-white font-medium mb-2 flex items-center justify-end gap-1">
                      {budgetAmount && isOver && <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />}
                      {budgetAmount ? (isOver ? 'Sobre el límite' : 'Te quedan') : 'Por día'}
                      {budgetAmount && (
                        <InfoTap
                          explanation="Te quedan = tu presupuesto del período menos lo que ya gastaste."
                          color="#fff"
                        />
                      )}
                    </p>
                    <p className="text-3xl font-bold leading-none"
                      style={{ color: '#fff' }}>
                      <FlipNumber value={total}>
                        {budgetAmount
                          ? (isOver ? `+${formatCLP(total - budgetAmount)}` : formatCLP(budgetAmount - total))
                          : formatCLP(dailyAvg)}
                      </FlipNumber>
                    </p>
                  </div>
                </div>

                {/* Barra de presupuesto (con budget) o días info (sin budget) */}
                <div className="mt-7">
                  {budgetAmount ? (
                    <>
                      <BudgetBarDetail
                        pending={pendingItems} upcoming={upcomingItems}
                        layout="inline" progressPct={progressPct} daysRemaining={daysRemaining} isOver={isOver}
                        monthLabel={monthLabelForBar}
                        bar={(
                      <div className="h-3 rounded-full overflow-hidden flex" role="progressbar" aria-label="Presupuesto usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPct} style={{ background: 'rgba(255,255,255,0.18)' }}>
                        <div
                          className="h-full rc-grow-seg"
                          style={{
                            width: `${usedPct}%`,
                            backgroundColor: isOver ? 'var(--coral-on-brand)' : 'var(--gold-on-brand)',
                          }}
                        />
                        {!isOver && pendingPct > 0 && (
                          <div className="h-full rc-grow-seg" style={{ width: `${pendingPct}%`, backgroundColor: 'color-mix(in srgb, var(--gold-on-brand) 45%, transparent)', ['--d' as string]: '60ms' }} />
                        )}
                        {!isOver && upcomingPct > 0 && (
                          <div className="h-full rc-grow-seg" style={{ width: `${upcomingPct}%`, backgroundColor: 'rgba(255,255,255,0.22)', ['--d' as string]: '110ms' }} />
                        )}
                      </div>
                        )}
                      />
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span className="text-xs text-white">Día {daysElapsed} de {daysInMonth}{periodRangeLabel ? ` · ${periodRangeLabel}` : ''}</span>
                      <span className="text-xs text-white">{daysRemaining} días restantes</span>
                    </div>
                  )}
                </div>

                {/* Fila secundaria — por día · proyección · vs mes anterior.
                    Antes eran 3 de las 4 KPI cards aparte (la 4ª, "Disponible",
                    repetía el mismo número que "Te quedan" arriba — se elimina
                    sin pérdida de información, UX1). */}
                <div className="flex items-center gap-6 mt-5 pt-5">
                  <div className="min-w-0">
                    <p className="text-xs text-white font-medium flex items-center gap-1">
                      Proyección
                      {projOverBudget && <AlertTriangle className="w-3 h-3 flex-shrink-0 text-white" />}
                      <InfoTap
                        explanation="Proyección = lo que ya gastaste en variables prorrateado a fin de mes, más los fijos que aún faltan por registrar."
                        color="#fff"
                      />
                    </p>
                    <p className="text-sm font-bold mt-1 tabular-nums" style={{ color: 'white' }}>
                      {projection !== null ? formatCLP(projection) : '—'}
                    </p>
                  </div>
                  <div className="w-px h-8 flex-shrink-0" style={{ background: 'rgba(255,255,255,0.14)' }} />
                  <div className="min-w-0">
                    <p className="text-xs text-white font-medium flex items-center gap-1">
                      Vs. {monthName(prevM).slice(0, 3)}
                      <InfoTap explanation="Compara el gasto hasta hoy con el mismo día del mes pasado (no el mes completo)." color="#fff" />
                    </p>
                    {deltaVsLast !== null ? (
                      <p className="text-sm font-bold mt-1 tabular-nums text-white flex items-center gap-1">
                        {deltaVsLast !== 0 && (deltaVsLast < 0 ? <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />)}
                        <span className="sr-only">{deltaVsLast < 0 ? 'Bajó' : deltaVsLast > 0 ? 'Subió' : 'Sin cambio'}</span>
                        {Math.abs(deltaVsLast)}% <span className="font-medium text-white">· {formatCLP(Math.abs(total - prevTotal))}</span>
                      </p>
                    ) : (
                      <p className="text-sm font-bold mt-1" style={{ color: '#fff' }}>—</p>
                    )}
                  </div>
                </div>
              </>
            ))}
          </div>
        </div>

        {/* ── Grid 3 columnas desktop ── */}
        <div className="hidden lg:grid gap-5 items-start" style={{ gridTemplateColumns: '1fr 1fr 310px' }}>

          {recap ? <div style={{ gridColumn: '1 / span 2' }}>{recap}</div> : <>
          {/* Col 1 — Últimos gastos */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>Últimos gastos</h2>
              <div className="flex items-center gap-2">
                {typedExpenses.length > 0 && (
                  <Link href="/historial" className="text-sm font-semibold hover:opacity-70 transition-opacity" style={{ color: 'var(--primary)' }}>Ver todo</Link>
                )}
                <AddExpenseInline
                  categories={(categories ?? []) as Category[]}
                  paymentMethods={(paymentMethods ?? []) as PaymentMethod[]}
                />
              </div>
            </div>
            <div className="card-flat overflow-hidden">
              {typedExpenses.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center px-6 py-10">
                  <p className="text-sm" style={{ color: 'var(--ink-3)' }}>
                    Registra un gasto y aparecerá aquí al instante.
                  </p>
                </div>
              ) : (
                <RecentRows limit={8} />
              )}
            </div>
          </div>

          {/* Col 2 — Categorías */}
          {catSummary.length === 0 ? (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>Por categoría</h2>
              </div>
              <div
                className="card-flat flex flex-col items-center justify-center text-center px-6 py-12"
              >
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4"
                  style={{ background: 'var(--primary-soft)' }}
                >
                  <BarChart3 className="w-7 h-7" style={{ color: 'var(--primary)' }} />
                </div>
                <p className="text-sm font-bold mb-1" style={{ color: 'var(--ink)' }}>Sin gastos este mes</p>
                <p className="text-xs leading-relaxed mb-5" style={{ color: 'var(--ink-3)' }}>
                  Cuando registres tu primer gasto, aquí verás el desglose por categoría.
                </p>
                <EmptyStateCTA
                  categories={(categories ?? []) as Category[]}
                  paymentMethods={(paymentMethods ?? []) as PaymentMethod[]}
                />
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>Por categoría</h2>
                  {catsConLimite.length > 0 && (
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--ink-3)' }}>
                      <span style={{ color: 'var(--mint-ink)' }}>{catsDentro} dentro</span>
                      {catsExcedidas > 0 && <> · <span style={{ color: 'var(--coral-ink)' }}>{catsExcedidas} excedidas</span></>}
                      {' '}de {catsConLimite.length} con límite
                    </p>
                  )}
                </div>
                <Link href="/analisis" className="text-sm font-semibold hover:opacity-70 transition-opacity flex-shrink-0" style={{ color: 'var(--primary)' }}>Ver análisis</Link>
              </div>
              <div className="card-flat overflow-hidden">
                <CategoryRows />
              </div>
            </div>
          )}

          </>}

          {/* Col 3 — Próximos pagos + Resumen rápido (siempre en col 3) */}
          <div className="space-y-4" style={{ gridColumn: '3' }}>

            {/* ── Pago(s) atrasado(s) ── */}
            {atrasados.length > 0 && (
              <div className="card-flat overflow-hidden" style={{ background: 'rgba(255,111,97,0.10)' }}>
                <div className="flex items-center gap-2 px-4 py-3">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--coral-ink)' }} />
                  <h2 className="text-sm font-bold" style={{ color: 'var(--coral-ink)' }}>
                    {atrasados.every(r => r.daysLate === 0) ? 'Por pagar hoy' : atrasados.length === 1 ? 'Pago atrasado' : `${atrasados.length} pagos atrasados`}
                  </h2>
                </div>
                {atrasados.map((r, i) => (
                  <OverduePaySheet
                    key={r.id}
                    atrasado={r}
                    userId={atrasadosUserId}
                    dateStr={dateStr}
                    borderTop={i > 0}
                    firstItem={false}
                  />
                ))}
                {atrasados.length === 1 && (
                  <OverduePaySheet
                    atrasado={atrasados[0]}
                    userId={atrasadosUserId}
                    dateStr={dateStr}
                    buttonOnly
                  />
                )}
              </div>
            )}

            {startCard}
          {tripsOn && tripsToSettle.length > 0 && <TripSettleChips trips={tripsToSettle} />}
            {tripsOn && nextTrip && <NextTripCard trip={nextTrip} />}

            <SavingsGoalsCard goals={goalTotals} today={dateStr} manageHref={goalsHref} />

            {/* ── Ciclo de sueldo ── */}
            <CicloSueldo
              sueldo={sueldoEstimado}
              sueldoMonthLabel={sueldoMonthLabel}
              card={cicloSueldoCard}
              investGoal={monthlyInvestGoal}
              investedThisMonth={investedThisMonth}
              debitSpentThisMonth={debitSpentThisMonth}
            />

            <ReceivablesCard rows={receivables} paymentMethods={(paymentMethods ?? []) as PaymentMethod[]} today={dateStr} />

            {/* ── Tarjeta(s) de crédito — oculta si Ciclo de sueldo ya la cubre ── */}
            {showSeparateStatementCards && statementCards.length > 0 && (
              <div className="space-y-3">
                {statementCards.map(card => {
                  const closeDate = new Date(card.closesOn + 'T12:00:00')
                  const today0   = new Date(now.getFullYear(), now.getMonth(), now.getDate())
                  const close0   = new Date(closeDate.getFullYear(), closeDate.getMonth(), closeDate.getDate())
                  const daysLeft = Math.round((close0.getTime() - today0.getTime()) / 86_400_000)
                  const daysLabel = daysLeft === 0 ? 'Cierra hoy'
                    : daysLeft === 1 ? 'Cierra mañana'
                    : daysLeft > 0   ? `Cierra en ${daysLeft} días`
                    : 'Cerrado'
                  const urgentColor = daysLeft <= 3 && daysLeft >= 0 ? 'var(--gold-ink)' : 'var(--ink-3)'
                  return (
                    <div key={card.id} className="card-flat p-4">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Tarjeta {card.name}</p>
                        <Link href={`/cuenta/${card.id}`} className="text-xs font-semibold hover:opacity-70 transition-opacity" style={{ color: 'var(--primary)' }}>Ver</Link>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'var(--surface-2)' }}>
                          <CreditCard className="w-4 h-4" style={{ color: 'var(--ink-3)' }} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold leading-tight flex items-center gap-1" style={{ color: 'var(--ink)' }}>
                            Cupo usado
                            <InfoTap explanation="Acumulado del período que todavía está abierto — no es la factura por pagar. Si ves un monto distinto en Ciclo de sueldo, ese es el estado de cuenta ya cerrado." />
                          </p>
                          <p className="text-xs mt-0.5" style={{ color: urgentColor }}>Período abierto · {daysLabel}</p>
                        </div>
                        <p className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>
                          {formatCLP(card.total)}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* ── Próximos pagos ── */}
            {!fixedInHero && proximosPagos.length > 0 && (
              <div className="card-flat p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Próximos pagos</h2>
                  <Link href="/recurrentes?view=calendar" className="text-xs font-semibold hover:opacity-70 transition-opacity" style={{ color: 'var(--primary)' }}>Ver todo</Link>
                </div>
                <div className="space-y-3.5">
                  {proximosPagos.map(r => (
                    <div key={r.id} className="flex items-center gap-3">
                      <ServiceLogo domain={r.domain} name={r.name} size={36} className="flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate leading-tight" style={{ color: 'var(--ink)' }}>{r.name}</p>
                        <p className="text-xs mt-0.5" style={{ color: r.isToday ? 'var(--coral-ink)' : r.daysUntil <= 3 ? 'var(--gold-ink)' : 'var(--ink-3)' }}>
                          {r.isToday ? 'Hoy' : `${r.label} · en ${r.daysUntil} día${r.daysUntil !== 1 ? 's' : ''}`}
                        </p>
                      </div>
                      <p className="text-sm font-bold tabular-nums flex-shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(r.amount)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
        {/* ══ FIN DESKTOP ══ */}
        {/* UX1: "Resumen rápido" se eliminó — N dentro/M excedidas ahora es el
            subtítulo de "Por categoría" (col 1); "Gastos del mes" y "Categoría
            top" ya son visibles de un vistazo en esa misma lista. */}


        {/* ══════════════════════ MOBILE (< lg) ══════════════════════ */}
        <div className="lg:hidden space-y-4">

          {/* Hero mobile */}
          {/* ── Hero mobile ── */}
          <div className="hero-gradient rounded-3xl px-5 pt-5 pb-4 text-white flex flex-col" style={{ gap: '0' }}>

            {/* Saludo */}
            <div className="flex items-center justify-between gap-2 mb-4">
              <p className="text-base font-bold text-white flex items-center gap-2 min-w-0">
                {greeting}, {displayName}
                <GreetIcon className="w-4 h-4 flex-shrink-0" style={{ color: greetIconColor }} />
              </p>
              {paydayLabel && (
                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full flex-shrink-0"
                  style={{ background: 'rgba(255,255,255,0.15)', color: daysToPayday === 0 ? 'var(--mint-on-brand)' : 'rgba(255,255,255,0.85)' }}>
                  {paydayLabel}
                </span>
              )}
            </div>

            {/* Monto + Te quedan */}
            {monthStart ?? (total === 0 ? (
              /* ── Empty state mobile ── */
              <>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <p className="text-xs text-white font-medium mb-1">{gastadoLabel}</p>
                    <p className="text-4xl font-extrabold text-white tabular-nums leading-none tracking-tight">$0</p>
                    <p className="text-xs text-white mt-1.5">
                      {budgetAmount ? `Tienes ${formatCLP(budgetAmount)} disponibles ${periodWord}` : 'Sin gastos aún'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-2xl" style={{ background: 'rgba(255,255,255,0.12)' }}>
                  <Zap className="w-3.5 h-3.5 text-white flex-shrink-0" />
                  <p className="text-xs text-white">Registra tu primer gasto del mes</p>
                </div>
              </>
            ) : (
              /* ── Normal state mobile ── */
              <>
                <div className="flex items-start justify-between gap-3 mb-1">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-white font-medium mb-1">{gastadoLabel}</p>
                    <p className="text-4xl font-extrabold text-white tabular-nums leading-none tracking-tight">
                      <FlipNumber value={total}>{formatCLP(total)}</FlipNumber>
                    </p>
                    {budgetAmount && (
                      <p className="text-xs text-white mt-1.5">de {formatCLP(budgetAmount)} presupuestado</p>
                    )}
                  </div>
                  {budgetAmount && (
                    <div className="text-right flex-shrink-0">
                      <p className="text-xs text-white font-medium mb-1 flex items-center justify-end gap-1">
                        {isOver && <AlertTriangle className="w-3 h-3 flex-shrink-0" />}
                        {isOver ? 'Sobre el límite' : 'Te quedan'}
                        <InfoTap
                          explanation="Te quedan = tu presupuesto del período menos lo que ya gastaste."
                          color="#fff"
                        />
                      </p>
                      <p className="text-2xl font-extrabold leading-none tabular-nums"
                        style={{ color: '#fff' }}>
                        <FlipNumber value={total}>{isOver ? `+${formatCLP(total - budgetAmount)}` : formatCLP(budgetAmount - total)}</FlipNumber>
                      </p>
                    </div>
                  )}
                </div>

                {/* Barra de presupuesto */}
                {budgetAmount && (
                  <div className="mt-4 mb-4">
                    <BudgetBarDetail
                      pending={pendingItems} upcoming={upcomingItems}
                      layout="stacked" progressPct={progressPct} daysRemaining={daysRemaining} isOver={isOver}
                      monthLabel={monthLabelForBar}
                      bar={(
                    <div className="h-2 bg-white/15 rounded-full overflow-hidden flex" role="progressbar" aria-label="Presupuesto usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPct}>
                      <div className="h-full rc-grow-seg" style={{
                        width: `${usedPct}%`,
                        backgroundColor: isOver ? 'var(--coral-on-brand)' : 'var(--gold-on-brand)',
                      }} />
                      {!isOver && pendingPct > 0 && (
                        <div className="h-full rc-grow-seg" style={{ width: `${pendingPct}%`, backgroundColor: 'color-mix(in srgb, var(--gold-on-brand) 45%, transparent)', ['--d' as string]: '60ms' }} />
                      )}
                      {!isOver && upcomingPct > 0 && (
                        <div className="h-full rc-grow-seg" style={{ width: `${upcomingPct}%`, backgroundColor: 'rgba(255,255,255,0.22)', ['--d' as string]: '110ms' }} />
                      )}
                    </div>
                      )}
                    />
                  </div>
                )}

                {/* Chips: Por día + Proyección */}
                <div className="flex gap-2 mt-1">
                  {budgetAmount && deltaVsLast !== null ? (
                    <div className="flex-1 bg-white/15 rounded-2xl px-4 py-3">
                      <p className="text-[11px] text-white font-semibold mb-1 flex items-center gap-1">
                        Vs. {monthName(prevM).slice(0, 3)}
                        <InfoTap explanation="Compara el gasto hasta hoy con el mismo día del mes pasado (no el mes completo)." color="#fff" />
                      </p>
                      <p className="text-base font-extrabold tabular-nums text-white flex items-center gap-1">
                        {deltaVsLast !== 0 && (deltaVsLast < 0 ? <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" /> : <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />)}
                        <span className="sr-only">{deltaVsLast < 0 ? 'Bajó' : deltaVsLast > 0 ? 'Subió' : 'Sin cambio'}</span>
                        {Math.abs(deltaVsLast)}%
                      </p>
                    </div>
                  ) : (
                    <div className="flex-1 bg-white/15 rounded-2xl px-4 py-3">
                      <p className="text-[11px] text-white font-semibold mb-1">Por día</p>
                      <p className="text-base font-extrabold tabular-nums text-white">{formatCLP(dailyAvg)}</p>
                    </div>
                  )}
                  <div className="flex-1 rounded-2xl px-4 py-3"
                    style={{ background: projOverBudget ? 'rgba(14,42,82,0.30)' : 'rgba(255,255,255,0.15)' }}>
                    <p className="text-[11px] font-semibold mb-1 flex items-center gap-1 text-white">
                      Proyección
                      {projOverBudget && <AlertTriangle className="w-3 h-3 flex-shrink-0 text-white" />}
                      <InfoTap
                        explanation="Proyección = lo que ya gastaste en variables prorrateado a fin de mes, más los fijos que aún faltan por registrar."
                        color="#fff"
                      />
                    </p>
                    <p className="text-base font-extrabold tabular-nums"
                      style={{ color: 'white' }}>
                      {projection !== null ? formatCLP(projection) : '—'}
                    </p>
                  </div>
                </div>

                {/* Vs. mes anterior — antes solo vivía en el KPI grid de desktop */}
                {deltaVsLast !== null && !budgetAmount && (
                  <p className="text-xs text-white mt-3 flex items-center gap-1">
                    <span className="font-bold text-white inline-flex items-center gap-0.5">
                      {deltaVsLast !== 0 && (deltaVsLast < 0 ? <ArrowDown className="w-3 h-3" aria-hidden="true" /> : <ArrowUp className="w-3 h-3" aria-hidden="true" />)}
                      <span className="sr-only">{deltaVsLast < 0 ? 'Bajó' : deltaVsLast > 0 ? 'Subió' : 'Sin cambio'}</span>
                      {Math.abs(deltaVsLast)}%
                    </span>
                    {' '}vs. {monthName(prevM).slice(0, 3)} · {formatCLP(Math.abs(total - prevTotal))}
                    <InfoTap explanation="Compara el gasto hasta hoy con el mismo día del mes pasado (no el mes completo)." color="#fff" />
                  </p>
                )}
              </>
            ))}
          </div>

          {/* Pagos atrasados mobile — justo después del hero: es la única
              señal "requiere acción hoy" de la página, y en el escritorio ya
              aparece cerca del tope de su columna. No debería quedar varias
              secciones más abajo solo porque acá hay más para desplazar. */}
          {atrasados.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 mb-2.5">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--coral-ink)' }} />
                <h2 className="text-sm font-bold" style={{ color: 'var(--coral-ink)' }}>Pagos atrasados</h2>
              </div>
              <div className="card-flat overflow-hidden" style={{ background: 'rgba(255,111,97,0.10)' }}>
                {atrasados.map((r, i) => (
                  <OverduePaySheet
                    key={r.id}
                    atrasado={r}
                    userId={atrasadosUserId}
                    dateStr={dateStr}
                    borderTop={i > 0}
                    firstItem={i === 0}
                  />
                ))}
              </div>
            </div>
          )}

          {recap}

          {startCard}
          {tripsOn && tripsToSettle.length > 0 && <TripSettleChips trips={tripsToSettle} />}
            {tripsOn && nextTrip && <NextTripCard trip={nextTrip} />}

          <SavingsGoalsCard goals={goalTotals} today={dateStr} manageHref={goalsHref} />

          {/* Ciclo de sueldo mobile */}
          <CicloSueldo
            sueldo={sueldoEstimado}
            sueldoMonthLabel={sueldoMonthLabel}
            card={cicloSueldoCard}
            investGoal={monthlyInvestGoal}
            investedThisMonth={investedThisMonth}
            debitSpentThisMonth={debitSpentThisMonth}
          />

          <ReceivablesCard rows={receivables} paymentMethods={(paymentMethods ?? []) as PaymentMethod[]} today={dateStr} />

          {/* Estado de cuenta mobile — oculto si Ciclo de sueldo ya la cubre */}
          {showSeparateStatementCards && statementCards.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--ink-2)' }}>
                  <CreditCard className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} />
                  Cupo usado · período abierto
                  <InfoTap explanation="Acumulado del período todavía abierto — no es la factura por pagar. Si ves otro monto en Ciclo de sueldo, ese es el estado de cuenta ya cerrado." />
                </h2>
                <Link href="/historial?view=billing" className="text-sm font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3" style={{ color: 'var(--primary)' }}>Ver detalle</Link>
              </div>
              <StatementCardList />
            </div>
          )}

          {/* Por categoría mobile — lista completa (igual que desktop) */}
          {catSummary.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <div>
                  <h2 className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>Por categoría</h2>
                  {catsConLimite.length > 0 && (
                    <p className="text-[11px] mt-0.5" style={{ color: 'var(--ink-3)' }}>
                      <span style={{ color: 'var(--mint-ink)' }}>{catsDentro} dentro</span>
                      {catsExcedidas > 0 && <> · <span style={{ color: 'var(--coral-ink)' }}>{catsExcedidas} excedidas</span></>}
                      {' '}de {catsConLimite.length} con límite
                    </p>
                  )}
                </div>
                <Link href="/analisis" className="text-sm font-semibold flex-shrink-0 inline-flex items-center min-h-[44px] -my-3 pl-3" style={{ color: 'var(--primary)' }}>Ver análisis</Link>
              </div>
              <div className="card-flat overflow-hidden">
                <CategoryRows mobile />
              </div>
            </div>
          )}

          {/* Últimos gastos mobile */}
          {typedExpenses.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-bold" style={{ color: 'var(--ink-2)' }}>Últimos gastos</h2>
                <Link href="/historial" className="text-sm font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3" style={{ color: 'var(--primary)' }}>Ver todo</Link>
              </div>
              <div className="card-flat overflow-hidden">
                <RecentRows limit={6} mobile />
              </div>
            </div>
          )}

          {/* Próximos pagos mobile */}
          {!fixedInHero && proximosPagos.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-bold flex items-center gap-1.5" style={{ color: 'var(--ink-2)' }}>
                  <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} />
                  Próximos pagos
                </h2>
                <Link href="/recurrentes?view=calendar" className="text-sm font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3" style={{ color: 'var(--primary)' }}>Ver calendario</Link>
              </div>
              <ProximosPagosList />
            </div>
          )}

        </div>
        {/* ══ FIN MOBILE ══ */}

      </div>

      <ExpenseSheet
        categories={categories ?? []}
        paymentMethods={paymentMethods ?? []}
      />
    </>
  )
}
