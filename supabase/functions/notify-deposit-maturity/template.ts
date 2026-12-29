import { clp, clpSigned, dayShort, hero, pct, plural, renderEmail, rows, section, text, type Mail } from '../_shared/email.ts'

export interface DepositLine {
  bank: string; amount: number; interest_rate: number
  start_date: string; maturity_date: string; renewable: boolean | null
}
export interface DepositData { siteUrl: string; displayName: string; deposits: DepositLine[]; daysAgo: number }

const interestOf = (d: DepositLine) => Math.round(d.amount * (d.interest_rate / 100))
const termDays = (d: DepositLine) =>
  Math.round((Date.parse(d.maturity_date + 'T12:00:00Z') - Date.parse(d.start_date + 'T12:00:00Z')) / 86_400_000)

export function depositMail(d: DepositData): Mail {
  const one   = d.deposits.length === 1
  const gain  = d.deposits.reduce((s, x) => s + interestOf(x), 0)
  const total = d.deposits.reduce((s, x) => s + x.amount, 0) + gain
  const only  = d.deposits[0]
  const details = (x: DepositLine) => rows([
    { label: 'Depositaste', value: clp(x.amount) },
    // Con uno solo la ganancia ya va en el bloque azul.
    ...(one ? [] : [{ label: 'Ganaste', value: clpSigned(interestOf(x)), tone: 'good' as const }]),
    { label: 'Total al vencer', value: clp(x.amount + interestOf(x)), strong: true },
    { label: 'Tasa del período', value: pct(x.interest_rate, 2) },
    { label: 'Plazo', value: plural(termDays(x), 'día', 'días') },
    { label: 'Fechas', value: `${dayShort(x.start_date)} al ${dayShort(x.maturity_date)}` },
  ])
  const todo = (x: DepositLine) => x.renewable ? 'Registra la renovación con la nueva tasa.' : 'Registra el retiro o el nuevo depósito.'
  return {
    subject: one ? `Ganaste ${clp(gain)} en tu depósito de ${only.bank}: regístralo` : `Ganaste ${clp(gain)} en ${d.deposits.length} depósitos: regístralos`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Depósitos a plazo', chip: { text: 'Por registrar', tone: 'soon' },
      title: one ? `Tu depósito de ${only.bank} venció` : `Vencieron ${d.deposits.length} depósitos`, hello: d.displayName,
      preheader: one ? `${todo(only)} El total al vencer fue ${clp(total)}.` : `El total al vencer fue ${clp(total)}. Registra qué hiciste con cada uno.`,
      blocks: [
        text(`${one ? 'Venció' : 'Vencieron'} hace ${plural(d.daysAgo, 'día', 'días')}. ${one ? todo(only) : 'Registra la renovación o el retiro de cada uno.'} Así tus intereses quedan bien calculados.`),
        hero({ label: 'Ganaste en intereses', value: clpSigned(gain), note: one ? undefined : `Total al vencer: ${clp(total)}` }),
        ...d.deposits.flatMap(x => one ? [details(x)] : [section(x.bank, todo(x)), details(x)]),
      ],
      cta: { text: one ? 'Registrar mi depósito' : 'Registrar mis depósitos', url: `${d.siteUrl}/inversiones?view=ahorro#depositos` },
      reason: 'Recibes este correo porque tienes activo el aviso de depósitos a plazo.',
    }),
  }
}

export const sample = (siteUrl: string, many = false): DepositData => {
  const a = { bank: 'Banco de Chile', amount: 335_000, interest_rate: 0.34, start_date: '2026-11-19', maturity_date: '2026-12-24', renewable: true }
  return { siteUrl, displayName: 'Cas', daysAgo: 5, deposits: many ? [a, { ...a, bank: 'Banco Estado', amount: 1_200_000, interest_rate: 0.41, renewable: false }] : [a] }
}
