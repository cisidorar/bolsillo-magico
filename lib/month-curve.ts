/**
 * Curva del mes: gasto acumulado día a día. Alimenta el héroe de /analisis.
 */
export interface DatedAmount { date: string; amount: number }

/**
 * Acumulado por día de un mes. El índice 0 es el día 1.
 * `uptoDay` corta la serie (mes en curso: hasta hoy); un gasto con fecha
 * posterior al corte se suma en el último punto, para que la curva termine
 * siempre en el mismo total que muestra la página.
 */
export function cumulativeByDay(expenses: DatedAmount[], uptoDay: number): number[] {
  const days = Math.max(1, uptoDay)
  const perDay = new Array<number>(days).fill(0)
  for (const e of expenses) {
    const day = Number(e.date.slice(8, 10))
    perDay[Math.min(Math.max(day, 1), days) - 1] += e.amount
  }
  let sum = 0
  return perDay.map(v => (sum += v))
}

/**
 * Barra de una categoría contra su límite. Dentro del límite la escala es el
 * límite; pasada, la escala es lo gastado y `limitPct` marca dónde estaba el
 * límite: así "3× el límite" se ve distinto de "10% sobre el límite".
 */
export function budgetBar(total: number, limit: number): { fillPct: number; limitPct: number | null; usedPct: number } {
  if (limit <= 0) return { fillPct: 0, limitPct: null, usedPct: 0 }
  const usedPct = Math.round((total / limit) * 100)
  if (total <= limit) return { fillPct: usedPct, limitPct: null, usedPct }
  return { fillPct: 100, limitPct: Math.round((limit / total) * 100), usedPct }
}
