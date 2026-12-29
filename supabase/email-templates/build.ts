// Genera invite.html y recovery.html con la plantilla común de correos.
// Uso: npx -y tsx supabase/email-templates/build.ts
// Después hay que pegarlos en el panel de Supabase (ver README.md).
import { writeFileSync } from 'fs'
import { join } from 'path'
import { b, renderEmail, text } from '../functions/_shared/email'

// La dirección va completa, no con {{ .SiteURL }}: si esa está mal puesta se rompen el logo y el botón.
const SITE = 'https://www.bolsillomagico.com'
const link = (type: string, next: string) => `${SITE}/api/auth/confirm?token_hash={{ .TokenHash }}&type=${type}&next=${encodeURIComponent(next)}`
const common = { siteUrl: SITE, context: 'Tu cuenta', hello: null, footerLink: null }

export const AUTH_EMAILS: Record<string, string> = {
  'invite.html': renderEmail({
    ...common, title: 'Ya tienes un lugar en Bolsillo Mágico', preheader: 'Elige tu clave y empieza. Toma un minuto.',
    blocks: [
      text('{{ if .Data.display_name }}Hola, {{ .Data.display_name }}.{{ else }}Hola.{{ end }}'),
      text(`Te invitaron a ${b('Bolsillo Mágico')}, la app para ordenar tus gastos y saber qué viene antes de que llegue: el estado de cuenta de tu tarjeta, tus pagos fijos y lo que te deben.`),
      text('Para entrar solo necesitas elegir tu clave.'),
    ],
    cta: { text: 'Crear mi cuenta', url: link('invite', '/update-password?welcome=1') },
    after: 'El enlace funciona una sola vez y vence en poco tiempo. Si ya no sirve, pide a quien te invitó que lo reenvíe. Si no esperabas esta invitación, ignora este correo.',
    reason: 'Tus datos son tuyos: no pedimos la clave de tu banco ni conectamos tus cuentas.',
  }),
  'recovery.html': renderEmail({
    ...common, title: 'Cambia tu clave', preheader: 'Tus gastos y tus datos siguen como están.',
    blocks: [
      text('Hola.'),
      text(`Recibimos una solicitud para cambiar la clave de tu cuenta de ${b('Bolsillo Mágico')}. Toca el botón para elegir una nueva.`),
    ],
    cta: { text: 'Elegir mi clave nueva', url: link('recovery', '/update-password') },
    after: 'El enlace funciona una sola vez y vence en poco tiempo. Si ya no sirve, pide uno nuevo desde «¿Olvidaste tu contraseña?». Si no fuiste tú, ignora este correo: tu clave actual sigue funcionando.',
    reason: 'Tus datos son tuyos: no pedimos la clave de tu banco ni conectamos tus cuentas.',
  }),
}

if (process.argv[1]?.endsWith('build.ts')) {
  for (const [file, html] of Object.entries(AUTH_EMAILS)) writeFileSync(join('supabase/email-templates', file), html + '\n')
}
