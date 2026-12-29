import type { Mail } from './email.ts'

/** Envía por Resend desde el remitente único de la app. Quien llama decide qué hacer si falla. */
export async function sendMail(
  to: string | string[], mail: Mail, attachments?: { filename: string; content: string }[],
): Promise<boolean> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Bolsillo Mágico <noreply@bolsillomagico.com>', to, subject: mail.subject, html: mail.html,
      ...(attachments ? { attachments } : {}),
    }),
  })
  if (!res.ok) console.error('Resend error:', await res.text())
  return res.ok
}
