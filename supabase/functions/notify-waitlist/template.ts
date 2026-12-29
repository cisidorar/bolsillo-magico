import { hero, list, plural, renderEmail, text, type Mail } from '../_shared/email.ts'

export interface WaitlistData { siteUrl: string; people: { email: string; detail: string }[]; pendingTotal: number }

export function waitlistMail(d: WaitlistData): Mail {
  const n = d.people.length
  const title = n === 1 ? 'Nueva solicitud de acceso' : `${n} solicitudes nuevas de acceso`
  return {
    subject: title,
    html: renderEmail({
      siteUrl: d.siteUrl, context: 'Administración', title, hello: null,
      preheader: `${d.people[0].email}${n > 1 ? ` y ${n - 1} más` : ''}. Responde desde el panel.`,
      blocks: [
        text(n === 1 ? 'Alguien quiere entrar a Bolsillo Mágico.' : 'Estas personas quieren entrar a Bolsillo Mágico.'),
        d.pendingTotal > n ? hero({ label: 'Esperan respuesta', value: plural(d.pendingTotal, 'solicitud', 'solicitudes') }) : '',
        list(d.people.map(p => ({ title: p.email, sub: p.detail, badge: p.email.charAt(0).toUpperCase() || '?' }))),
      ],
      cta: { text: 'Revisar en el panel', url: `${d.siteUrl}/admin` },
      after: 'Desde ahí puedes invitar a la persona o rechazar la solicitud.',
      reason: 'Recibes este correo porque administras Bolsillo Mágico.', footerLink: null,
    }),
  }
}

export const sample = (siteUrl: string): WaitlistData => ({
  siteUrl, pendingTotal: 5,
  people: [{ email: 'ana@example.com', detail: 'Desde la landing, 28 dic 14:05' }, { email: 'un.correo.bastante.largo.de.prueba@example.com', detail: 'Desde la landing, 28 dic 18:40' }],
})
