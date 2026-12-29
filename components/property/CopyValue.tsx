'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Un número que se copia para pagar o reclamar: tocarlo lo deja en el portapapeles. */
export default function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      aria-label={`Copiar ${label}: ${value}`}
      className="min-h-[44px] -my-2.5 inline-flex items-center gap-2 font-semibold tabular-nums break-all text-right"
      style={{ color: 'var(--ink)' }}>
      {value}
      {copied
        ? <Check className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--mint-ink)' }} aria-hidden />
        : <Copy className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--primary-text)' }} aria-hidden />}
      <span className="sr-only" role="status">{copied ? 'Copiado' : ''}</span>
    </button>
  )
}
