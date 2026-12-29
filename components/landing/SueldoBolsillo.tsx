'use client'

import { useRef, useState } from 'react'
import { formatCLP } from '@/lib/utils'
import { useAvance } from './scroll'

const SUELDO = 1450000
// Lo que sale del bolsillo al bajar, en orden de tamaño.
const SALIDAS = [
  { name: 'Sale el arriendo', amount: 520000 },
  { name: 'Sale el súper', amount: 141000 },
  { name: 'Salen las cuentas', amount: 96800 },
  { name: 'Sale la tarjeta', amount: 74000 },
]
const GASTADO = SALIDAS.reduce((t, s) => t + s.amount, 0)

function saliendo(plata: number) {
  let suma = 0
  return SALIDAS.find(s => (suma += s.amount) >= plata) ?? null
}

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
  const ref = useRef<HTMLDivElement>(null)
  // Cuánto del gasto ya salió del bolsillo: 0 al llegar, 1 al terminar de bajar.
  const [vaciado, setVaciado] = useState(1)
  useAvance(ref, p => setVaciado(Math.min(1, p / 0.85)))
  const sale = vaciado > 0 && vaciado < 1 ? saliendo(GASTADO * vaciado) : null
  const queda = SUELDO - Math.round((GASTADO * vaciado) / 100) * 100
  const h = level(queda / SUELDO)
  return (
    <div className="w-full max-w-[620px] mx-auto">
      <div ref={ref} className="relative overflow-hidden" style={{ aspectRatio: '2 / 1', borderRadius: '0 0 9999px 9999px', background: '#24426F' }}>
        <div className="absolute inset-0" style={{ background: '#1B6DD4', transform: `translateY(${((1 - h) * 100).toFixed(2)}%)` }} />
        <div className="relative flex flex-col items-center text-center pt-[8%]" style={{ color: '#FFFFFF' }}>
          <p className="text-base sm:text-lg font-semibold">Te queda del sueldo de {month}</p>
          <p className="font-semibold tabular-nums leading-none mt-2" style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(2.5rem, 6.4vw, 4.75rem)', letterSpacing: '-0.02em' }}>{formatCLP(queda)}</p>
          <p className="mt-3 text-sm sm:text-base">{sale ? <>{sale.name}: <span className="tabular-nums">{formatCLP(sale.amount)}</span></> : <>de {formatCLP(SUELDO)}</>}</p>
        </div>
      </div>
      {daysToPay != null && <p className="mt-6 text-base text-center" style={{ color: '#C9D8F0' }}>{daysToPay === 0 ? 'Hoy llega el próximo sueldo.' : daysToPay === 1 ? 'El próximo sueldo llega mañana.' : `El próximo sueldo llega en ${daysToPay} días.`}</p>}
    </div>
  )
}
