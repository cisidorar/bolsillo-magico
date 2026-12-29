import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader, SiteFooter } from '@/components/site/SiteChrome'
import { BolsilloCierre, botonDorado, enlaceClaro } from '@/components/site/Bolsillo'

const title = 'Cómo cuidamos tus datos — Bolsillo Mágico'
const description =
  'Qué guardamos, dónde, quién puede verlo y qué no hacemos. Sin claves bancarias, sin rastreadores de terceros y con tus gastos exportables en CSV.'

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: 'https://www.bolsillomagico.com/seguridad' },
}

// Solo lo que se puede verificar en el código y la configuración de la app.
// Si algo de acá cambia (un proveedor, una función de IA, el borrado de
// cuenta), esta página se corrige antes de publicar el cambio.
const sections: { id?: string; title: string; items: { head: string; body: string }[] }[] = [
  {
    title: 'Lo que no hacemos',
    items: [
      { head: 'No nos conectamos a tu banco', body: 'Nunca te pedimos la clave de tu banco ni de tus tarjetas. Registras tú tus gastos, o importas un CSV.' },
      { head: 'No hay rastreadores de terceros', body: 'La app no carga analítica ni publicidad de terceros, y tu navegador solo puede conectarse a nuestro propio servidor y a la base de datos.' },
      { head: 'No vendemos tus datos', body: 'No hay publicidad ni modelo de negocio que dependa de tus movimientos.' },
      { head: 'No movemos plata ni damos asesoría', body: 'Bolsillo Mágico no es un banco ni custodia dinero: es una herramienta de seguimiento. Lo que muestra no es una recomendación financiera.' },
    ],
  },
  {
    title: 'Cómo se guardan',
    items: [
      { head: 'Una base de datos administrada', body: 'Tus datos viven en una base de datos Postgres administrada por Supabase. Viajan por HTTPS y el proveedor los cifra en reposo.' },
      { head: 'Cada persona ve solo lo suyo', body: 'La propia base de datos aplica reglas por usuario: aunque hubiera un error en la aplicación, una consulta solo puede leer las filas de tu cuenta.' },
      { head: 'Quien administra tiene acceso a la base', body: 'Bolsillo Mágico es un proyecto personal. Quien lo mantiene administra la base de datos y técnicamente puede ver lo que hay en ella, aunque la app no le muestra los gastos de otras cuentas.' },
      { head: 'Los servicios que usamos', body: 'Supabase guarda los datos, Vercel publica la página y Resend envía los correos.' },
      { head: 'Sesión verificada', body: 'Cada visita a una página privada vuelve a validar tu sesión con el servidor de autenticación, no solo con lo que guarda tu navegador.' },
    ],
  },
  {
    id: 'arriendo',
    title: 'Si arriendas y te llegó un enlace',
    items: [
      { head: 'Qué se guarda', body: 'Los comprobantes que envías, con su monto y fecha, y los datos de tu contrato que registró quien te arrienda, como tu nombre y tu correo.' },
      { head: 'Quién lo ve', body: 'Quien te arrienda. Las demás personas que usan la app no pueden verlo.' },
      { head: 'Cómo se leen tus comprobantes', body: 'El monto y la fecha se leen en nuestro propio servidor: el archivo no se envía a ningún servicio de inteligencia artificial. A las fotos les quitamos los datos ocultos, como la ubicación, antes de guardarlas.' },
      { head: 'Qué no te pedimos', body: 'Ni la clave de tu banco, ni datos de tu tarjeta, ni crear una cuenta. Tampoco se paga desde esa página.' },
      { head: 'Tu enlace es personal', body: 'Quien lo tenga puede abrir tu página, así que no lo compartas. Si se te escapó, pídele a quien te arrienda que lo anule y te mande otro.' },
      { head: 'Si quieres borrar algo', body: 'Pídeselo a quien te arrienda.' },
    ],
  },
  {
    title: 'La inteligencia artificial, con transparencia',
    items: [
      { head: 'Dos funciones usan un proveedor externo', body: 'Sugerir la categoría de un gasto envía a ese proveedor la descripción que escribiste, los nombres de tus categorías y algunos ejemplos de descripciones. La revisión del mes envía totales (gasto, ingreso, ahorro), sin descripciones. Nunca enviamos tu correo ni claves.' },
      { head: 'Si no quieres usarlas', body: 'Son un módulo aparte: pídenos que lo apaguemos y tu cuenta deja de usarlas.' },
    ],
  },
  {
    title: 'Tus datos son tuyos',
    items: [
      { head: 'Te los llevas cuando quieras', body: 'Puedes exportar todos tus gastos en CSV en cualquier momento.' },
    ],
  },
]

