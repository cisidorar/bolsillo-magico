'use client'

import { useState } from 'react'
import { currentStatementRange, statementDueDate, formatCLP } from '@/lib/utils'
import { CLOSING, DUE_DAY, dayMonth } from './fechas'

const AMOUNTS = [18500, 6900, 42990]
const CATS = ['comida', 'transporte', 'salud', 'ropa']
const PAY = ['la Visa', 'débito', 'efectivo']

// Registrar un gasto, dicho como se dice: una frase con tres huecos. Cada hueco
// es un botón que pasa a la opción siguiente.
export default function FraseGasto() {
  const [a, setA] = useState(0)
  const [c, setC] = useState(0)
  const [p, setP] = useState(0)
  const cur = currentStatementRange(CLOSING)
  const slot = 'lp-slot inline-flex items-center rounded-2xl px-3 sm:px-5 min-h-[44px] tabular-nums transition-transform active:scale-[.97]'
  const st = { background: 'var(--primary-soft)', color: 'var(--primary-text)' }
  return (
    <div>
      <p className="font-semibold leading-[1.45] lg:leading-[1.4]" style={{ fontFamily: 'var(--font-fredoka), sans-serif', fontSize: 'clamp(1.9rem, 4.4vw, 3.5rem)', letterSpacing: '-0.015em', color: 'var(--ink)' }}>
        Gasté <button type="button" className={slot} style={st} onClick={() => setA((a + 1) % AMOUNTS.length)} aria-label={`Monto: ${formatCLP(AMOUNTS[a])}. Cambiar`}>{formatCLP(AMOUNTS[a])}</button>{' '}
        <span className="whitespace-nowrap">en <button type="button" className={slot} style={st} onClick={() => setC((c + 1) % CATS.length)} aria-label={`Categoría: ${CATS[c]}. Cambiar`}>{CATS[c]}</button></span>{' '}
        <span className="whitespace-nowrap">con <button type="button" className={slot} style={st} onClick={() => setP((p + 1) % PAY.length)} aria-label={`Medio de pago: ${PAY[p]}. Cambiar`}>{PAY[p]}</button></span>
      </p>
      <p className="mt-6 text-lg font-semibold" aria-live="polite" style={{ color: 'var(--ink)' }}>
        {p === 0 ? `Lo pagas el ${dayMonth(statementDueDate(cur.month, cur.year, DUE_DAY))}, con el resto de la Visa.` : 'Ya salió de tu plata: cuenta en el mes de hoy.'}
      </p>
    </div>
  )
}
