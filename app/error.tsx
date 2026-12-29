'use client'

import { useEffect } from 'react'
import { PaginaMensaje, botonDorado, enlaceClaro } from '@/components/site/Bolsillo'

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return (
    <PaginaMensaje plain title="Algo falló de nuestro lado."
      actions={<>
        <button type="button" onClick={reset} className={botonDorado}>Intentar de nuevo</button>
        {/* Carga completa a propósito: parte de cero. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={enlaceClaro}>Ir al inicio</a>
      </>}>
      <p>No pudimos mostrar esta página. Prueba otra vez en un momento.</p>
    </PaginaMensaje>
  )
}
