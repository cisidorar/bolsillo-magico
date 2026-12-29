'use client'

import { useEffect, useState } from 'react'
import { Link2 } from 'lucide-react'
import { getTenantLink, createTenantLink, revokeTenantLink, type TenantLinkState } from '@/app/actions/tenant-link'

/** En Información: el enlace con el que el arrendatario sube sus comprobantes. */
export default function TenantLinkCard({ propertyId }: { propertyId: string }) {
  const [link, setLink] = useState<TenantLinkState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    setLink(null)
    getTenantLink(propertyId).then(setLink).catch(() => setLink({ status: 'unavailable' }))
  }, [propertyId])

  // Sin las tablas o el secreto no se muestra nada.
  if (!link || link.status === 'unavailable') return null

  async function change(action: typeof createTenantLink) {
    setBusy(true); setError(null); setCopied(false); setConfirming(false)
    const res = await action(propertyId)
    if (res.ok) setLink(res.link); else setError(res.error)
    setBusy(false)
  }

  const url = link.status === 'on' ? `${window.location.origin}/depto#${link.token}` : ''

  return (
    <div className="card p-5">
      <div className="flex items-center gap-2">
        <Link2 className="w-4 h-4" style={{ color: 'var(--primary)' }} />
        <h3 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Enlace del arrendatario</h3>
      </div>
      <p className="text-xs mt-1" style={{ color: 'var(--ink-3)' }}>
        {link.status === 'no_lease' ? 'Registra el contrato para activarlo.'
          : link.status === 'off' ? 'Con él sube sus comprobantes, sin crear cuenta. Los correos se activan aparte, en Estado.'
          : 'Quien tenga este enlace puede ver las cuentas y enviar comprobantes. Compártelo solo con quien arrienda.'}
      </p>

      {link.status === 'on' && (
        <>
          <p className="text-xs mt-3 px-3 py-2 rounded-xl truncate select-all" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}>{url}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <button onClick={async () => { await navigator.clipboard.writeText(url); setCopied(true) }}
              className="min-h-[44px] px-4 rounded-xl text-sm font-bold" style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
              {copied ? 'Copiado' : 'Copiar enlace'}
            </button>
            <a href={url} target="_blank" rel="noreferrer"
              className="min-h-[44px] inline-flex items-center px-4 rounded-xl text-sm font-semibold"
              style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>
              Ver su página
            </a>
            <button disabled={busy} onClick={() => confirming ? change(revokeTenantLink) : setConfirming(true)}
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold disabled:opacity-50"
              style={{ background: 'var(--surface-2)', color: confirming ? 'var(--coral-ink)' : 'var(--ink-2)' }}>
              {confirming ? 'Sí, anular' : 'Anular'}
            </button>
          </div>
          {confirming && <p className="text-xs mt-2" style={{ color: 'var(--ink-3)' }}>El enlace dejará de funcionar. Si activas otro, será distinto.</p>}
        </>
      )}

      {link.status === 'off' && (
        <button disabled={busy} onClick={() => change(createTenantLink)}
          className="min-h-[44px] px-4 rounded-xl text-sm font-bold mt-3 disabled:opacity-50"
          style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
          Activar enlace
        </button>
      )}
      {error && <p className="text-sm mt-2" role="alert" style={{ color: 'var(--coral-ink)' }}>{error}</p>}
    </div>
  )
}
