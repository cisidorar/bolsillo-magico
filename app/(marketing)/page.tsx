import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { getNowChile, nextPaydayDate, daysBetween, formatCLP } from '@/lib/utils'
import BolsilloHero from '@/components/landing/BolsilloHero'
import DiaDeCompra from '@/components/landing/DiaDeCompra'
import FraseGasto from '@/components/landing/FraseGasto'
import SueldoBolsillo from '@/components/landing/SueldoBolsillo'
import MesDeFijos from '@/components/landing/MesDeFijos'
import CuentaDividida from '@/components/landing/CuentaDividida'
import ArriendoMuestra from '@/components/landing/ArriendoMuestra'
import MobileCta from '@/components/landing/MobileCta'
import WaitlistForm from '@/components/landing/WaitlistForm'
import { MONTHS } from '@/components/landing/fechas'
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome'

// ── Landing pública (rediseño dic 2026) ─────────────────────────────────────
// El mundo es el logo: bolsillo (medio círculo), azul, blanco y estrella dorada.
// Cada sección tiene su propia forma y se puede tocar; nada de texto a un lado y
// tarjeta al otro. Reglas en DESIGN.md, «Portada pública». Datos ficticios
// siempre, y nunca el nombre de la dueña ni de la propiedad.

const H2 = 'font-semibold leading-[1.05] text-balance'
const h2Size = { fontSize: 'clamp(2.1rem, 4.6vw, 3.75rem)', letterSpacing: '-0.02em' }
const wrap = 'mx-auto max-w-6xl px-5 sm:px-8'

