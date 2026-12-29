import { b, clp, esc, hero, pct, renderEmail, rows, text, type Mail } from '../_shared/email.ts'

export interface RentAdjustmentData {
  siteUrl: string; displayName: string; place: string; tenant: string
  /** "enero de 2027" */
  when: string
  previousRent: number; newRent: number; ipcPct: number; months: number; floored: boolean
}

export function rentAdjustmentMail(d: RentAdjustmentData): Mail {
  const title = d.floored ? 'El arriendo se mantiene igual' : `El arriendo sube a ${clp(d.newRent)}`
  return {
    subject: d.floored ? `Arriendo: sin reajuste en ${d.when}` : `El arriendo sube a ${clp(d.newRent)} en ${d.when}`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: `Arriendo · ${d.place}`, title, hello: d.displayName,
      preheader: `La carta para ${d.tenant} va adjunta, lista para reenviar.`,
      blocks: [
        text(d.floored
          ? `El IPC de los últimos ${d.months} meses fue negativo, así que según el contrato la renta de ${b(d.tenant)} se mantiene.`
          : `La renta de ${b(d.tenant)} se reajusta por el IPC de los últimos ${d.months} meses.`),
        hero({ label: `Renta desde ${d.when}`, value: clp(d.newRent) }),
        rows([
          { label: 'Renta actual', value: clp(d.previousRent) },
          ...(d.floored ? [] : [{ label: 'Diferencia', value: clp(d.newRent - d.previousRent) }]),
          { label: `IPC de ${d.months} meses`, value: pct(d.ipcPct, 2) },
        ]),
        text(`La carta de reajuste va adjunta. Reenvíala a ${esc(d.tenant)} y a la corredora. En la app el cambio se aplica solo.`),
      ],
      cta: { text: 'Ver en Propiedad', url: `${d.siteUrl}/propiedad` },
      reason: 'Recibes este correo porque administras este arriendo en Bolsillo Mágico.', footerLink: null,
    }),
  }
}

export const sample = (siteUrl: string): RentAdjustmentData => ({
  siteUrl, displayName: 'Cas', place: 'Depto 1', tenant: 'Ana Pérez', when: 'enero de 2027',
  previousRent: 400_000, newRent: 408_400, ipcPct: 2.1, months: 6, floored: false,
})
