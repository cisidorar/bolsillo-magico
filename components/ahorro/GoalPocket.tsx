'use client'

import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { PocketEngine, type PocketState } from './pocket-engine'

export interface PocketHandle { drop: (state: PocketState, coins: number) => void; celebrate: (big: boolean) => void }

/**
 * El bolsillo de una meta. El canvas cubre la tarjeta (`relative` en el padre)
 * y no recibe toques; los recibe la caja del bolsillo. Fuera de pantalla no
 * gasta batería y con movimiento reducido se dibuja quieto, ya lleno.
 */
export default function GoalPocket({ state, pct, name, hint, compact = false, ref }: {
  state: PocketState; pct: number; name: string; hint?: string; compact?: boolean; ref?: Ref<PocketHandle>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const engine = useRef<PocketEngine | null>(null)
  const latest = useRef(state)
  const lastX = useRef<number | null>(null)
  const applied = useRef('')
  const entered = useRef(false)

  useEffect(() => {
    const el = canvas.current, b = box.current
    if (!el || !b) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const e = new PocketEngine(el, b, latest.current, still, compact)
    engine.current = e
    applied.current = JSON.stringify(latest.current)
    entered.current = false
    e.measure()
    const ro = new ResizeObserver(() => e.measure())
    ro.observe(el); ro.observe(b)
    const theme = new MutationObserver(() => e.measure())
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] })
    const io = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) { e.stop(); return }
      e.start()
      if (!entered.current) {              // la primera vez que se ve, se llena
        entered.current = true
        const s = latest.current
        if (s.deposits + s.accounts > 0) e.set(s, 12)
      }
    }, { threshold: 0.15 })
    io.observe(b)
    return () => { e.stop(); ro.disconnect(); theme.disconnect(); io.disconnect(); engine.current = null }
  }, [compact])

  const key = JSON.stringify(state)
  useEffect(() => {
    latest.current = state
    if (applied.current === key) return
    applied.current = key
    engine.current?.set(state)
  }, [key, state])

  useImperativeHandle(ref, () => ({
    drop(s, coins) { latest.current = s; applied.current = JSON.stringify(s); engine.current?.set(s, coins) },
    celebrate(big) { engine.current?.celebrate(big) },
  }), [])

  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true" />
      <div className={compact ? 'pt-6 flex-shrink-0' : 'px-9 pt-14'}>
        <div ref={box} role="progressbar" aria-label={`Avance de ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
          className={`cursor-pointer flex items-center justify-center ${compact ? 'w-[112px]' : 'mx-auto w-full max-w-[420px] pb-[8%]'}`}
          style={{ aspectRatio: '2 / 1', borderRadius: '0 0 9999px 9999px', background: 'var(--surface-2)', touchAction: 'pan-y' }}
          onPointerMove={e => {
            const prev = lastX.current; lastX.current = e.clientX
            if (prev !== null) engine.current?.touch(e.clientX, e.clientX - prev, false)
          }}
          onPointerLeave={() => { lastX.current = null }}
          onPointerDown={e => engine.current?.touch(e.clientX, 0, true)}>
          {hint && state.ghost === null && <p className="text-sm font-semibold text-center max-w-[16ch] text-balance pointer-events-none" style={{ color: 'var(--ink-2)' }}>{hint}</p>}
        </div>
      </div>
    </>
  )
}
