import { clp, dayLong, esc, hero, list, pctSigned, renderEmail, section, small, text, usd, usdSigned, type Item, type Mail } from '../_shared/email.ts'

export interface Mover { ticker: string; pct: number; changeUsd: number; leverage: number | null }
export interface Report {
  changeUsd: number; changePct: number; changeClp: number | null; spyPct: number | null
  valueUsd: number; losers: Mover[]; gainers: Mover[]
}
export interface Headline { title: string; source: string; url: string; ticker?: string }
export interface Payload {
  userId: string; date: string; report: Report; impact: string[]
  explanation: string | null; headlines: Headline[]
}

const mover = (m: Mover): Item => ({
  title: m.ticker, sub: m.leverage ? `Apalancado ${m.leverage}×` : undefined,
  value: usdSigned(m.changeUsd, 0), valueSub: pctSigned(m.pct), valueSubTone: m.pct < 0 ? 'urgent' : 'good',
})

export function marketDropMail(siteUrl: string, name: string, p: Payload): Mail {
  const r = p.report
  const worst = r.losers[0]
  const note = [pctSigned(r.changePct), r.changeClp != null ? `cerca de ${clp(r.changeClp)}` : ''].filter(Boolean).join(', ')
  return {
    subject: `Tu cartera bajó ${pctSigned(Math.abs(r.changePct)).replace('+', '')} hoy: qué pasó y cómo te afecta`,
    html: renderEmail({
      siteUrl, context: 'Inversiones', title: 'Fue un día de caída fuerte', hello: name,
      preheader: worst ? `Lo que más bajó: ${worst.ticker}, ${pctSigned(worst.pct)}.` : 'Qué pasó y qué significa para tu plata.',
      blocks: [
        text(`El ${esc(dayLong(p.date))} fue un mal día para tus acciones. Aquí va qué pasó y qué significa para tu plata.`),
        hero({ label: 'Tu cartera hoy', value: usd(r.changeUsd, 0), note: `${note}.${r.spyPct != null ? ` El S&P 500 cerró en ${pctSigned(r.spyPct)}.` : ''}` }),
        section('Qué pasó'),
        text(esc(p.explanation ?? 'No encontramos titulares que expliquen la caída de hoy. Revisa las noticias de tus acciones en la app.')),
        ...(p.impact.length ? [section('Cómo te afecta'), ...p.impact.map(l => text(esc(l)))] : []),
        ...(r.losers.length ? [section('Lo que más bajó'), list(r.losers.map(mover))] : []),
        ...(r.gainers.length ? [section('Lo que subió'), list(r.gainers.map(mover))] : []),
        ...(p.headlines.length ? [section('Para leer más'), list(p.headlines.map(h => ({ title: h.title, url: h.url, sub: h.ticker ? `${h.source}, sobre ${h.ticker}` : h.source })))] : []),
        small('Este correo informa, no recomienda comprar ni vender. Las señales de cada acción siguen en tu análisis diario.'),
      ],
      cta: { text: 'Ver mis inversiones', url: `${siteUrl}/inversiones` },
      reason: 'Recibes este correo porque tienes activo el aviso de caídas fuertes.',
    }),
  }
}

export const sample = (siteUrl: string): Payload => ({
  userId: 'test', date: '2026-10-30',
  report: {
    changeUsd: -590, changePct: -8.4, changeClp: -560_500, spyPct: -1.8, valueUsd: 6536,
    losers: [{ ticker: 'INTC', pct: -28.6, changeUsd: -315, leverage: null }, { ticker: 'SOXL', pct: -24.7, changeUsd: -140, leverage: 3 }],
    gainers: [{ ticker: 'KO', pct: 1.4, changeUsd: 16, leverage: null }],
  },
  impact: ['La baja equivale a una parte de lo que aportaste este año. No afecta tu fondo de emergencia.', 'Más de la mitad vino de una sola acción.'],
  explanation: 'Texto de ejemplo: una empresa de chips publicó resultados peores de lo esperado y arrastró al resto del sector.',
  headlines: [{ title: 'Titular de ejemplo sobre el sector de chips', source: 'Fuente', url: siteUrl, ticker: 'INTC' }],
})
