'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'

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

/**
 * Une una pieza al avance del scroll: `avanzar` recibe de 0 a 1 entre `start` y
 * `end`, y retrocede al subir. GSAP se descarga aparte y solo si hace falta.
 * Con `activo` en false (la persona ya tocó la pieza) o movimiento reducido no hace nada.
 * Dentro de un `.lp-pin` avanza justo mientras la pieza está fija en pantalla.
 */
export function useAvance(
  ref: RefObject<HTMLElement | null>,
  avanzar: (p: number) => void,
  { activo = true, start = 'top top', end = 'bottom bottom' }: { activo?: boolean; start?: string; end?: string } = {},
) {
  const cb = useRef(avanzar)
  useEffect(() => { cb.current = avanzar })
  useEffect(() => {
    const el = ref.current
    if (!el || !activo || sinMovimiento()) return
    let vivo = true
    let limpiar = () => {}
    Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (!vivo) return
      gsap.registerPlugin(ScrollTrigger)
      const avance = { p: 0 }
      const tramo = el.closest<HTMLElement>('.lp-pin')
      const fija = tramo?.firstElementChild as HTMLElement | undefined
      const tope = () => parseFloat(getComputedStyle(fija!).top) || 0
      const rango = tramo && fija
        ? { trigger: tramo, start: () => `top ${tope()}px`, end: () => `bottom ${tope() + fija.offsetHeight}px` }
        : { trigger: el, start, end }
      const tween = gsap.to(avance, {
        p: 1, ease: 'none', onUpdate: () => cb.current(avance.p),
        scrollTrigger: { ...rango, scrub: 0.35 },
      })
      cb.current(avance.p)
      // Las fuentes o una frase que cambia de largo mueven lo que viene después.
      let t: ReturnType<typeof setTimeout>
      const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => ScrollTrigger.refresh(), 150) })
      ro.observe(document.body)
      limpiar = () => { clearTimeout(t); ro.disconnect(); tween.scrollTrigger?.kill(); tween.kill() }
    }).catch(() => {}) // sin GSAP la pieza queda en su estado final
    return () => { vivo = false; limpiar() }
  }, [ref, activo, start, end])
}
