'use client'

import { useState } from 'react'
import { RefreshCw } from 'lucide-react'

interface Props {
  nominalFormatted: string
  realFormatted: string
  /** ej. "IPC Chile, mindicador.cl" — de dónde sale el ajuste. */
  source: string
  /** Clases de tamaño del número — el hero mobile y desktop usan clamps distintos. */
  textClassName?: string
}

/**
 * E5 (roadmap economía): "en pesos de hoy" — apagado por defecto (UX5: no
 * agobiar con un número más si no se pidió). Un tap alterna entre el total
 * nominal y el mismo total ajustado por inflación chilena real (IPC,
 * mindicador.cl), calculado server-side en la página.
 */
export default function RealPesosToggle({
  nominalFormatted, realFormatted, source,
  textClassName = 'text-[clamp(22px,2.2vw,34px)] font-extrabold text-white tabular-nums leading-none tracking-tight break-all',
}: Props) {
  const [real, setReal] = useState(false)

  return (
    <>
      <p className={textClassName}>
        {real ? realFormatted : nominalFormatted}
      </p>
      <button
        type="button"
        onClick={() => setReal(v => !v)}
        aria-pressed={real}
        className="mt-1 inline-flex items-center gap-1.5 min-h-[44px] text-xs font-semibold text-white underline underline-offset-4"
      >
        <RefreshCw className="w-3 h-3" aria-hidden />
        {real ? `En pesos de hoy, según ${source}. Ver original` : 'Ver en pesos de hoy'}
      </button>
    </>
  )
}