const wrap = 'mx-auto max-w-6xl px-5 sm:px-8'
const h2 = 'text-3xl lg:text-[2.75rem] font-semibold leading-[1.08] text-balance'

export default function SeguridadPage() {
  return (
    <div style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <SiteHeader current="seguridad" />

      <main>
        <div className="hero-gradient lp-on-color" style={{ color: '#FFFFFF' }}>
          <div className={`${wrap} pt-10 pb-14 lg:pt-20 lg:pb-24`}>
            <h1 className="font-semibold leading-[1.02] text-balance max-w-[15ch]" style={{ fontSize: 'clamp(2.6rem, 6.4vw, 5.5rem)', letterSpacing: '-0.025em', color: '#FFFFFF' }}>
              Cómo cuidamos tus datos.
            </h1>
            <p className="mt-6 text-lg lg:text-xl leading-relaxed max-w-[52ch]">
              Sin clave del banco, sin rastreadores y sin vender nada. Esto es lo que hoy hace la aplicación; si algo cambia, esta página cambia antes.
            </p>
            <p className="mt-6 text-lg">
              <a href="#arriendo" className={enlaceClaro}>¿Te llegó un enlace por tu arriendo?</a>
            </p>
          </div>
        </div>

        {sections.map(sec => {
          // El bloque de quien arrienda va en dorado, igual que en la portada.
          const gold = sec.id === 'arriendo'
          const ink = gold ? '#0E2A52' : 'var(--ink)'
          return (
            <section key={sec.title} id={sec.id} className="scroll-mt-[72px]" style={gold ? { background: '#FFC23C' } : undefined}>
              <div className={`${wrap} py-14 lg:py-24 grid lg:grid-cols-[1fr_1.7fr] gap-x-16 gap-y-8 items-start`}>
                <h2 className={`${h2} lg:sticky lg:top-28`} style={{ color: ink }}>{sec.title}</h2>
                <dl className="space-y-8">
                  {sec.items.map(it => (
                    <div key={it.head}>
                      <dt className="text-xl font-semibold" style={{ color: ink }}>{it.head}</dt>
                      <dd className="mt-1.5 text-lg leading-relaxed max-w-[58ch]" style={{ color: gold ? ink : 'var(--ink-2)' }}>{it.body}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>
          )
        })}

        <section style={{ background: '#0E2A52', color: '#FFFFFF' }}>
          <div className={`${wrap} py-16 lg:py-24`}>
            <h2 className={h2} style={{ color: '#FFFFFF' }}>Lo que todavía no tenemos</h2>
            <p className="mt-5 text-lg lg:text-xl leading-relaxed max-w-[58ch]" style={{ color: '#C9D8F0' }}>
              Bolsillo Mágico es nuevo. No tiene una auditoría de seguridad externa ni certificaciones, y no es una entidad regulada por la CMF. Preferimos decírtelo antes de que lo preguntes.
            </p>
          </div>
        </section>

        <div className="hero-gradient lp-on-color overflow-hidden" style={{ color: '#FFFFFF' }}>
          <div className={`${wrap} pt-16 lg:pt-24 flex flex-col items-center text-center`}>
            <h2 className={h2} style={{ color: '#FFFFFF' }}>Míralo por dentro, con datos de ejemplo.</h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-lg">
              <Link href="/demo" className={botonDorado}>Probar la demo</Link>
              <Link href="/?landing=1#lista" className={enlaceClaro}>Pedir acceso</Link>
            </div>
            <BolsilloCierre className="mt-14" />
          </div>
        </div>
      </main>
      <SiteFooter year={new Date().getFullYear()} />
    </div>
  )
}
