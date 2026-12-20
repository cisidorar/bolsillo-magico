import { createClient, getServerSession, getUserAccess } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getNowChile } from '@/lib/utils'
import PropiedadToggle, { type PropiedadView } from '@/components/PropiedadToggle'
import PropertySwitcher from '@/components/PropertySwitcher'
import PropertyManager, { type Property, type Charge, type Lease } from '@/components/PropertyManager'
import { fetchClIpcSeries } from '@/lib/cl-indicators'
import type { Category, PaymentMethod } from '@/types'

export const dynamic = 'force-dynamic'

// ── P1 (PLAN_PROPIEDAD, sep 2026) ───────────────────────────────────────────
// Mundo aparte por decisión D1, salvo que los pagos que son costo tuyo como
// dueño (aseo, contribuciones...) también crean un gasto enlazado, y por eso
// esta página lee categorías y métodos de pago para el formulario de pago.

export default async function PropiedadPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; prop?: string; nueva?: string }>
}) {
  const [user, supabase, params] = await Promise.all([
    getServerSession(), createClient(), searchParams,
  ])
  if (!user) redirect('/login')
  // Módulo apagado para esta cuenta (acceso por invitación): no se muestra ni por URL.
  if (!(await getUserAccess())?.features.propiedad) redirect('/inicio')

  const view: PropiedadView =
    params.view === 'cobros' ? 'cobros' : params.view === 'info' ? 'info' : 'estado'

  // Fecha de Santiago, no del servidor: un vencimiento "de hoy" tiene que
  // seguir siendo de hoy aunque Vercel corra en UTC.
  const today = getNowChile().dateStr

  // Todas las propiedades activas: el selector necesita la lista completa.
  // El detalle sigue siendo de una sola a la vez — cuál, lo dice ?prop=.
  const { data: propertiesRaw } = await supabase
    .from('properties')
    .select('id, alias, property_type, unit_number, address, region, comuna, rol_sii, contribuciones_status, aseo_billing, mortgage_amount, mortgage_due_day, mortgage_account_label, mortgage_principal, mortgage_rate, mortgage_grace_months, mortgage_total_installments, mortgage_signed_date, mortgage_end_date, electricity_client_id, water_client_id')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })

  const properties = (propertiesRaw ?? []) as Property[]

  // Un ?prop= que ya no existe (propiedad borrada, link viejo) cae a la
  // primera en vez de romper la página.
  const property =
    properties.find(p => p.id === params.prop) ?? properties[0] ?? null

  const { data: chargesRaw } = property
    ? await supabase
        .from('property_charges')
        .select('id, property_id, kind, direction, due_date, amount, penalty, inflation_adj, arrears_estimated, paid_date, paid_amount, auto_debit, confirmed, responsible, is_estimate, external_ref, notes, period_month, period_year, document_path, expense_id')
        .eq('user_id', user.id)
        .eq('property_id', property.id)
        .order('due_date', { ascending: false })
    : { data: [] }

  const charges = (chargesRaw ?? []) as Charge[]

  // Comprobantes del arrendatario. Van en consultas aparte: si fallan, la
  // página sigue funcionando sin ellos.
  const [{ data: receiptsRaw }, { data: notIssuedRaw }] = property
    ? await Promise.all([
        supabase.from('property_receipts')
          .select('id, charge_id, amount, paid_on, created_at, rejected_at, reject_reason, needs_review')
          .eq('user_id', user.id).eq('property_id', property.id),
        supabase.from('property_charges').select('id')
          .eq('user_id', user.id).eq('property_id', property.id).not('not_issued_at', 'is', null),
      ])
    : [{ data: [] }, { data: [] }]

  const [{ data: catsRaw }, { data: pmsRaw }] = await Promise.all([
    supabase.from('categories').select('id, name, icon, color, bg_color, sort_order').eq('user_id', user.id).order('sort_order'),
    supabase.from('payment_methods').select('id, name, card_type, icon').eq('user_id', user.id).order('sort_order'),
  ])

  // Contrato + IPC en paralelo. La serie de IPC alimenta el aviso de reajuste;
  // si mindicador.cl falla queda null y la tarjeta simplemente no muestra el
  // monto sugerido — nunca rompe la página.
  const [leaseRes, ipcSeries] = property
    ? await Promise.all([
        supabase.from('lease_contracts')
          .select('id, tenant_name, tenant_email, tenant_phone, start_date, end_date, notice_days, rent_amount, rent_due_day, late_fee_per_day, termination_days, adjustment_kind, adjustment_months, last_adjustment_date, deposit_amount, notes')
          .eq('user_id', user.id).eq('property_id', property.id).eq('is_active', true).maybeSingle(),
        fetchClIpcSeries(supabase),
      ])
    : [{ data: null }, null]

  const lease = (leaseRes.data ?? null) as Lease | null

  // Reajuste ya calculado por el cron y aún sin confirmar (rent_adjustments).
  const pendingAdjustment = lease
    ? ((await supabase.from('rent_adjustments')
        .select('id, adjustment_month, previous_rent, new_rent, cumulative_pct, floored, window_months, notified_at')
        .eq('user_id', user.id).eq('lease_id', lease.id).is('applied_at', null)
        .order('adjustment_month', { ascending: false }).limit(1).maybeSingle()).data ?? null)
    : null

  // Últimos 2 reajustes ya generados (con PDF), confirmados o no, para descargarlos.
  const pastAdjustments = lease
    ? ((await supabase.from('rent_adjustments')
        .select('id, adjustment_month, previous_rent, new_rent, cumulative_pct, floored, applied_at')
        .eq('user_id', user.id).eq('lease_id', lease.id).not('pdf_path', 'is', null)
        .order('adjustment_month', { ascending: false }).limit(2)).data ?? [])
    : []

  // El H1 es la dirección de la propiedad que estás mirando, no el nombre del
  // módulo: con varias propiedades "Propiedad" no dice cuál. La bajada carga
  // el resto del contexto (unidad, comuna, arrendatario) para que el hero no
  // tenga que repetirlo.
  const title = property
    ? (property.address || property.alias)
    : 'Propiedad'

  const subtitleBits = property
    ? [
        property.property_type === 'departamento' && property.unit_number
          ? `Depto ${property.unit_number}`
          : property.property_type === 'casa' ? 'Casa' : null,
        property.comuna,
        lease?.tenant_name,
      ].filter(Boolean)
    : []

  const subtitle = property
    ? (subtitleBits.length > 0 ? subtitleBits.join(' · ') : 'Sin datos todavía')
    : 'El chequeo del departamento en arriendo. No se mezcla con tus gastos.'

  return (
    <div className="px-4 lg:px-8 pt-6 lg:pt-8 pb-8">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="font-display text-2xl lg:text-3xl font-extrabold leading-tight truncate"
                style={{ color: 'var(--ink)' }}>
              {title}
            </h1>
            {/* Mint porque es confirmación, no alerta (UX5): que esté arrendada
                es el estado bueno. Sin contrato el chip es gris, no coral —
                una propiedad vacía no es una urgencia de hoy. */}
            {property && (
              <span
                className="text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0"
                style={lease
                  ? { color: 'var(--mint-ink)', background: 'color-mix(in srgb, var(--mint) 14%, var(--surface))' }
                  : { color: 'var(--ink-3)', background: 'var(--surface-2)' }}
              >
                {lease ? 'Arrendada' : 'Sin contrato'}
              </span>
            )}
          </div>
          <p className="text-sm mt-0.5" style={{ color: 'var(--ink-3)' }}>
            {subtitle}
          </p>
        </div>
        {property && (
          <div className="flex items-center gap-2 flex-wrap lg:ml-auto lg:flex-shrink-0">
            <PropertySwitcher
              properties={properties}
              activeId={property.id}
              view={view}
            />
            <PropiedadToggle active={view} propId={property.id} />
          </div>
        )}
      </div>

      <PropertyManager property={property} charges={charges} lease={lease}
                       ipcSeries={ipcSeries} pendingAdjustment={pendingAdjustment} pastAdjustments={pastAdjustments} today={today} view={view}
                       openNew={params.nueva === '1'}
                       receipts={receiptsRaw ?? []}
                       notIssuedIds={(notIssuedRaw ?? []).map(c => c.id as string)}
                       categories={(catsRaw ?? []) as Category[]}
                       paymentMethods={(pmsRaw ?? []) as PaymentMethod[]} />
    </div>
  )
}
