'use client'

import { useEffect, useRef, useState } from 'react'

/** Número que rueda de su valor anterior al nuevo. Al cargar muestra el real: nunca parte de cero. */
export function useRollingNumber(value: number, ms = 1100): number {
  const [shown, setShown] = useState(value)
  const current = useRef(value)
  useEffect(() => {
    const from = current.current
    if (from === value) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = reduce ? 1 : Math.min(1, Math.max(0, (t - t0) / ms))
      const n = p === 1 ? value : Math.round(from + (value - from) * (1 - Math.pow(1 - p, 4)))
      current.current = n; setShown(n)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms])
  return shown
}
