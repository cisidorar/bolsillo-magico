import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Iniciar sesión', description: 'Entra a tu cuenta de Bolsillo Mágico.' }

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
