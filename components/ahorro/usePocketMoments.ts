'use client'

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { coinCount, crossedMilestone } from '@/lib/pocket-level'
import type { PocketState } from './pocket-engine'
import type { PocketHandle } from './GoalPocket'

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Si el total sube (un aporte, un depósito asignado, intereses) caen monedas, y
 * al cruzar un cuarto de la meta salen estrellas. `quiet`: se está mirando un
 * mes pasado, así que no caen monedas. Devuelve el cuarto recién cruzado.
 */
export function usePocketMoments(
  pocket: RefObject<PocketHandle | null>, total: number, target: number, state: PocketState, quiet = false,
) {
  const [reached, setReached] = useState<number | null>(null)
  const lastTotal = useRef(total)
  const party = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useBeforePaint(() => {
    const before = lastTotal.current
    if (before === total) return
    lastTotal.current = total
    clearTimeout(party.current)
    if (total < before) { setReached(null); return }
    if (!quiet) pocket.current?.drop(state, coinCount(total - before))
    const hit = crossedMilestone(before, total, target)
    setReached(hit)
    if (hit) party.current = setTimeout(() => pocket.current?.celebrate(hit === 100), 1300)
  })
  useEffect(() => () => clearTimeout(party.current), [])
  return [reached, setReached] as const
}
