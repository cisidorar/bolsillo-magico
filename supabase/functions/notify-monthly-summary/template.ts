import { clp, clpSigned, dayShort, hero, list, pct, renderEmail, rows, section, text, type Mail, type Row } from '../_shared/email.ts'

export interface MonthlyData {
  siteUrl: string; displayName: string
  /** "Noviembre 2026" */
  monthLabel: string
  month: number; year: number
  total: number; delta: number | null; deltaAbs: number
  txCount: number; dailyAvg: number; recurringPct: number
  topCats: { name: string; color: string; total: number }[]
  top3: { description: string; date: string; amount: number; catName: string }[]
  savingsRatePct: number | null; invested: number; investGoal: number | null; netWorthDelta: number | null
}

const HEX = /^#[0-9a-f]{3,8}$/i

export function monthlyMail(d: MonthlyData): Mail {
  const month = d.monthLabel.split(' ')[0].toLowerCase()
  const less  = d.deltaAbs < 0
  const versus = d.delta === null ? undefined : d.deltaAbs === 0 ? 'Lo mismo que el mes anterior.'
    : `${clp(Math.abs(d.deltaAbs))} ${less ? 'menos' : 'más'} que el mes anterior (${pct(Math.abs(d.delta))}).`

  // Cada fila aparece solo si hay dato: nunca un $0 que engañe.
  const wealth: Row[] = []
  if (d.savingsRatePct !== null) wealth.push({ label: 'Ahorraste de tu sueldo', value: pct(d.savingsRatePct) })
  if (d.investGoal) {
    const met = d.invested >= d.investGoal
    wealth.push({ label: `Aportaste a inversiones (meta: ${clp(d.investGoal)})`, value: clp(d.invested), tone: met ? 'good' : undefined })
  }
  if (d.netWorthDelta !== null) wealth.push({ label: 'Tu patrimonio cambió', value: clpSigned(d.netWorthDelta), tone: d.netWorthDelta > 0 ? 'good' : undefined })

  const max = d.topCats[0]?.total ?? 1
  return {
    subject: `Tu ${month}: gastaste ${clp(d.total)}`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Resumen del mes', title: `Así fue tu ${month}`, hello: d.displayName,
      preheader: versus ?? 'Mira en qué se fue tu dinero.',
      blocks: [
        text('Esto es lo que gastaste y en qué se fue.'),
        hero({ label: `Gastaste en ${month}`, value: clp(d.total), note: versus }),
        rows([
          { label: 'Promedio por día', value: clp(d.dailyAvg) },
          { label: 'Gastos registrados', value: String(d.txCount) },
          { label: 'De pagos recurrentes', value: pct(d.recurringPct) },
        ]),
        ...(d.topCats.length ? [section('En qué se fue'), list(d.topCats.map(c => ({
          title: c.name, value: clp(c.total), valueSub: d.total > 0 ? pct((c.total / d.total) * 100) : undefined,
          bar: { value: c.total, limit: max, color: HEX.test(c.color) ? c.color : '#94A3B8' },
        })))] : []),
        ...(d.top3.length ? [section('Tus gastos más grandes'), list(d.top3.map(e => ({
          title: e.description, sub: [dayShort(e.date), e.catName].filter(Boolean).join(', '), value: clp(e.amount),
        })))] : []),
        ...(wealth.length ? [section('Lo que construiste'), rows(wealth)] : []),
      ],
      cta: { text: `Ver el análisis de ${month}`, url: `${d.siteUrl}/analisis?month=${d.month}&year=${d.year}` },
      reason: 'Recibes este correo porque tienes activo el resumen mensual.',
    }),
  }
}

export const sample = (siteUrl: string): MonthlyData => ({
  siteUrl, displayName: 'Cas', monthLabel: 'Noviembre 2026', month: 11, year: 2026, total: 1_280_000, delta: 11, deltaAbs: 130_000,
  txCount: 34, dailyAvg: 42_667, recurringPct: 30,
  topCats: [
    { name: 'Alimentación', color: '#10B981', total: 420_000 }, { name: 'Transporte', color: '#3B82F6', total: 280_000 },
    { name: 'Entretenimiento', color: '#8B5CF6', total: 210_000 }, { name: 'Hogar', color: '#F59E0B', total: 190_000 }, { name: 'Salud', color: '#EF4444', total: 180_000 },
  ],
  top3: [
    { description: 'Pasajes', date: '2026-11-05', amount: 350_000, catName: 'Transporte' },
    { description: 'Supermercado', date: '2026-11-12', amount: 198_000, catName: 'Alimentación' },
    { description: 'Bencina', date: '2026-11-18', amount: 95_000, catName: 'Transporte' },
  ],
  savingsRatePct: 22, invested: 1_000_000, investGoal: 1_000_000, netWorthDelta: 480_000,
})
