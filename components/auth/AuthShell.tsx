import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome'
import { BolsilloCierre } from '@/components/site/Bolsillo'

// Cáscara común de las pantallas de acceso (login, crear/cambiar contraseña).
// Antes cada una tenía su propio fondo, tarjeta y CSS; ahora son una sola cara.
// Server Component: sin estado, solo estructura y estilos de los campos.
export default function AuthShell({ title, subtitle, children, footer, logoLink = true, back, chrome = false, aside, wide = false }: {
  title: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
  /** En la app instalada (PWA) el logo no debe sacar a la persona hacia la landing. */
  logoLink?: boolean
  /** Enlace visible para volver (a la landing). En la app instalada no se muestra. */
  back?: { href: string; label: string }
  /** Encabezado y pie del sitio (mismos que la landing), para que el login no se sienta como otra ventana. Reemplaza al logo y al «volver». */
  chrome?: boolean
  /** Solo con chrome y en pantallas anchas: lo que va a la izquierda de la tarjeta, como el texto del hero de la landing. */
  aside?: React.ReactNode
  /** Tarjeta más ancha (formularios largos, como crear la cuenta). */
  wide?: boolean
}) {
  const maxW = wide ? 'max-w-md' : 'max-w-sm'
  const styles = (
      <style>{`
        @keyframes auth-spin { to { transform: rotate(360deg); } }
        .auth-spinner { animation: auth-spin .7s linear infinite; }
        .auth-field {
          display:flex; align-items:center; gap:10px;
          background: var(--surface-2); border:1.5px solid transparent;
          border-radius:14px; padding:0 14px; min-height:52px;
        }
        .auth-field:focus-within { border-color: var(--primary); box-shadow: 0 0 0 3px var(--primary-soft); }
        .auth-field[data-invalid="true"] { border-color: var(--coral-ink); }
        /* 16px: por debajo de eso iOS Safari hace zoom al enfocar el campo. */
        .auth-field input {
          flex:1; background:transparent; border:none; outline:none;
          font-size:16px; color: var(--ink); font-family:inherit; min-width:0; min-height:48px;
        }
        .auth-field input::placeholder { color: var(--ink-3); }
        /* Edge pinta su propio ojo en los campos de contraseña: se oculta para que no haya dos. */
        .auth-field input::-ms-reveal, .auth-field input::-ms-clear { display:none; }
      `}</style>
  )
  const body = (
    <>
      <div className={`card w-full ${maxW} p-6 ${wide ? 'sm:p-8' : ''}`}>
        <h1 className="text-2xl font-semibold" style={{ color: 'var(--ink)' }}>{title}</h1>
        {subtitle && <p className="text-base mt-1" style={{ color: 'var(--ink-2)' }}>{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>

      {footer && <div className={`text-base mt-6 text-center ${maxW}`} style={{ color: '#FFFFFF' }}>{footer}</div>}
    </>
  )

  if (chrome) {
    return (
      <div className="min-h-svh flex flex-col hero-gradient lp-on-color">
        {styles}
        <SiteHeader current="login" />
        <main className="flex-1 w-full mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 pb-12 lg:pt-10 lg:pb-0 grid lg:grid-cols-[1fr_25rem] lg:gap-x-16 items-center justify-items-center lg:justify-items-stretch">
          {aside && <div className="hidden lg:flex flex-col justify-between self-stretch min-w-0 gap-12" style={{ color: '#FFFFFF' }}><div className="my-auto">{aside}</div><BolsilloCierre /></div>}
          <div className={`w-full ${maxW} flex flex-col items-center lg:pb-16 ${aside ? '' : 'lg:col-span-2 lg:mx-auto'}`}>{body}</div>
        </main>
        <div style={{ background: 'var(--bg)' }}><SiteFooter year={new Date().getFullYear()} /></div>
      </div>
    )
  }

  return (
    <main className="min-h-svh flex flex-col items-center justify-center px-5 py-10 hero-gradient lp-on-color"
          style={{ paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}>
      {styles}
      {back && (
        <div className={`w-full ${maxW} mb-2`}>
          <Link href={back.href} className="inline-flex items-center gap-1.5 min-h-[44px] -ml-1 pr-3 text-base font-semibold" style={{ color: '#FFFFFF' }}>
            <ArrowLeft className="w-4 h-4" aria-hidden /> {back.label}
          </Link>
        </div>
      )}

      {logoLink ? (
        <Link href="/" className="flex flex-col items-center mb-7 min-h-[44px]" aria-label="Bolsillo Mágico, ir al inicio">
        {/* <img> plano: el SVG no pasa por next/image sin dangerouslyAllowSVG. Decorativo: el nombre ya está en el título. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/bolsillo-magico-icono-invertido.svg" alt="" width={56} height={56} className="mb-3 rounded-2xl" />
        <span className="text-xl" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: '#FFFFFF' }}>
          <span style={{ fontWeight: 500 }}>Bolsillo </span><span style={{ fontWeight: 600 }}>Mágico</span>
        </span>
      </Link>
      ) : (
        <div className="flex flex-col items-center mb-7">
        {/* <img> plano: el SVG no pasa por next/image sin dangerouslyAllowSVG. Decorativo: el nombre ya está en el título. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/bolsillo-magico-icono-invertido.svg" alt="" width={56} height={56} className="mb-3 rounded-2xl" />
        <span className="text-xl" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: '#FFFFFF' }}>
          <span style={{ fontWeight: 500 }}>Bolsillo </span><span style={{ fontWeight: 600 }}>Mágico</span>
        </span>
      </div>
      )}

      {body}
    </main>
  )
}
