import Link from 'next/link'

// Dentro de la app (menú a la vista): una tarjeta, no la página pública.
export default function NotFound() {
  return (
    <div className="px-4 lg:px-8 pt-6 lg:pt-8 pb-8">
      <div className="card p-6 lg:p-8 max-w-xl">
        <h1 className="text-2xl font-semibold" style={{ color: 'var(--ink)' }}>No encontramos esto.</h1>
        <p className="mt-2 text-base leading-relaxed" style={{ color: 'var(--ink-2)' }}>Puede que se haya eliminado o que el enlace esté incompleto.</p>
        <Link href="/inicio" className="cta-primary mt-5 inline-flex items-center min-h-[48px] px-5 rounded-2xl text-base font-bold">Volver al inicio</Link>
      </div>
    </div>
  )
}
