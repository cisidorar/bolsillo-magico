import type { Tone } from './email.ts'

// Mismos nombres que ConvictionChip/PriceZoneChip en la app (components/RiskRail.tsx):
// "70 de 100" y "Conveniente" tienen que significar lo mismo en el correo y en /inversiones.
export type ConvictionTier = 'compra_fuerte' | 'compra' | 'neutral' | 'evitar' | 'venta'
export type PriceZone      = 'conveniente' | 'justo' | 'caro'

const TIER_TONE: Record<ConvictionTier, Tone> = { compra_fuerte: 'good', compra: 'good', neutral: 'neutral', evitar: 'soon', venta: 'urgent' }
const ZONE: Record<PriceZone, { text: string; tone: Tone }> = {
  conveniente: { text: 'Precio conveniente', tone: 'good' }, justo: { text: 'Precio justo', tone: 'neutral' }, caro: { text: 'Precio caro', tone: 'soon' },
}

export function convictionChips(score: number | null, tier: ConvictionTier | null, zone: PriceZone | null): { text: string; tone: Tone }[] {
  return [
    ...(score !== null && tier ? [{ text: `Convicción ${Math.round(score)}/100`, tone: TIER_TONE[tier] }] : []),
    ...(zone ? [ZONE[zone]] : []),
  ]
}

export interface TickerInfo { name: string | null; domain: string | null }
export interface DecisionLike { ticker: string | null; tier: string | null; score: number; suggested_usd: number | null; verdict: string; reasons: string[] }
export const isBuyDecision = (d: DecisionLike) => d.ticker !== null && (d.tier === 'compra' || d.tier === 'compra_fuerte')
