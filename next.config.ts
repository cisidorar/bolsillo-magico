import type { NextConfig } from 'next'

const securityHeaders = [
  // Evita clickjacking — nadie puede embeber la app en un iframe
  { key: 'X-Frame-Options', value: 'DENY' },
  // Evita que el browser "adivine" el tipo de contenido
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // No enviar el referrer al salir del sitio
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Deshabilitar features del browser que la app no necesita
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Forzar HTTPS por 1 año (solo en producción, Vercel lo activa igual)
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // CSP: define desde dónde se pueden cargar recursos
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      // Scripts: solo self + inline (Next.js no requiere unsafe-eval en producción)
      // En desarrollo Next necesita unsafe-eval (recarga en caliente); sin él la página no se hidrata.
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
      // Estilos: self + inline (Tailwind genera estilos inline)
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      // Fuentes
      "font-src 'self' https://fonts.gstatic.com",
      // Imágenes: self + logos externos + data URIs
      "img-src 'self' data: blob: https://lh3.googleusercontent.com https://logo.clearbit.com https://www.google.com https://t2.gstatic.com https://icons.duckduckgo.com",
      // Conexiones: self + Supabase
      `connect-src 'self' https://*.supabase.co wss://*.supabase.co`,
      // Frames: ninguno
      "frame-src 'none'",
      "frame-ancestors 'none'",
      // Objetos (flash, etc.)
      "object-src 'none'",
      // Base URI
      "base-uri 'self'",
      // Forms solo a self
      "form-action 'self'",
    ].join('; '),
  },
]

const nextConfig: NextConfig = {
  // Las liquidaciones se suben como Server Action (hasta 8MB por PDF, según la
  // UI). El límite por defecto es 1MB: un PDF normal fallaba en el framework.
  experimental: {
    serverActions: { bodySizeLimit: '9mb' },
  },
  // El lector de comprobantes carga sus archivos en tiempo de ejecución.
  serverExternalPackages: ['tesseract.js'],
  // Las rutas que leen comprobantes necesitan el lector dentro de la función.
  outputFileTracingIncludes: Object.fromEntries(['/api/depto/upload', '/api/depto/classify', '/api/propiedad/comprobantes/classify'].map(route => [route, [
    './node_modules/@tesseract.js-data/spa/4.0.0_best_int/*',
    './node_modules/{tesseract.js,tesseract.js-core,bmp-js,idb-keyval,is-url,node-fetch,regenerator-runtime,wasm-feature-detect,zlibjs,whatwg-url,tr46,webidl-conversions}/**/*',
  ]])),
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'logo.clearbit.com' },
      { protocol: 'https', hostname: 'www.google.com' },
      { protocol: 'https', hostname: 't2.gstatic.com' },
      { protocol: 'https', hostname: 'icons.duckduckgo.com' },
      { protocol: 'https', hostname: '*.cl' },
      { protocol: 'https', hostname: '*.com' },
      { protocol: 'https', hostname: '*.life' },
    ],
  },
}

export default nextConfig
