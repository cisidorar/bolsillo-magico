'use client'

import { useEffect, useRef, useState } from 'react'

export const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Para animar una pieza cuando se llega a ella, una sola vez. Parte en
 * 'quieto' (el estado final, que es lo que se ve sin JS o con movimiento
 * reducido); solo si la pieza está más abajo pasa a 'antes' y luego a 'dentro'.
 */
export function useAlEntrar<T extends HTMLElement>(threshold = 0.4) {
  const ref = useRef<T>(null)
  const [estado, setEstado] = useState<'quieto' | 'antes' | 'dentro'>('quieto')
  useEffect(() => {
    const el = ref.current
    if (!el || sinMovimiento() || el.getBoundingClientRect().top < window.innerHeight) return
    setEstado('antes')
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      setEstado('dentro')
      io.disconnect()
    }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return { ref, estado }
}
