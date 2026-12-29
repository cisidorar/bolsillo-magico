'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import {
  getTenantMail, previewWelcome, remindTenant, sendTenantWelcome, stopTenantMail, type TenantMailState,
} from '@/app/actions/tenant-link'

const link = 'min-h-[44px] inline-flex items-center text-sm font-bold disabled:opacity-50'
const solid = 'cta-primary w-full min-h-[44px] px-4 rounded-xl text-sm font-bold disabled:opacity-50'

/**
 * En Estado, al lado del resumen: si el arrendatario recibe correos y qué puede
 * hacer la dueña ahora. Nada se envía hasta que ella manda la bienvenida.
 */
export default function TenantMailCard({ propertyId, tenantName, lacking, infoHref }: {
  propertyId: string
  /** Nombre de pila. */
  tenantName: string
  /** Falta algún comprobante del mes. */
  lacking: boolean
  infoHref: string
}) {
  const [mail, setMail] = useState<TenantMailState | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [preview, setPreview] = useState<{ to: string; subject: string; html: string } | null>(null)

  const load = useCallback(() => getTenantMail(propertyId).then(setMail).catch(() => setMail({ status: 'hidden' })), [propertyId])
  useEffect(() => { setMail(null); setMessage(null); void load() }, [load])

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true); setMessage(null)
    const res = await action().catch(() => ({ ok: false, error: 'No se pudo conectar. Intenta otra vez.' }))
    setMessage(res.ok ? { text: done } : { text: res.error ?? 'Algo salió mal', bad: true })
    await load()
    setBusy(false)
    return res.ok
  }

  async function openPreview() {
    setBusy(true); setMessage(null)
    const res = await previewWelcome(propertyId).catch(() => ({ ok: false as const, error: 'No se pudo conectar. Intenta otra vez.' }))
    if (res.ok) setPreview(res); else setMessage({ text: res.error, bad: true })
    setBusy(false)
  }

  if (!mail) return (
    <div className="card p-5 space-y-3 animate-pulse" aria-hidden>
      {['w-1/2', 'w-full', 'w-3/4'].map(w => <div key={w} className={`h-3.5 rounded ${w}`} style={{ background: 'var(--surface-2)' }} />)}
    </div>
  )

  const text =
    mail.status === 'hidden' ? `Activa el enlace para que ${tenantName} suba sus comprobantes sin crear cuenta.`
    : mail.status === 'no_email' ? `Agrega el correo de ${tenantName} en el contrato para poder avisarle.`
    : mail.status === 'not_configured' ? `${tenantName} ya tiene su enlace, pero todavía no se le envían correos: falta agregar la clave de envío (RESEND_API_KEY) en Vercel.`
    : mail.status === 'off' ? `${tenantName} todavía no recibe avisos. Con la bienvenida le llega su enlace y empiezan los recordatorios.`
    : mail.status === 'on' && mail.remindersOff ? `${tenantName} apagó los recordatorios. Solo le llega la confirmación de lo que envía.`
    : 'Recibe el arriendo del mes, un aviso si falta algo y la confirmación de lo que envía.'

  return (
    <section className="card p-5 flex flex-col" aria-labelledby="sec-avisos">
      <h2 id="sec-avisos" className="text-sm font-bold" style={{ color: 'var(--ink)', fontFamily: 'inherit' }}>Avisos a {tenantName}</h2>
      <p className={`text-sm mt-1 ${mail.status === 'not_configured' ? '' : 'mb-4'}`} style={{ color: 'var(--ink-2)' }}>{text}</p>

      <div className="mt-auto">
        {mail.status === 'off' && (
          <button className={solid} disabled={busy} onClick={openPreview}>Ver y enviar bienvenida</button>
        )}
        {(mail.status === 'hidden' || mail.status === 'no_email') && (
          <a href={infoHref} className={`${solid} inline-flex items-center justify-center`}>Ir a Información</a>
        )}
        {mail.status === 'on' && (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            {lacking && !mail.remindersOff ? (
              <button className={link} style={{ color: 'var(--primary-text)' }} disabled={busy || mail.remindedToday}
                onClick={() => run(() => remindTenant(propertyId), 'Recordatorio enviado.')}>
                {mail.remindedToday ? 'Recordatorio enviado hoy' : 'Enviar recordatorio'}
              </button>
            ) : <span />}
            <button className={link} style={{ color: 'var(--ink-2)' }} disabled={busy}
              onClick={() => run(() => stopTenantMail(propertyId), 'Correos apagados.')}>
              Apagar correos
            </button>
          </div>
        )}
        {message && !preview && (
          <p className="text-sm mt-2" role="status" style={{ color: message.bad ? 'var(--coral-ink)' : 'var(--mint-ink)' }}>{message.text}</p>
        )}
      </div>

      {preview && (
        <Preview mail={preview} busy={busy} error={message?.bad ? message.text : null}
          onClose={() => { setPreview(null); setMessage(null) }}
          onSend={async () => { if (await run(() => sendTenantWelcome(propertyId), 'Bienvenida enviada.')) setPreview(null) }} />
      )}
    </section>
  )
}

/** El correo tal como llega, antes de enviarlo. */
function Preview({ mail, busy, error, onClose, onSend }: {
  mail: { to: string; subject: string; html: string }; busy: boolean; error: string | null
  onClose: () => void; onSend: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="tit-bienvenida"
      className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[90dvh] rounded-3xl p-0 backdrop:bg-black/60"
      style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
      <div className="flex flex-col max-h-[90dvh]">
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div className="min-w-0">
            <h2 id="tit-bienvenida" className="text-base font-bold" style={{ fontFamily: 'inherit' }}>{mail.subject}</h2>
            <p className="text-sm break-words" style={{ color: 'var(--ink-2)' }}>Para {mail.to}</p>
          </div>
          <button onClick={() => ref.current?.close()} aria-label="Cerrar" className="w-11 h-11 -m-2 flex items-center justify-center rounded-xl shrink-0" style={{ color: 'var(--ink-2)' }}>
            <X className="w-5 h-5" />
          </button>
        </div>
        {/* sandbox sin permisos: es solo para mirar. */}
        <iframe title="Vista previa del correo" sandbox="" srcDoc={mail.html} className="w-full flex-1 min-h-[52dvh] border-0" />
        <div className="p-5 space-y-2">
          <p className="text-sm" style={{ color: 'var(--ink-2)' }}>Al enviarlo se activan también los recordatorios y las confirmaciones.</p>
          {error && <p className="text-sm font-semibold" role="alert" style={{ color: 'var(--coral-ink)' }}>{error}</p>}
          <button className={solid} disabled={busy} onClick={onSend}>{busy ? 'Enviando…' : 'Enviar bienvenida'}</button>
        </div>
      </div>
    </dialog>
  )
}
