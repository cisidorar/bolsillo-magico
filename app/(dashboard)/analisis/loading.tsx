const Block = ({ className = '', style }: { className?: string; style?: React.CSSProperties }) => (
  <div className={`rounded-lg ${className}`} style={{ background: 'var(--surface-2)', ...style }} />
)
const OnHero = ({ className = '' }: { className?: string }) => (
  <div className={`rounded-lg ${className}`} style={{ background: 'rgba(255,255,255,0.22)' }} />
)

/** Espejo de la vista Mensual: héroe + reparto, qué cambió, dos columnas. */
export default function LoadingAnalisis() {
  return (
    <div className="px-4 lg:px-8 pt-2 lg:pt-8 pb-8 animate-pulse" aria-busy="true" aria-label="Cargando análisis">
      <div className="flex items-start justify-between mb-5">
        <div className="space-y-2">
          <Block className="h-8 w-32" />
          <Block className="h-4 w-44" />
        </div>
        <Block className="h-12 w-44" />
      </div>
      <Block className="h-11 w-full lg:w-80 mb-5" />

      <div className="grid gap-5 mb-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="hero-gradient rounded-3xl px-5 py-5 lg:px-7 lg:py-6">
          <OnHero className="h-4 w-44" />
          <OnHero className="h-11 w-56 mt-3" />
          <OnHero className="h-[150px] w-full mt-12" />
          <OnHero className="h-9 w-72 max-w-full mt-9" />
        </div>
        <div className="card p-5 space-y-5">
          <Block className="h-4 w-44" />
          <Block className="h-7 w-32" />
          <Block className="h-3 w-full" />
          {[1, 2, 3].map(i => <Block key={i} className="h-10 w-full" />)}
        </div>
      </div>

      <div className="card p-4 lg:p-6 mb-5">
        <Block className="h-4 w-48 mb-5" />
        <div className="grid lg:grid-cols-2 gap-x-8 gap-y-4">
          {[1, 2, 3, 4].map(i => <Block key={i} className="h-11 w-full" />)}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="card p-4 lg:p-5 lg:col-start-2 lg:row-start-1 space-y-4">
          <Block className="h-4 w-48" />
          {[1, 2, 3, 4, 5, 6, 7].map(i => <Block key={i} className="h-11 w-full" />)}
        </div>
        <div className="space-y-5 lg:col-start-1 lg:row-start-1">
          <div className="card p-4 lg:p-5 space-y-3">
            <Block className="h-4 w-28" />
            {[1, 2, 3].map(i => <Block key={i} className="h-11 w-full" />)}
          </div>
          <div className="card p-4 flex items-end gap-1.5 h-56">
            {[90, 80, 80, 50, 70, 60].map((h, i) => <Block key={i} className="flex-1" style={{ height: `${h}%` }} />)}
          </div>
        </div>
      </div>
    </div>
  )
}