export default function LandingPage() {
  const { dateStr: today, year, month } = getNowChile()
  const prevM = month === 1 ? 12 : month - 1
  const prevY = month === 1 ? year - 1 : year
  const lastPay = nextPaydayDate(`${prevY}-${String(prevM).padStart(2, '0')}-01`, null, true)!
  const nextPay = nextPaydayDate(today, null, true)

  return (
    <div style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-3 focus:rounded-xl"
         style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
        Saltar al contenido
      </a>

      <SiteHeader home />

      <main id="contenido">
        <section className="hero-gradient lp-on-color overflow-hidden" style={{ color: '#FFFFFF' }}>
          <div className="mx-auto max-w-[1320px] px-5 sm:px-8 pt-8 pb-14 lg:pt-10 lg:pb-20 lg:min-h-[calc(100svh-72px)] grid lg:grid-cols-[1fr_1.05fr] gap-x-12 gap-y-6 items-center">
            <div className="min-w-0">
              <h1 className="lp-hero-in font-semibold leading-[1.02] text-balance" style={{ fontSize: 'clamp(2.6rem, 6vw, 5.25rem)', letterSpacing: '-0.025em' }}>
                Que la tarjeta no te pille por sorpresa.
              </h1>
              <p className="lp-hero-in mt-6 text-lg lg:text-xl leading-relaxed max-w-[42ch]" style={{ ['--i' as string]: 1 }}>
                Bolsillo Mágico es una app para llevar tus gastos. Te dice cuánto vas a pagar, qué día y cuánto te queda del sueldo.
              </p>
              <div id="hero-actions" className="lp-hero-in mt-8 flex flex-wrap items-center gap-x-3 gap-y-3" style={{ ['--i' as string]: 2 }}>
                <Link href="/demo" className="inline-flex items-center justify-center min-h-[56px] px-5 sm:px-7 rounded-2xl text-lg font-bold transition-transform active:scale-[.98]" style={{ background: '#FFC23C', color: '#0E2A52' }}>
                  Probar la demo
                </Link>
                <a href="#lista" className="inline-flex items-center justify-center min-h-[56px] px-2 sm:px-5 rounded-2xl text-lg font-bold underline underline-offset-[6px] decoration-2">Pedir acceso</a>
              </div>
              <p className="mt-5 text-base">
                ¿Llegaste por tu arriendo?{' '}
                <a href="#arriendo" className="font-bold underline underline-offset-4 inline-flex items-center min-h-[44px]">Esto es para ti</a>
              </p>
            </div>
            <BolsilloHero />
          </div>
        </section>

        <div id="pilares" className="scroll-mt-[72px]">
          <section id="tarjeta" className={`${wrap} py-20 lg:py-32`}>
            <h2 className="text-xl lg:text-2xl font-semibold mb-6" style={{ color: 'var(--ink-2)' }}>Un día puede ser un mes más para pagar.</h2>
            <DiaDeCompra />
            <p className="mt-4 text-base max-w-[62ch]" style={{ color: 'var(--ink-3)' }}>
              Ejemplo con una tarjeta que cierra el 20 y vence el 5. Vale si pagas el total facturado: en cuotas o pagando el mínimo hay intereses.
            </p>
          </section>

          <section id="registrar" className="py-20 lg:py-28" style={{ background: 'var(--surface)' }}>
            <div className={wrap}>
              <h2 className="text-xl lg:text-2xl font-semibold mb-6" style={{ color: 'var(--ink-2)' }}>Anotar un gasto es decir una frase.</h2>
              <FraseGasto />
              <p className="mt-4 text-lg leading-relaxed max-w-[60ch]" style={{ color: 'var(--ink-2)' }}>
                Eso es todo lo que registras. La app calcula en qué estado de cuenta cae. Si ya llevas una planilla, la importas en CSV.
              </p>
            </div>
          </section>

          <section id="sueldo" className="lp-on-color py-20 lg:py-28" style={{ background: '#0E2A52', color: '#FFFFFF' }}>
            <div className={wrap}>
              <h2 className={`${H2} text-center mx-auto max-w-[18ch]`} style={{ ...h2Size, color: '#FFFFFF' }}>Mira cuánto sueldo queda en el bolsillo.</h2>
              <p className="mt-5 mb-12 text-lg leading-relaxed text-center mx-auto max-w-[56ch]" style={{ color: '#C9D8F0' }}>
                Si te pagan a fin de mes, con ese sueldo vives el siguiente. La app lo cuenta así, y también lo que ya está comprometido en cuotas y cobros fijos.
              </p>
              <SueldoBolsillo month={MONTHS[Number(lastPay.slice(5, 7)) - 1]} daysToPay={nextPay ? daysBetween(today, nextPay) : null} />
            </div>
          </section>

          <section id="fijos" className={`${wrap} py-20 lg:py-32 grid lg:grid-cols-[1fr_1.5fr] gap-x-16 gap-y-10 items-start`}>
            <div className="lg:sticky lg:top-28">
              <h2 className={H2} style={{ ...h2Size, color: 'var(--ink)' }}>Lo fijo se anota solo.</h2>
              <p className="mt-5 text-lg leading-relaxed max-w-[42ch]" style={{ color: 'var(--ink-2)' }}>
                Suscripciones, cuotas y cuentas entran el día que corresponde. Si una sube de precio, te avisa. Si algo se repite y no lo marcaste, te lo sugiere.
              </p>
              <p className="mt-4 text-lg" style={{ color: 'var(--ink-2)' }}>Toca un día pintado.</p>
            </div>
            <MesDeFijos />
          </section>

          <section id="deben" className="py-20 lg:py-28" style={{ background: 'var(--surface-2)' }}>
            <div className={wrap}>
              <h2 className={`${H2} max-w-[24ch]`} style={{ ...h2Size, color: 'var(--ink)' }}>
                <span className="block">Pagaste {formatCLP(96000)}.</span> Tu gasto es {formatCLP(24000)}.
              </h2>
              <p className="mt-5 mb-10 text-lg leading-relaxed max-w-[58ch]" style={{ color: 'var(--ink-2)' }}>
                En tus gastos queda solo tu parte. El estado de cuenta sigue mostrando el total que cobra el banco, y sabes quién te debe y desde cuándo.
              </p>
              <CuentaDividida />
            </div>
          </section>

          <section aria-labelledby="modulos" className={`${wrap} py-20 lg:py-28`}>
            <h2 id="modulos" className={`${H2} max-w-[18ch]`} style={{ ...h2Size, color: 'var(--ink)' }}>Lo demás aparece solo si lo usas.</h2>
            <dl className="mt-10 space-y-8 lg:space-y-6">
              {([
                ['Viajes compartidos', 'Cada persona ve su parte. Si reparten según el sueldo, solo se comparte el porcentaje.'],
                ['Ahorro e inversiones', 'Depósitos, cuentas de ahorro y acciones en dólares, junto a tu patrimonio.'],
                ['Una propiedad en arriendo', 'El arriendo, las cuentas del mes y sus comprobantes, aparte de tus gastos.'],
              ] as const).map(([t, d]) => (
                <div key={t} className="grid lg:grid-cols-[1fr_1.2fr] gap-x-12 gap-y-1 lg:items-baseline">
                  <dt className="text-2xl lg:text-3xl font-semibold" style={{ fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--primary-text)' }}>{t}</dt>
                  <dd className="text-lg leading-relaxed max-w-[52ch]" style={{ color: 'var(--ink-2)' }}>{d}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        {/* Quien llega por un arriendo: no es usuario de la app y no busca una. */}
        <section id="arriendo" className="scroll-mt-[72px] py-20 lg:py-28" style={{ background: '#FFC23C', color: '#0E2A52' }}>
          <div className={`${wrap} grid lg:grid-cols-[1.25fr_1fr] gap-x-16 gap-y-12 items-center`}>
            <div>
              <h2 className={H2} style={{ ...h2Size, color: '#0E2A52' }}>¿Te llegó un enlace por tu arriendo?</h2>
              <p className="mt-6 text-xl leading-relaxed max-w-[46ch] font-medium">No necesitas cuenta ni instalar nada. Tu enlace abre una página donde ves qué falta este mes y subes tus comprobantes.</p>
              <ul className="mt-6 space-y-3 text-lg leading-relaxed max-w-[52ch] list-disc pl-5">
                <li>No te pide claves ni datos de tu tarjeta, y no se paga por ahí.</li>
                <li>Lo que subes lo ve quien te arrienda, no las demás personas que usan la app.</li>
                <li>¿Perdiste el enlace? Búscalo en tu correo o pídeselo a quien te arrienda.</li>
              </ul>
              <Link href="/seguridad#arriendo" className="mt-5 text-lg font-bold underline underline-offset-4 inline-flex items-center min-h-[44px]">Qué se guarda y quién lo ve</Link>
            </div>
            <ArriendoMuestra month={MONTHS[month - 1]} />
          </div>
        </section>

        <section className={`${wrap} py-20 lg:py-32`}>
          <h2 className="font-semibold leading-[1.02] text-balance max-w-[14ch]" style={{ fontSize: 'clamp(2.6rem, 8vw, 6rem)', letterSpacing: '-0.03em', color: 'var(--ink)' }}>
            Nunca te pedimos la clave del banco.
          </h2>
          <div className="mt-8 lg:ml-auto max-w-[56ch] space-y-4 text-lg leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            <p>La app no se conecta a tu banco. Ninguna otra persona con cuenta puede ver tus gastos, y te los llevas en CSV cuando quieras.</p>
            <p>Tampoco vendemos tus datos, ni movemos tu plata, ni damos asesoría.</p>
            <Link href="/seguridad" className="font-bold underline underline-offset-4 inline-flex items-center min-h-[44px]" style={{ color: 'var(--primary-text)' }}>Cómo cuidamos tus datos</Link>
          </div>
        </section>

        <section className={`${wrap} pb-20 lg:pb-32 grid lg:grid-cols-[1fr_1.8fr] gap-x-16 gap-y-8`}>
          <h2 className={H2} style={{ ...h2Size, color: 'var(--ink)' }}>Antes de que preguntes</h2>
          <div className="space-y-2">
            {[
              ['¿Tengo que anotar todos mis gastos a mano?',
                'Sí: un gasto es el monto, la categoría y con qué pagaste. A cambio, lo fijo se registra solo el día que corresponde, y si ya llevas una planilla la importas en CSV.'],
              ['¿Por qué no se conecta a mi banco?',
                'Para no pedirte nunca tu clave ni depender de una conexión que puede romperse. El costo es que registras tú; lo que ganas es saber, antes de que llegue el estado, cuánto viene y cuándo lo pagas.'],
              ['¿Funciona con mi tarjeta?',
                'Con cualquier tarjeta de crédito: indicas el día en que factura y el día en que vence, y la app calcula en qué estado cae cada compra. También sirve para débito y efectivo.'],
              ['¿Quién puede ver mis datos?',
                'En la app, solo tú: ninguna otra persona con cuenta puede ver tus gastos. Quien administra Bolsillo Mágico mantiene la base de datos y técnicamente tiene acceso a ella. Está explicado en la página de seguridad.'],
              ['¿Quién está detrás?',
                'Es un proyecto personal hecho en Chile, no una empresa ni un banco. Hoy lo usa un grupo pequeño de personas invitadas.'],
              ['¿Es asesoría financiera?',
                'No. Es una herramienta de seguimiento: te muestra lo que ya pasó y lo que viene, no te dice qué hacer con tu plata.'],
              ['¿Cómo entro?',
                'Por invitación. Puedes probar la demo sin cuenta y, si quieres usarla, deja tu correo en el formulario de abajo. Si arriendas, no necesitas cuenta: entras con tu enlace.'],
            ].map(([q, a]) => (
              <details key={q} className="lp-faq group rounded-2xl" style={{ background: 'var(--surface)' }}>
                <summary className="flex items-center justify-between gap-4 min-h-[56px] px-5 py-3 cursor-pointer list-none [&::-webkit-details-marker]:hidden text-lg font-semibold rounded-2xl"
                  style={{ color: 'var(--ink)' }}>
                  {q}
                  <ChevronDown className="w-5 h-5 shrink-0 transition-transform duration-200 group-open:rotate-180" style={{ color: 'var(--ink-3)' }} aria-hidden />
                </summary>
                <p className="lp-faq-a px-5 pb-5 text-base leading-relaxed max-w-[60ch]" style={{ color: 'var(--ink-2)' }}>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section id="lista" className="hero-gradient lp-on-color scroll-mt-[72px] overflow-hidden" style={{ color: '#FFFFFF' }}>
          <div className={`${wrap} pt-20 lg:pt-28 flex flex-col items-center text-center`}>
            <h2 className={H2} style={{ fontSize: 'clamp(2.6rem, 6vw, 5rem)', letterSpacing: '-0.025em', color: '#FFFFFF' }}>Pide acceso.</h2>
            <p className="mt-5 mb-8 text-lg leading-relaxed max-w-[48ch]">
              Es un proyecto personal que se comparte por invitación. Deja tu correo y te escribimos si hay un lugar para ti.
            </p>
            <WaitlistForm />
            {/* El logo cierra la página, recortado por el borde. */}
            <div className="mt-14 w-full max-w-[520px]" aria-hidden>
              <svg viewBox="0 0 100 100" className="mx-auto block w-14"><path d="M50 0 61 39 100 50 61 61 50 100 39 61 0 50 39 39Z" fill="#FFC23C" /></svg>
              <div className="mt-6 h-[90px] lg:h-[130px] overflow-hidden"><div className="w-full" style={{ aspectRatio: '2 / 1', background: '#FFFFFF', borderRadius: '0 0 9999px 9999px' }} /></div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter year={year} extraBottomPad />

      <MobileCta />
    </div>
  )
}
