'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { markChargePaid, unmarkChargePaid } from '@/app/actions/property'
import { REJECT_REASON_MAX } from '@/lib/receipts'
import { adminClient, linkById, mailReady, openMailbox, sendAgain } from '@/lib/tenant-mail-server'

// Acciones de la dueña sobre los comprobantes (etapa 2). Todo filtra por
// user_id además de RLS.

type Result = { ok: true } | { ok: false; error: string }

async function currentUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, user }
}

/** URL firmada (5 min) para ver un comprobante propio. */
export async function getReceiptUrl(receiptId: string): Promise<string | null> {
  const { supabase, user } = await currentUser()
  if (!user) return null
  const { data: r } = await supabase.from('property_receipts')
    .select('file_path').eq('id', receiptId).eq('user_id', user.id).maybeSingle()
  if (!r) return null
  const { data } = await supabase.storage.from('property-docs').createSignedUrl(r.file_path, 300)
  return data?.signedUrl ?? null
}

/**
 * "Sí, llegó": marca el cobro pagado. El arriendo, por lo que suman sus
 * comprobantes; una cuenta solo pasa por aquí si no se pudo leer el archivo.
 */
export async function confirmRentReceipts(chargeId: string): Promise<Result> {
  const { supabase, user } = await currentUser()
  if (!user) return { ok: false, error: 'No autenticado' }

  const [{ data: charge }, { data: receipts, error }] = await Promise.all([
    supabase.from('property_charges').select('kind, is_estimate').eq('id', chargeId).eq('user_id', user.id).maybeSingle(),
    supabase.from('property_receipts').select('amount, paid_on')
      .eq('charge_id', chargeId).eq('user_id', user.id).is('rejected_at', null),
  ])
  if (error) return { ok: false, error: error.message }
  if (!charge) return { ok: false, error: 'Ese cobro no existe' }
  if (!receipts || receipts.length === 0) return { ok: false, error: 'No hay comprobantes que confirmar' }

  const total = receipts.reduce((s, r) => s + r.amount, 0)
  const paidOn = receipts.map(r => r.paid_on as string).sort().at(-1)!
  if (charge.kind === 'rent') return markChargePaid(chargeId, paidOn, total)

  // Igual que el disparador de la base: paid_amount vacío = pagada completa.
  const { error: upErr } = await supabase.from('property_charges')
    .update({
      paid_date: paidOn, paid_amount: null, confirmed: true, updated_at: new Date().toISOString(),
      ...(charge.is_estimate ? { amount: total, is_estimate: false } : {}),
    })
    .eq('id', chargeId).eq('user_id', user.id).eq('responsible', 'tenant').is('paid_date', null)
  if (upErr) return { ok: false, error: upErr.message }
  revalidatePath('/propiedad')
  return { ok: true }
}

/** "Pedir de nuevo": rechaza un comprobante y deja el motivo. No lo borra. */
export async function rejectReceipt(receiptId: string, reason: string): Promise<Result> {
  const { supabase, user } = await currentUser()
  if (!user) return { ok: false, error: 'No autenticado' }
  const text = reason.trim()
  if (!text) return { ok: false, error: 'Escribe qué está mal' }
  if (text.length > REJECT_REASON_MAX) return { ok: false, error: `Máximo ${REJECT_REASON_MAX} caracteres` }

  const { data: rejected, error } = await supabase.from('property_receipts')
    .update({ rejected_at: new Date().toISOString(), reject_reason: text })
    .eq('id', receiptId).eq('user_id', user.id).is('rejected_at', null)
    .select('charge_id, property_id').maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!rejected) return { ok: false, error: 'Ese comprobante ya no está vigente' }

  await mailRejection(rejected.property_id, user.id, receiptId)

  // Si el cobro estaba marcado pagado, se ajusta a lo que queda vigente.
  const [{ data: charge }, { data: left }] = await Promise.all([
    supabase.from('property_charges').select('kind, paid_date').eq('id', rejected.charge_id).eq('user_id', user.id).maybeSingle(),
    supabase.from('property_receipts').select('amount')
      .eq('charge_id', rejected.charge_id).eq('user_id', user.id).is('rejected_at', null),
  ])
  if (charge?.paid_date) {
    const total = (left ?? []).reduce((s, r) => s + r.amount, 0)
    if (total === 0) return unmarkChargePaid(rejected.charge_id)
    // Solo en el arriendo importa cuánto suman; una cuenta con comprobante sigue pagada.
    if (charge.kind === 'rent') {
      const { error: upErr } = await supabase.from('property_charges')
        .update({ paid_amount: total }).eq('id', rejected.charge_id).eq('user_id', user.id)
      if (upErr) return { ok: false, error: upErr.message }
    }
  }

  revalidatePath('/propiedad')
  return { ok: true }
}

/** Avisa al arrendatario por correo. Si no sale, el rechazo queda igual y lo ve en su página. */
async function mailRejection(propertyId: string, userId: string, receiptId: string) {
  const db = mailReady() ? adminClient() : null
  if (!db) return
  try {
    const { data } = await db.from('property_tenant_links').select('id')
      .eq('property_id', propertyId).eq('user_id', userId).is('revoked_at', null).maybeSingle()
    const link = data && await linkById(db, data.id)
    const box = link && await openMailbox(db, link)
    if (box) await sendAgain(db, box, receiptId)
  } catch (e) { console.error('[tenant-mail] rechazo', (e as Error).message) }
}
