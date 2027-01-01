import { createClient, getServerSession, getUserAccess } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { formatCLP, getNowChile, nextPaydayDate, daysBetween } from '@/lib/utils'
import { AlertCircle } from 'lucide-react'
import LoadErrorNotice from '@/components/LoadErrorNotice'
import RegisterEntry from '@/components/RegisterEntry'
import IncomeHero from '@/components/IncomeHero'
import IncomeYear, { type SalaryBar } from '@/components/IncomeYear'
import IncomeHistoryRow from '@/components/IncomeHistoryRow'
import type { BreakdownItem, IncomeData } from '@/components/IncomeMonthEditor'
import type { PayslipData } from '@/components/PayslipDetailSheet'

export const dynamic = 'force-dynamic'

const MONTH_NAMES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

export default async function IngresosPage() {
  const [user, supabase] = await Promise.all([getServerSession(), createClient()])
  if (!user) redirect('/login')

  const canUploadPayslip = (await getUserAccess())?.features.liquidaciones ?? false
  const { year: curYear, month: curMonth, todayDate, dateStr: todayStr } = getNowChile()

  const periods: { month: number; year: number }[] = []
  for (let i = 0; i < 12; i++) {
    let m = curMonth - i, y = curYear
    if (m <= 0) { m += 12; y -= 1 }
    periods.push({ month: m, year: y })
  }

  const oldest     = periods[periods.length - 1]
  const rangeStart = `${oldest.year}-${String(oldest.month).padStart(2, '0')}-01`
  // Último día REAL del mes: '2026-11-31' no existe y Postgres rechaza la consulta.
  const lastDay    = new Date(curYear, curMonth, 0).getDate()
  const rangeEnd   = `${curYear}-${String(curMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

  const [{ data: incomesRaw, error: incomesErr }, { data: expensesRaw, error: expensesErr }, { data: payslipsRaw, error: payslipsErr }] = await Promise.all([
    supabase
      .from('incomes')
      .select('month, year, amount, description, breakdown')
      .eq('user_id', user.id)
      .gte('year', oldest.year)
      .order('year', { ascending: false })
      .order('month', { ascending: false }),
    supabase
      .from('expenses')
      .select('amount, date')
      .eq('user_id', user.id)
      .gte('date', rangeStart)
      .lte('date', rangeEnd),
    supabase
      .from('payslips')
      .select('month, year, employer_name, employer_rut, position, contract_type, contract_start, days_worked, uf_value, prevision_label, salud_label, haberes_imponibles, haberes_no_imponibles, descuentos_legales, otros_descuentos, total_haberes, total_descuentos, liquido, pdf_path')
      .eq('user_id', user.id)
      .gte('year', oldest.year),
  ])

  // Día de sueldo (Ajustes). Es opcional: sin él solo se omite "próximo sueldo".
  const [{ data: payRow }, { data: lbdRow }] = await Promise.all([
    supabase.from('profiles').select('payday').eq('id', user.id).maybeSingle(),
    supabase.from('profiles').select('payday_last_business_day').eq('id', user.id).maybeSingle(),
  ])
  const payday = (payRow as { payday?: number | null } | null)?.payday ?? null
  const payLbd = (lbdRow as { payday_last_business_day?: boolean } | null)?.payday_last_business_day ?? false
  const nextPay = nextPaydayDate(todayStr, payday, payLbd)
  // Último pago ya ocurrido: el más reciente entre el de este mes y el del anterior.
  const mm = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`
  const pmY = curMonth === 1 ? curYear - 1 : curYear
  const pmM = curMonth === 1 ? 12 : curMonth - 1
  const lastPay = [nextPaydayDate(mm(pmY, pmM), payday, payLbd), nextPaydayDate(mm(curYear, curMonth), payday, payLbd)]
    .filter((d): d is string => !!d && d <= todayStr)
    .sort()
    .pop() ?? null
  const daysToPay = nextPay ? daysBetween(todayStr, nextPay) : null

  const expensesFailed = !!expensesErr

  const incomeMap: Record<string, IncomeData> = {}
  for (const inc of incomesRaw ?? []) {
    incomeMap[`${inc.year}-${inc.month}`] = {
      amount:      inc.amount,
      description: inc.description ?? null,
      breakdown:   (inc.breakdown as BreakdownItem[]) ?? [],
    }
  }

  const payslipMap: Record<string, PayslipData> = {}
  for (const p of payslipsRaw ?? []) {
    payslipMap[`${p.year}-${p.month}`] = {
      employerName: p.employer_name, employerRut: p.employer_rut,
      position: p.position, contractType: p.contract_type,
      contractStart: p.contract_start, daysWorked: p.days_worked, ufValue: p.uf_value,
      previsionLabel: p.prevision_label, saludLabel: p.salud_label,
      haberesImponibles: p.haberes_imponibles ?? [],
      haberesNoImponibles: p.haberes_no_imponibles ?? [],
      descuentosLegales: p.descuentos_legales ?? [],
      otrosDescuentos: p.otros_descuentos ?? [],
      totalHaberes: p.total_haberes, totalDescuentos: p.total_descuentos, liquido: p.liquido,
      pdfPath: p.pdf_path,
    }
  }

  const expenseMap: Record<string, number> = {}
  for (const e of expensesRaw ?? []) {
    const d = new Date(e.date + 'T12:00:00')
    const key = `${d.getFullYear()}-${d.getMonth() + 1}`
    expenseMap[key] = (expenseMap[key] ?? 0) + e.amount
  }

  // KPIs
  // El sueldo llega a fin de mes y la liquidación unos días después, así que el
  // mes en curso casi siempre está vacío: el "último sueldo" es el más reciente
  // que sí está registrado, no el de este mes.
  const keyOf   = (p: { month: number; year: number }) => `${p.year}-${p.month}`
  const curKey  = `${curYear}-${curMonth}`
  const curInc  = incomeMap[curKey] ?? null
  const prevM   = curMonth === 1 ? 12 : curMonth - 1
  const prevY   = curMonth === 1 ? curYear - 1 : curYear
  const prevInc = incomeMap[`${prevY}-${prevM}`] ?? null

  const latestIdx = periods.findIndex(p => incomeMap[keyOf(p)])
  const latest    = latestIdx >= 0 ? periods[latestIdx] : null
  const latestInc = latest ? incomeMap[keyOf(latest)] : null
  const beforeLatest = latestIdx >= 0 && periods[latestIdx + 1] ? periods[latestIdx + 1] : null
  const beforeLatestInc = beforeLatest ? incomeMap[keyOf(beforeLatest)] ?? null : null

  const last6   = periods.map(p => incomeMap[keyOf(p)]?.amount ?? 0).filter(v => v > 0).slice(0, 6)
  const avg6    = last6.length > 0 ? Math.round(last6.reduce((s, v) => s + v, 0) / last6.length) : null

  const varAmt  = latestInc && beforeLatestInc ? latestInc.amount - beforeLatestInc.amount : null
  const varPct  = varAmt !== null && beforeLatestInc ? Math.round((varAmt / beforeLatestInc.amount) * 100 * 10) / 10 : null
  // Solo meses cerrados cuentan como faltantes. Y el último cerrado tiene una
  // semana de gracia: la liquidación llega ~5 días después del pago.
  const missingClosed = periods.slice(1).filter(p => !incomeMap[keyOf(p)]).length
  const prevMissing   = !prevInc
  const overdue       = prevMissing && todayDate > 7
  // Lo que queda del sueldo anterior después de lo gastado en el mes en curso.
  const curExpense = expensesFailed ? null : (expenseMap[curKey] ?? 0)

  // Cada sueldo paga el mes siguiente: la barra de M compara su monto con los gastos de M+1.
  const bars: SalaryBar[] = [...periods].reverse().map(p => {
    const next = p.month === 12 ? { month: 1, year: p.year + 1 } : { month: p.month + 1, year: p.year }
    const running = keyOf(next) === curKey
    const exp = expenseMap[keyOf(next)] ?? 0
    return {
      key: keyOf(p),
      label: MONTH_NAMES[p.month - 1].slice(0, 3).toLowerCase(),
      name: `${MONTH_NAMES[p.month - 1].toLowerCase()} ${p.year}`,
      salary: incomeMap[keyOf(p)]?.amount ?? null,
      // Un mes cerrado sin gastos anotados no es un mes en que sobró todo
      spent: expensesFailed || keyOf(p) === curKey || (!running && exp <= 0) ? null : exp,
      running,
    }
  })

  const shortDate = (d: string) => `${Number(d.slice(8))} de ${MONTH_NAMES[Number(d.slice(5, 7)) - 1].toLowerCase()}`
  const cycle = lastPay && nextPay ? {
    lastPay: shortDate(lastPay),
    nextPay: shortDate(nextPay),
    days: daysToPay,
    pct: Math.min(100, Math.max(0, (daysBetween(lastPay, todayStr) / Math.max(1, daysBetween(lastPay, nextPay))) * 100)),
  } : null

  // Tasa de ahorro por mes: el sueldo de M-1 financia los gastos de M (convención de la app).
  // Solo meses cerrados con ingreso y gasto — el mes en curso es parcial y engaña.
  const rateFor = (p: { month: number; year: number }): number | null => {
    const pm  = p.month === 1 ? 12 : p.month - 1
    const py  = p.month === 1 ? p.year - 1 : p.year
    const inc = incomeMap[`${py}-${pm}`]?.amount ?? 0
    const exp = expenseMap[`${p.year}-${p.month}`] ?? 0
    if (inc <= 0 || exp <= 0) return null
    return Math.round(((inc - exp) / inc) * 100)
  }
  const closedRates = periods.slice(1, 7).map(rateFor).filter((r): r is number => r !== null)
  const rateAvg6    = closedRates.length > 0 ? Math.round(closedRates.reduce((s, v) => s + v, 0) / closedRates.length) : null

  // Si una consulta falló, mostrar "sin ingresos" sería mentir: parece que se
  // perdió el historial. Cada tabla se muestra solo si cargó.
  // Las liquidaciones son secundarias: si solo fallan ellas, el historial sigue.
  const loadFailed = !!incomesErr
  void payslipsErr
  const existingAmounts: Record<string, number> = {}
  for (const [k, v] of Object.entries(incomeMap)) existingAmounts[k] = v.amount

  return (
    <div className="px-4 lg:px-8 pt-6 lg:pt-8 pb-12">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div className="min-w-0">
          <h1
            className="text-3xl font-semibold leading-tight"
            style={{ fontFamily: 'Fredoka, sans-serif', color: 'var(--ink)' }}
          >
            Ingresos
          </h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--ink-3)' }}>
            Tu sueldo de cada mes y cuánto te sobró después de gastar.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Una sola puerta: "Registrar" ofrece subir la liquidación primero. Apunta
              al mes que toca: el cerrado si falta, si no el actual. */}
          {!loadFailed && <RegisterEntry
            userId={user.id}
            month={prevMissing ? prevM : curMonth}
            year={prevMissing ? prevY : curYear}
            current={prevMissing ? null : curInc}
            prevIncome={prevMissing
              ? (incomeMap[`${prevM === 1 ? prevY - 1 : prevY}-${prevM === 1 ? 12 : prevM - 1}`] ?? null)
              : prevInc}
            monthName={MONTH_NAMES[(prevMissing ? prevM : curMonth) - 1]}
            existingAmounts={existingAmounts}
            allowUpload={canUploadPayslip}
          />}
        </div>
      </div>

      {loadFailed ? (
        <LoadErrorNotice what="tus ingresos" />
      ) : (
      <>
      {/* Faltantes: una sola nota, no 11 chips. Dorado solo si el último mes
          cerrado ya pasó la semana de gracia; antes es una expectativa normal. */}
      {prevMissing && (
        <div className="mb-4 flex items-center gap-2 flex-wrap">
          {overdue ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full"
              style={{ color: 'var(--gold-ink)', background: 'color-mix(in srgb, var(--gold) 16%, var(--surface))' }}>
              <AlertCircle className="w-3 h-3" aria-hidden /> Falta registrar el sueldo de {MONTH_NAMES[prevM - 1]}
            </span>
          ) : (
            <span className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
              Cuando te llegue la liquidación de {MONTH_NAMES[prevM - 1]}, súbela aquí.
            </span>
          )}
          {missingClosed > 1 && (
            <span className="text-[11px]" style={{ color: 'var(--ink-3)' }}>
              {overdue ? 'y ' : 'Además, '}{missingClosed - 1} {missingClosed - 1 === 1 ? 'mes más' : 'meses más'} sin registrar en el último año
            </span>
          )}
        </div>
      )}

      <IncomeHero
        salaryMonth={MONTH_NAMES[prevM - 1].toLowerCase()}
        month={MONTH_NAMES[curMonth - 1].toLowerCase()}
        salary={prevInc?.amount ?? null}
        spent={curExpense}
        daysLeft={lastDay - todayDate + 1}
        cycle={cycle}
        hasPayday={!!nextPay}
      />

      <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-[3fr_2fr] lg:gap-5 lg:items-start">
      <section className="card p-4 lg:p-6">
        <h2 className="text-sm font-bold mb-3" style={{ color: 'var(--ink)' }}>Qué pasó con cada sueldo</h2>
        <IncomeYear bars={bars} />

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          {[
            { t: 'Promedio 6 meses', v: avg6 ? formatCLP(avg6) : '—', s: `de tus últimos ${last6.length} sueldos` },
            {
              t: 'Último vs anterior',
              v: varAmt === null ? '—' : `${varAmt > 0 ? '+' : varAmt < 0 ? '−' : ''}${formatCLP(Math.abs(varAmt))}`,
              s: varPct === null ? 'faltan dos sueldos seguidos' : `${varPct > 0 ? '+' : varPct < 0 ? '−' : ''}${Math.abs(varPct)}%`,
            },
            {
              t: 'Cuánto ahorras',
              v: rateAvg6 === null ? '—' : `${rateAvg6}%`,
              s: rateAvg6 !== null ? 'de cada sueldo, en promedio' : expensesFailed ? 'no cargaron tus gastos' : 'registra ingresos y gastos',
            },
          ].map(x => (
            <div key={x.t} className="rounded-2xl px-3 py-3" style={{ background: 'var(--surface-2)' }}>
              <dt className="text-[11px] font-bold" style={{ color: 'var(--ink-2)' }}>{x.t}</dt>
              <dd className="text-lg font-semibold tabular-nums leading-tight mt-1" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }}>{x.v}</dd>
              <dd className="text-[11px]" style={{ color: 'var(--ink-2)' }}>{x.s}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── Historial ─────────────────────────────────────────────────────── */}
      <div className="card overflow-hidden pb-2">
        <div className="px-4 lg:px-6 pt-4 pb-2">
          <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Historial de ingresos</h2>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--ink-3)' }}>
            Toca un mes para ver, editar o borrar. «Sobró» se calcula con el sueldo del mes anterior.
          </p>
        </div>
        <div>
        {periods.map(({ month, year }, idx) => {
          const key     = `${year}-${month}`
          const income  = incomeMap[key] ?? null
          const isCurrent = idx === 0

          // Saldo real: sueldo del mes ANTERIOR financió los gastos de ESTE mes
          const prevM2  = month === 1 ? 12 : month - 1
          const prevY2  = month === 1 ? year - 1 : year
          const prevInc = incomeMap[`${prevY2}-${prevM2}`] ?? null
          const expense = expensesFailed ? 0 : (expenseMap[key] ?? 0)
          const surplus = prevInc ? prevInc.amount - expense : null

          return (
            <IncomeHistoryRow
              key={key}
              userId={user.id}
              month={month}
              year={year}
              monthName={MONTH_NAMES[month - 1]}
              income={income}
              prevIncome={prevInc}
              surplus={surplus}
              expense={expense}
              payslip={payslipMap[key] ?? null}
              isCurrent={isCurrent}
              missingTone={idx === 1 ? 'gold' : 'neutral'}
            />
          )
        })}
        </div>
      </div>
      </div>
      </>
      )}

    </div>
  )
}
