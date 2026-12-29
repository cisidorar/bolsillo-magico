import { hero, inDays, renderEmail, text, small, esc, type Mail } from '../_shared/email.ts'

export interface FomcData { siteUrl: string; displayName: string; meetingLabel: string; daysUntil: number; sentence: string }

// Aviso con anticipación, no una alerta: siempre en azul, sin chip de urgencia.
export function fomcMail(d: FomcData): Mail {
  return {
    subject: `La Fed decide su tasa el ${d.meetingLabel}`,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Inversiones', title: `La Fed decide su tasa ${inDays(d.daysUntil)}`, hello: d.displayName,
      preheader: d.sentence,
      blocks: [
        text('La Reserva Federal se reúne para decidir la tasa de interés en Estados Unidos. Esos días la bolsa suele moverse más de lo normal.'),
        hero({ label: 'Día de la decisión', value: d.meetingLabel }),
        text(esc(d.sentence)),
        small('Es lo que ya refleja el precio de los bonos, no una predicción. No cambia tu plan de largo plazo.'),
      ],
      cta: { text: 'Ver mis inversiones', url: `${d.siteUrl}/inversiones` },
      // Ajustes todavía no tiene interruptor para este aviso: no se promete uno.
      reason: 'Recibes este correo porque sigues o tienes acciones.', footerLink: null,
    }),
  }
}

export const sample = (siteUrl: string): FomcData =>
  ({ siteUrl, displayName: 'Cas', meetingLabel: '27 de enero', daysUntil: 7, sentence: 'El mercado espera que la tasa baje: tiene precio para cerca de 1 recorte de 0,25 puntos.' })
