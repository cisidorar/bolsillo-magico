/**
 * Cierre estimado del año: lo ya gastado en meses completos, más el mes en
 * curso (al menos el promedio), más el promedio por cada mes que falta.
 * No es promedio × 12: quien empezó a registrar en abril no gastó desde enero.
 * null con menos de 2 meses completos.
 */
export function projectYearEnd(totals: number[], currentMonth: number): number | null {
  const complete = totals.slice(0, currentMonth - 1).filter(t => t > 0)
  if (complete.length < 2) return null
  const sum = complete.reduce((s, t) => s + t, 0)
  const avg = sum / complete.length
  return Math.round(sum + Math.max(avg, totals[currentMonth - 1] ?? 0) + avg * (12 - currentMonth))
}
