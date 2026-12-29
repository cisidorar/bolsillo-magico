// Espeja Estado: encabezado, resumen y lista a la izquierda, avisos y lo tuyo a la derecha.
export default function Loading() {
  const box = (cls: string) => <div className={`rounded-xl ${cls}`} style={{ background: 'var(--surface-2)' }} />
  return (
    <div className="px-4 lg:px-8 pt-6 lg:pt-8 pb-8 animate-pulse" aria-hidden>
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-6">
        <div className="space-y-2">{box('h-8 w-48')}{box('h-4 w-56')}</div>
        <div className="flex gap-2 flex-wrap">{box('h-12 w-36')}{box('h-12 w-64')}</div>
      </div>
      <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
        <div className="space-y-5">
          <div className="h-60 rounded-3xl" style={{ background: 'var(--surface-2)' }} />
          <div className="card p-4 space-y-4">{[0, 1, 2, 3].map(i => <div key={i}>{box('h-10')}</div>)}</div>
        </div>
        <div className="space-y-5">
          <div className="card p-5 space-y-3">{box('h-4 w-1/2')}{box('h-4')}{box('h-4 w-3/4')}</div>
        </div>
      </div>
    </div>
  )
}
