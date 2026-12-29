import type { Metadata } from 'next'
import TenantPortal from '@/components/TenantPortal'

// Página del arrendatario: sin cuenta. Sin manifest, para que un ícono guardado
// en el celular abra esta página y no la app de la dueña.
export const metadata: Metadata = {
  title: 'Tus comprobantes',
  description: 'La página para enviar los comprobantes de tu arriendo.',
  manifest: null,
  referrer: 'no-referrer',
  appleWebApp: { capable: false, title: 'Comprobantes' },
  robots: { index: false, follow: false },
}

export default function DeptoPage() {
  return <TenantPortal />
}
