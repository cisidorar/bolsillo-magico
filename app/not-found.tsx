import type { Metadata } from 'next'
import Link from 'next/link'
import { PaginaMensaje, botonDorado, enlaceClaro } from '@/components/site/Bolsillo'

export const metadata: Metadata = { title: 'Página no encontrada', robots: { index: false, follow: false } }

export default function NotFound() {
  return (
    <PaginaMensaje title="No encontramos esta página."
      actions={<>
        <Link href="/" className={botonDorado}>Ir al inicio</Link>
        <Link href="/demo" className={enlaceClaro}>Probar la demo</Link>
      </>}>
      <p>Puede que el enlace esté incompleto o que la página haya cambiado de lugar.</p>
      <p>Si buscabas la página de tu arriendo, abre el enlace que te llegó por correo.</p>
    </PaginaMensaje>
  )
}
