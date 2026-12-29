import type { SupabaseClient } from '@supabase/supabase-js'
import { utilityDueDatesToGenerate, utilityReminderRef, type UtilityKind } from '@/lib/property-charges'
import { rentPeriodsToGenerate, rentRef, rentDueDate, mortgageRef, upcomingRentPeriod, type LeaseLike } from '@/lib/lease'

// ── Creación de los cobros del mes de una propiedad ─────────────────────────
//
// La usan la app (al abrir /propiedad) y el cron diario. Vive fuera de
// app/actions porque recibe el cliente y el user_id por parámetro: con service
// role no hay RLS, así que NUNCA debe poder llamarse desde el navegador.
// Todas las consultas filtran por user_id. Idempotente por external_ref.

type Generated = { ok: true; created: string[] } | { ok: false; error: string }

/** Arriendo y dividendo de cada mes desde que empezó el contrato. */
export async function generateLeaseChargesCore(
  supabase: SupabaseClient, userId: string, propertyId: string, today: string,
): Promise<Generated> {
  const [{ data: lease, error: leaseErr }, { data: prop, error: propErr }] = await Promise.all([
    supabase.from('lease_contracts')
      .select('start_date, end_date, notice_days, rent_amount, rent_due_day, late_fee_per_day, termination_days, adjustment_kind, adjustment_months, last_adjustment_date')
      .eq('user_id', userId).eq('property_id', propertyId).eq('is_active', true).maybeSingle(),
    supabase.from('properties')
      .select('mortgage_amount, mortgage_due_day')
      .eq('user_id', userId).eq('id', propertyId).single(),
  ])
  if (leaseErr || propErr) return { ok: false, error: (leaseErr ?? propErr)!.message }
  if (!lease) return { ok: false, error: 'Primero registra el contrato de arriendo' }

  const { data: existing, error: exErr } = await supabase
    .from('property_charges')
    .select('external_ref')
    .eq('user_id', userId).eq('property_id', propertyId)
    .in('kind', ['rent', 'mortgage'])
  if (exErr) return { ok: false, error: exErr.message }

  const taken = new Set((existing ?? []).map(r => r.external_ref))
  const rows: Record<string, unknown>[] = []
  const created: string[] = []

  const addRent = (year: number, month: number) => {
    const ref = rentRef(year, month)
    if (taken.has(ref)) return
    rows.push({
      user_id: userId, property_id: propertyId,
      kind: 'rent', direction: 'in',
      due_date: rentDueDate(lease as LeaseLike, year, month),
      amount: lease.rent_amount,
      // Lo paga el arrendatario; no cambia la deuda (eso lo decide 'direction').
      responsible: 'tenant', external_ref: ref,
      period_year: year, period_month: month,
    })
    created.push(ref)
  }

  // A fin de mes, el arriendo siguiente: se suele pagar antes del día 1.
  const upcoming = upcomingRentPeriod(lease as LeaseLike, today)
  if (upcoming) addRent(upcoming.year, upcoming.month)

  for (const { year, month } of rentPeriodsToGenerate(lease as LeaseLike, today)) {
    addRent(year, month)

    // El dividendo solo se genera si la propiedad tiene monto y día cargados.
    const mRef = mortgageRef(year, month)
    if (prop?.mortgage_amount && prop.mortgage_due_day && !taken.has(mRef)) {
      const lastDay = new Date(year, month, 0).getDate()
      const day = Math.min(prop.mortgage_due_day, lastDay)
      const dueDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      // Solo se da por cobrado si la fecha ya pasó.
      const yaVencio = dueDate <= today
      rows.push({
        user_id: userId, property_id: propertyId,
        kind: 'mortgage', direction: 'out',
        due_date: dueDate,
        amount: prop.mortgage_amount,
        responsible: 'owner', external_ref: mRef,
        period_year: year, period_month: month,
        auto_debit: true,
        paid_date: yaVencio ? dueDate : null,
        paid_amount: yaVencio ? prop.mortgage_amount : null,
        confirmed: false,
      })
      created.push(mRef)
    }
  }

  return insertRows(supabase, rows, created)
}

const UTILITY_LABEL: Record<UtilityKind, string> = {
  electricity: 'Luz (estimado)', water: 'Agua (estimado)', gastos_comunes: 'Gastos comunes (estimado)',
}

/**
 * Cobros estimados de luz, agua y gastos comunes. Necesita al menos una boleta
 * real de cada servicio: sin ella no hay monto ni día de dónde partir.
 */
export async function generateUtilityRemindersCore(
  supabase: SupabaseClient, userId: string, propertyId: string, today: string,
): Promise<Generated> {
  const rows: Record<string, unknown>[] = []
  const created: string[] = []

  for (const kind of ['electricity', 'water', 'gastos_comunes'] as const) {
    const { data: all, error } = await supabase
      .from('property_charges')
      .select('due_date, amount, is_estimate, responsible')
      .eq('user_id', userId).eq('property_id', propertyId).eq('kind', kind)
      .order('due_date', { ascending: false })
    if (error) return { ok: false, error: error.message }

    const real = (all ?? []).filter(c => !c.is_estimate)
    if (real.length === 0) continue

    // El monto cambia cada mes: se promedian hasta las 3 últimas boletas reales.
    const amounts = real.slice(0, 3).map(c => c.amount as number).filter(a => a > 0)
    const amount = amounts.length > 0
      ? Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length)
      : real[0].amount

    for (const dueDate of utilityDueDatesToGenerate((all ?? []).map(c => c.due_date), real[0].due_date, today)) {
      const year  = Number(dueDate.slice(0, 4))
      const month = Number(dueDate.slice(5, 7))
      rows.push({
        user_id: userId, property_id: propertyId,
        kind, direction: 'out',
        due_date: dueDate, amount,
        // Quién paga se hereda de la última boleta real.
        responsible: real[0].responsible === 'owner' ? 'owner' : 'tenant',
        is_estimate: true,
        external_ref: utilityReminderRef(kind, year, month),
        period_year: year, period_month: month,
        notes: amounts.length > 1
          ? `Estimado — promedio de tus últimas ${amounts.length} boletas; monto y fecha son un cálculo. Súbela cuando llegue.`
          : 'Estimado — monto y fecha son un cálculo, no la boleta real. Súbela cuando llegue.',
      })
      created.push(UTILITY_LABEL[kind])
    }
  }

  return insertRows(supabase, rows, created)
}

async function insertRows(
  supabase: SupabaseClient, rows: Record<string, unknown>[], created: string[],
): Promise<Generated> {
  if (rows.length === 0) return { ok: true, created: [] }
  const { error } = await supabase.from('property_charges').insert(rows)
  if (error) {
    // Índice único: otra pestaña o el cron los creó al mismo tiempo.
    if (error.code === '23505') return { ok: true, created: [] }
    return { ok: false, error: error.message }
  }
  return { ok: true, created }
}
