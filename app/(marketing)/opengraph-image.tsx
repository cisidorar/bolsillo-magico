import { ImageResponse } from 'next/og'

export const runtime = 'edge'
export const alt = 'Bolsillo Mágico — Que la tarjeta no te pille por sorpresa'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// Misma promesa que el título de Google y el H1 de la portada, con el mismo
// bolsillo. Sin mes, para que la imagen no envejezca en el caché de WhatsApp.
//
// Fondo azul sólido (#1B6DD4, el del hero de la app: sin degradados) y el
// ícono real en vez de un emoji. Fredoka se carga desde Google Fonts; si la
// descarga falla, la tarjeta sale igual con la tipografía por defecto.
async function loadFredoka(): Promise<ArrayBuffer | null> {
  try {
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Fredoka:wght@600&display=swap')).text()
    const url = css.match(/src: url\((.+?)\) format/)?.[1]
    return url ? await (await fetch(url)).arrayBuffer() : null
  } catch { return null }
}

export default async function Image() {
  const [fredoka, icon] = await Promise.all([
    loadFredoka(),
    fetch(new URL('../../public/bolsillo-magico-icono-invertido.png', import.meta.url))
      .then(r => r.arrayBuffer())
      .then(buf => {
        let bin = ''
        for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b)
        return `data:image/png;base64,${btoa(bin)}`
      })
      .catch(() => null),
  ])

  const display = fredoka ? 'Fredoka' : undefined

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', padding: '0 72px', background: '#1B6DD4' }}>
        <div style={{ display: 'flex', flexDirection: 'column', width: 540 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 36 }}>
            {icon && (
              // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
              <img src={icon} width={56} height={56} style={{ borderRadius: 16 }} />
            )}
            <div style={{ fontSize: 34, color: '#FFFFFF', fontFamily: display }}>Bolsillo Mágico</div>
          </div>
          <div style={{ fontSize: 66, color: '#FFFFFF', lineHeight: 1.08, fontFamily: display }}>
            Que la tarjeta no te pille por sorpresa.
          </div>
          <div style={{ fontSize: 28, color: 'rgba(255,255,255,0.92)', marginTop: 26 }}>
            Hecha para Chile.
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginLeft: 36, width: 500 }}>
          <svg width="76" height="76" viewBox="0 0 100 100"><path d="M50 0 61 39 100 50 61 61 50 100 39 61 0 50 39 39Z" fill="#FFC23C" /></svg>
          <div style={{ display: 'flex', marginTop: 26 }}>
            {['Súper', 'Celular', 'Cena', 'Uber'].map((n, i) => (
              <div key={n} style={{ display: 'flex', width: 104, height: 84 - (i % 2) * 22, marginTop: (i % 2) * 22, marginLeft: i ? 12 : 0, padding: '14px 14px', borderRadius: '14px 14px 0 0', background: '#DCE9FF', color: '#0E2A52', fontSize: 21, fontFamily: display }}>{n}</div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 500, height: 250, paddingTop: 34, background: '#FFFFFF', color: '#0E2A52', borderRadius: '0 0 250px 250px' }}>
            <div style={{ fontSize: 28, fontFamily: display }}>Pagas el 5</div>
            <div style={{ fontSize: 74, lineHeight: 1.1, fontFamily: display }}>$186.150</div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: fredoka ? [{ name: 'Fredoka', data: fredoka, weight: 600, style: 'normal' }] : [] }
  )
}
