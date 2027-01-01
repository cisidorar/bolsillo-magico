// ── El bolsillo de una meta (ene 2027) ──────────────────────────────────────
// El bolsillo es medio círculo y se llena por ÁREA, no por alto: con 50% de la
// meta, la mitad del dibujo está pintada (DESIGN.md, «El bolsillo guarda algo»).

/** Alto del nivel (0 = fondo, 1 = borde) para que el área llena sea `fraction`. */
export function pocketLevel(fraction: number): number {
  if (!(fraction > 0)) return 0
  if (fraction >= 1) return 1
  let lo = 0, hi = 1
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2, d = 1 - t
    const filled = (Math.acos(d) - d * Math.sqrt(1 - d * d)) / (Math.PI / 2)
    if (filled < fraction) lo = t; else hi = t
  }
  return (lo + hi) / 2
}

/** Cuántas monedas caen por un aporte: más plata, más monedas, sin pasarse. */
export function coinCount(amount: number): number {
  if (amount <= 0) return 0
  return Math.max(3, Math.min(26, Math.round(Math.log10(Math.max(amount, 1000) / 1000) * 6)))
}

/** Último cuarto de la meta (25, 50, 75, 100) que se cruzó al pasar de `from` a `to`, o null. */
export function crossedMilestone(from: number, to: number, target: number): number | null {
  for (const pct of [100, 75, 50, 25]) {
    const at = Math.ceil(target * pct / 100)
    if (from < at && to >= at) return pct
  }
  return null
}

export interface Suggestion { label: string; amount: number }

/** Montos para aportar con un toque. Ninguno supera lo que falta ni se repite. */
export function contributionSuggestions(
  remaining: number, perMonth: number | null, milestone: { pct: number; missing: number } | null,
): Suggestion[] {
  const all: Suggestion[] = [
    { label: '', amount: 10000 },
    { label: '', amount: 50000 },
    ...(perMonth ? [{ label: 'Cuota del mes', amount: perMonth }] : []),
    ...(milestone ? [{ label: milestone.pct === 100 ? 'Completarla' : `Llegar al ${milestone.pct}%`, amount: milestone.missing }] : []),
  ]
  const seen = new Set<number>()
  return all
    .filter(s => s.amount > 0 && s.amount <= remaining)
    .reverse()                                  // si se repite el monto, gana el que tiene nombre
    .filter(s => !seen.has(s.amount) && !!seen.add(s.amount))
    .sort((a, b) => a.amount - b.amount)
}
