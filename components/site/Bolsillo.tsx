import { SiteHeader, Wordmark } from './SiteChrome'

// Las piezas del logo en grande, compartidas por todo lo público.

export function Estrella({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`block ${className}`} aria-hidden>
      <path d="M50 0 61 39 100 50 61 61 50 100 39 61 0 50 39 39Z" fill="#FFC23C" />
    </svg>
  )
}

/** El logo que cierra una página azul, recortado por el borde de abajo. */
export function BolsilloCierre({ className = '' }: { className?: string }) {
  return (
    <div className={`w-full max-w-[520px] ${className}`} aria-hidden>
      <Estrella className="mx-auto w-14" />
      <div className="mt-6 h-[90px] lg:h-[130px] overflow-hidden">
        <div className="w-full" style={{ aspectRatio: '2 / 1', background: '#FFFFFF', borderRadius: '0 0 9999px 9999px' }} />
      </div>
    </div>
  )
}

/** Botón y enlace sobre el azul. */
export const botonDorado = 'inline-flex items-center justify-center min-h-[56px] px-6 rounded-2xl text-lg font-bold transition-transform active:scale-[.98] bg-[#FFC23C] text-[#0E2A52]'
export const enlaceClaro = 'inline-flex items-center min-h-[44px] font-bold underline underline-offset-4'

/**
 * Página de un solo mensaje: enlace vencido, página que no existe, error.
 * `plain` deja solo la marca, sin menú: para quien no viene a ver el sitio.
 */
export function PaginaMensaje({ title, children, actions, plain = false }: {
  title: string; children: React.ReactNode; actions?: React.ReactNode; plain?: boolean
}) {
  return (
    <div className="min-h-svh flex flex-col hero-gradient lp-on-color overflow-hidden" style={{ color: '#FFFFFF' }}>
      {plain ? <header className="px-5 h-[72px] flex items-center"><Wordmark onBrand /></header> : <SiteHeader />}
      <main className="flex-1 flex flex-col items-center justify-between text-center px-5 pt-[9vh] gap-12">
        <div className="flex flex-col items-center">
          <h1 className="font-semibold leading-[1.04] text-balance max-w-[16ch]" style={{ fontSize: 'clamp(2.4rem, 6vw, 4.75rem)', letterSpacing: '-0.025em', color: '#FFFFFF' }}>{title}</h1>
          <div className="mt-5 text-lg lg:text-xl leading-relaxed max-w-[44ch] space-y-2 text-balance">{children}</div>
          {actions && <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-lg">{actions}</div>}
        </div>
        <BolsilloCierre />
      </main>
    </div>
  )
}
