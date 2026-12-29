'use client'

import { useEffect, useState } from 'react'
import { formatCLP } from '@/lib/utils'
import { useAlEntrar } from './scroll'

const SUELDO = 1450000
const GASTADO = 831800

// Alto del relleno para que el ÁREA (no el alto) del medio círculo sea la
// fracción que queda: con el alto directo, media plata se vería como un tercio.
function level(f: number) {
  let lo = 0, hi = 1
  for (let i = 0; i < 24; i++) {
    const h = (lo + hi) / 2
    const area = (Math.acos(1 - h) - (1 - h) * Math.sqrt(2 * h - h * h)) / (Math.PI / 2)
    if (area < f) lo = h; else hi = h
  }
  return (lo + hi) / 2
}

export default function SueldoBolsillo({ month, daysToPay }: { month: string; daysToPay: number | null }) {
  const [extra, setExtra] = useState(0)
  const { ref, estado } = useAlEntrar<HTMLDivElement>(0.6)
  // Cuánto del gasto ya salió del bolsillo: 0 al llegar, 1 al terminar de vaciarse.
  const [vaciado, setVaciado] = useState(1)
  useEffect(() => {
    if (estado === 'antes') setVaciado(0)
    if (estado !== 'dentro') return
    let frame = 0, inicio = 0
    const paso = (t: number) => {
      inicio ||= t
      const p = Math.min(1, (t - inicio) / 1400)
      setVaciado(1 - (1 - p) ** 3)
      if (p < 1) frame = requestAnimationFrame(paso)
    }
    frame = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(frame)
  }, [estado])
  const queda = SUELDO - Math.round((GASTADO * vaciado) / 100) * 100 - extra
  const h = level(Math.max(0, queda) / SUELDO)
  return (
    <div className="w-full max-w-[620px] mx-auto">
      <div ref={ref} className="relative overflow-hidden" style={{ aspectRatio: '2 / 1', borderRadius: '0 0 9999px 9999px', background: '#24426F' }}>
        <div className="lp-level absolute inset-0" style={{ background: '#1B6DD4', transform: `translateY(${((1 - h) * 100).toFixed(2)}%)`, transition: vaciado < 1 ? 'none' : undefined }} />
        <div className="relative flex flex-col items-center text-center pt-[8%]" style={{ color: '#FFFFFF' }}>
          <p className="text-base sm:text-lg font-semibold">{queda < 0 ? 'Te pasaste por' : `Te queda del sueldo de ${month}`}</p>
          <p className="font-semibold tabular-nums leading-none mt-2" style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(2.5rem, 6.4vw, 4.75rem)', letterSpacing: '-0.02em' }}>{formatCLP(Math.abs(queda))}</p>
          <p className="mt-3 text-sm sm:text-base">de {formatCLP(SUELDO)}</p>
        </div>
      </div>
      <label htmlFor="sb-extra" className="flex items-baseline justify-between gap-4 mt-8 text-base font-semibold" style={{ color: '#FFFFFF' }}>
        <span>¿Y si gastas algo más?</span><span className="tabular-nums">{formatCLP(extra)}</span>
      </label>
      <input id="sb-extra" type="range" min={0} max={700000} step={10000} value={extra} onChange={e => { setVaciado(1); setExtra(Number(e.target.value)) }}
        className="w-full h-11 cursor-pointer" style={{ accentColor: '#FFC23C' }} />
      {daysToPay != null && <p className="text-base" style={{ color: '#C9D8F0' }}>{daysToPay === 0 ? 'Hoy llega el próximo sueldo.' : daysToPay === 1 ? 'El próximo sueldo llega mañana.' : `El próximo sueldo llega en ${daysToPay} días.`}</p>}
    </div>
  )
}
