// Espeja la página: encabezado, el hero del sueldo y, al lado, el gráfico del
// año con el historial de 12 meses.
export default function Loading() {
  return (
    <div className="px-4 lg:px-8 pt-6 lg:pt-8 pb-12 animate-pulse">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div className="space-y-2">
          <div className="h-9 w-36 rounded-xl" style={{ background: 'var(--surface-2)' }} />
          <div className="h-4 w-72 max-w-full rounded-lg" style={{ background: 'var(--surface-2)' }} />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-11 w-40 rounded-xl" style={{ background: 'var(--surface-2)' }} />
          <div className="h-11 w-28 rounded-xl" style={{ background: 'var(--surface-2)' }} />
        </div>
      </div>

      <div className="card p-5 lg:p-8 mb-5 h-[380px] lg:h-[280px]" style={{ background: 'var(--surface-2)' }} />

      <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-[3fr_2fr] lg:gap-5 lg:items-start">
        <div className="card p-4 lg:p-6 space-y-4">
          <div className="h-4 w-48 rounded" style={{ background: 'var(--surface-2)' }} />
          <div className="h-40 lg:h-56 rounded-2xl" style={{ background: 'var(--surface-2)' }} />
          <div className="h-20 rounded-2xl" style={{ background: 'var(--surface-2)' }} />
        </div>
        <div className="card overflow-hidden py-3">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="px-4 lg:px-6 py-3">
              <div className="h-5 rounded-lg" style={{ background: 'var(--surface-2)' }} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
