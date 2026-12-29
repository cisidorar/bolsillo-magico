import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/** Navegación por año, con las mismas medidas que MonthNav. */
export default function YearNav({ year, currentYear }: { year: number; currentYear: number }) {
  const arrow = 'w-11 h-11 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--primary-soft)]'
  return (
    <nav className="flex items-center gap-0.5 rounded-xl p-0.5" style={{ background: 'var(--surface)', color: 'var(--primary-text)' }} aria-label="Año">
      <Link href={`/analisis?year=${year - 1}&view=anual`} className={arrow} aria-label={`Ver ${year - 1}`}>
        <ChevronLeft className="w-4 h-4" aria-hidden />
      </Link>
      <span className="text-sm font-bold tabular-nums min-w-[56px] text-center">{year}</span>
      {year < currentYear ? (
        <Link href={`/analisis?year=${year + 1}&view=anual`} className={arrow} aria-label={`Ver ${year + 1}`}>
          <ChevronRight className="w-4 h-4" aria-hidden />
        </Link>
      ) : (
        <span className="w-11 h-11 flex items-center justify-center opacity-30" aria-hidden><ChevronRight className="w-4 h-4" /></span>
      )}
    </nav>
  )
}
