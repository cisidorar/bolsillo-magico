/**
 * Plantilla única de los correos de Bolsillo Mágico. Guía: docs/EMAIL_SYSTEM.md.
 *
 * Sin imports a propósito: la usan las Edge Functions (Deno) y también Next
 * (lib/tenant-mail.ts). Todo texto suelto se escapa acá; lo que se llama
 * `html` espera HTML ya escapado con `esc()` / `b()`.
 */

export const C = {
  page: '#F4F7FB', surface: '#FFFFFF', soft: '#F4F7FB', track: '#E1E8F2',
  ink: '#0E2A52', body: '#4A5B75', muted: '#5B6B82', blue: '#1B6DD4',
} as const

/** El color dice qué tan urgente es, nunca de qué tema trata. */
export type Tone = 'info' | 'good' | 'soon' | 'urgent' | 'neutral'
const TONE: Record<Tone, { fg: string; bg: string; fill: string }> = {
  info:    { fg: '#1558AE', bg: '#E8EFFE', fill: '#1B6DD4' },
  good:    { fg: '#0F7A5A', bg: '#E7F7F0', fill: '#1FBE8D' },
  soon:    { fg: '#9A4508', bg: '#FFF3D6', fill: '#FFC23C' },
  urgent:  { fg: '#B0392E', bg: '#FFECEA', fill: '#FF6F61' },
  neutral: { fg: '#5B6B82', bg: '#EDF2F8', fill: '#94A3B8' },
}
export const toneInk = (t: Tone) => TONE[t].fg

const SANS  = `'Plus Jakarta Sans','Helvetica Neue',Helvetica,Arial,sans-serif`
const TITLE = `Fredoka,'Plus Jakarta Sans','Helvetica Neue',Helvetica,Arial,sans-serif`
const NUM   = 'font-variant-numeric:tabular-nums'
const T     = 'width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation"'

export interface Mail { subject: string; html: string }

// ── Texto y formatos ────────────────────────────────────────────────────────

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const b = (s: string) => `<strong style="color:${C.ink};font-weight:700">${esc(s)}</strong>`
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const group = (n: number, d: number) => {
  const [i, f] = Math.abs(n).toFixed(d).split('.')
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? `,${f}` : '')
}
const isZero = (n: number, d: number) => Number(Math.abs(n).toFixed(d)) === 0
const minus  = (n: number, d: number) => (n < 0 && !isZero(n, d) ? '−' : '')
const sign   = (n: number, d: number) => (n > 0 && !isZero(n, d) ? '+' : minus(n, d))

export const clp       = (n: number) => `${minus(n, 0)}$${group(n, 0)}`
export const clpSigned = (n: number) => `${sign(n, 0)}$${group(n, 0)}`
export const usd       = (n: number, d = 2) => `${minus(n, d)}US$${group(n, d)}`
export const usdSigned = (n: number, d = 2) => `${sign(n, d)}US$${group(n, d)}`
export const pct       = (n: number, d = 0) => `${minus(n, d)}${group(n, d)}%`
export const pctSigned = (n: number, d = 1) => `${sign(n, d)}${group(n, d)}%`

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DAYS   = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const at = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00:00')
/** "5 de enero" */
export const dayMonth = (iso: string) => `${at(iso).getDate()} de ${MONTHS[at(iso).getMonth()]}`
/** "5 ene" */
export const dayShort = (iso: string) => `${at(iso).getDate()} ${MONTHS[at(iso).getMonth()].slice(0, 3)}`
/** "lunes 5 de enero" */
export const dayLong = (iso: string) => `${DAYS[at(iso).getDay()]} ${dayMonth(iso)}`
/** "hoy", "mañana", "en 3 días" */
export const inDays = (n: number) => (n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`)

// ── Bloques ─────────────────────────────────────────────────────────────────

const chip = (text: string, tone: Tone) =>
  `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${TONE[tone].bg};color:${TONE[tone].fg};font-size:12px;line-height:16px;font-weight:700;white-space:nowrap">${esc(text)}</span>`

/** Barra de avance. Si se pasa del límite, el exceso se ve: nunca se corta en 100%. */
function bar(value: number, limit: number, fill: string, over: string, track: string): string {
  const max  = Math.max(value, limit, 1)
  const cell = (w: number, color: string) => (w <= 0 ? '' : `<td width="${w}%" height="8" bgcolor="${color}" style="width:${w}%;height:8px;background:${color};font-size:0;line-height:0">&nbsp;</td>`)
  const pctOf = (n: number) => Math.round((n / max) * 100)
  const used = pctOf(Math.min(value, limit))
  const extra = value > limit ? 100 - used : 0
  return `<table ${T} style="table-layout:fixed;border-radius:6px;overflow:hidden"><tr>${cell(used, fill)}${cell(extra, over)}${cell(100 - used - extra, track)}</tr></table>`
}

export interface Hero {
  label: string
  value: string
  /** Una línea que explica la cifra. */
  note?: string
  bar?: { value: number; limit: number; caption: string }
}
/** La cifra del correo, sobre el azul de la app. Máximo una por correo. */
export function hero(h: Hero): string {
  const size = h.value.length > 22 ? 21 : h.value.length > 13 ? 28 : 36
  return `<table ${T} class="bm-hero" bgcolor="${C.blue}" style="background:${C.blue};border-radius:18px;margin:0 0 24px"><tr><td style="padding:22px 22px 20px;color:#ffffff">
<p style="margin:0 0 6px;font-size:14px;line-height:1.4;font-weight:600;color:#ffffff">${esc(h.label)}</p>
<p style="margin:0;font-family:${TITLE};font-size:${size}px;line-height:1.15;font-weight:600;color:#ffffff;${NUM}">${esc(h.value)}</p>
${h.note ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#ffffff">${esc(h.note)}</p>` : ''}
${h.bar ? `<div style="margin:16px 0 0">${bar(h.bar.value, h.bar.limit, '#FFFFFF', '#FFE08A', '#5C98E1')}</div><p style="margin:8px 0 0;font-size:13px;line-height:1.4;color:#ffffff">${esc(h.bar.caption)}</p>` : ''}
</td></tr></table>`
}

const box = (inner: string) =>
  `<table ${T} class="bm-soft" bgcolor="${C.soft}" style="background:${C.soft};border-radius:14px;margin:0 0 24px"><tr><td style="padding:8px 18px">${inner}</td></tr></table>`

export interface Row { label: string; value: string; strong?: boolean; tone?: Tone }
/** Dato a la izquierda, valor a la derecha. Sin líneas entre filas. */
export function rows(items: Row[]): string {
  if (!items.length) return ''
  return box(`<table ${T}>${items.map(r => `<tr>
<td style="padding:9px 12px 9px 0;font-size:14px;line-height:1.45;vertical-align:top;color:${r.strong ? C.ink : C.muted}${r.strong ? ';font-weight:700' : ''}">${esc(r.label)}</td>
<td align="right" style="padding:9px 0;font-size:15px;line-height:1.4;vertical-align:top;text-align:right;font-weight:${r.strong ? 800 : 600};color:${r.tone ? TONE[r.tone].fg : C.ink};${NUM}">${esc(r.value)}</td></tr>`).join('')}</table>`)
}

/** Hasta tres conteos en columnas parejas. `fixed`: Gmail en Android ignora los anchos sin eso. */
export function stats(items: { label: string; value: string; tone?: Tone }[]): string {
  return box(`<table ${T} style="table-layout:fixed"><tr>${items.map(s => `<td align="center" style="padding:10px 2px;text-align:center">
<p style="margin:0;font-family:${TITLE};font-size:22px;line-height:1.2;font-weight:600;color:${s.tone ? TONE[s.tone].fg : C.ink};${NUM}">${esc(s.value)}</p>
<p style="margin:2px 0 0;font-size:13px;line-height:1.4;color:${C.muted}">${esc(s.label)}</p></td>`).join('')}</tr></table>`)
}

export interface Item {
  title: string
  sub?: string
  value?: string
  valueSub?: string
  valueSubTone?: Tone
  /** Inicial o ticker que va en el cuadro si no hay logo. */
  badge?: string
  /** Sitio de la marca, para su ícono. */
  domain?: string | null
  chips?: { text: string; tone: Tone }[]
  text?: string
  /** Advertencia corta bajo el texto. */
  warn?: string
  bar?: { value: number; limit: number; color: string }
  url?: string
}
const DOMAIN = /^[a-z0-9.-]+\.[a-z]{2,}$/i
/** Google siempre responde un ícono; Clearbit dejaba la imagen rota cuando no tenía el logo. */
function avatar(i: Item): string {
  const text = (i.badge ?? i.title.charAt(0)).slice(0, 5)
  const ok = i.domain && DOMAIN.test(i.domain)
  const inner = ok
    ? `<img src="https://www.google.com/s2/favicons?domain=${i.domain}&amp;sz=128" width="24" height="24" alt="" style="display:block;width:24px;height:24px;border:0;border-radius:5px;margin:0 auto">`
    : esc(text)
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="${ok ? '#FFFFFF' : TONE.info.bg}" style="width:40px;height:40px;border-radius:12px;background:${ok ? '#FFFFFF' : TONE.info.bg};color:${TONE.info.fg};font-size:${text.length > 3 ? 11 : text.length > 1 ? 13 : 17}px;font-weight:800">${inner}</td></tr></table>`
}
/** Lista de cosas con nombre: cobros, acciones, categorías, solicitudes. */
export function list(items: Item[]): string {
  if (!items.length) return ''
  return box(items.map(i => {
    const withAvatar = i.badge !== undefined || !!i.domain
    const title = i.url ? `<a href="${esc(i.url)}" style="color:${C.blue};text-decoration:none">${esc(i.title)}</a>` : esc(i.title)
    return `<table ${T}><tr><td style="padding:11px 0">
<table ${T}><tr>
${withAvatar ? `<td width="52" style="width:52px;vertical-align:top">${avatar(i)}</td>` : ''}
<td style="vertical-align:${withAvatar && !i.sub ? 'middle' : 'top'}"><p style="margin:0;font-size:15px;line-height:1.4;font-weight:700;color:${C.ink};word-break:break-word">${title}</p>
${i.sub ? `<p style="margin:2px 0 0;font-size:13px;line-height:1.45;color:${C.muted}">${esc(i.sub)}</p>` : ''}</td>
${i.value ? `<td align="right" style="padding-left:12px;vertical-align:${withAvatar && !i.sub ? 'middle' : 'top'};text-align:right;white-space:nowrap"><p style="margin:0;font-size:15px;line-height:1.4;font-weight:700;color:${C.ink};${NUM}">${esc(i.value)}</p>
${i.valueSub ? `<p style="margin:2px 0 0;font-size:13px;line-height:1.45;font-weight:600;color:${TONE[i.valueSubTone ?? 'neutral'].fg};${NUM}">${esc(i.valueSub)}</p>` : ''}</td>` : ''}
</tr></table>
${i.bar ? `<div style="margin:7px 0 0">${bar(i.bar.value, i.bar.limit, i.bar.color, i.bar.color, C.track)}</div>` : ''}
${i.chips?.length ? `<p style="margin:10px 0 0;line-height:28px">${i.chips.map(c => chip(c.text, c.tone)).join(' ')}</p>` : ''}
${i.text ? `<p style="margin:${i.chips?.length ? 5 : 8}px 0 0;font-size:14px;line-height:1.55;color:${C.body}">${esc(i.text)}</p>` : ''}
${i.warn ? `<p style="margin:6px 0 0;font-size:13px;line-height:1.5;font-weight:600;color:${TONE.soon.fg}">${esc(i.warn)}</p>` : ''}
</td></tr></table>`
  }).join(''))
}

/** Título de sección con una línea opcional que la explica. */
export const section = (title: string, sub?: string) =>
  `<h2 style="margin:4px 0 ${sub ? 3 : 10}px;font-family:${TITLE};font-size:18px;line-height:1.3;font-weight:600;color:${C.ink}">${esc(title)}</h2>${sub ? `<p style="margin:0 0 10px;font-size:13px;line-height:1.5;color:${C.muted}">${esc(sub)}</p>` : ''}`

/** Párrafo. Recibe HTML ya escapado. */
export const text = (html: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${C.body}">${html}</p>`
/** Letra chica dentro de la tarjeta. */
export const small = (s: string) => `<p style="margin:0 0 20px;font-size:13px;line-height:1.55;color:${C.muted}">${esc(s)}</p>`

// ── Documento ───────────────────────────────────────────────────────────────

export interface Email {
  siteUrl: string
  /** Lo que se lee en la bandeja después del asunto. Agrega algo, no lo repite. */
  preheader: string
  /** De qué trata: "Tarjeta", "Inversiones", "Arriendo · Depto 1". */
  context: string
  chip?: { text: string; tone: Tone }
  title: string
  /** Nombre para el saludo; `null` lo omite. */
  hello: string | null
  /** Bloques en orden: párrafos, cifra, filas, listas. */
  blocks: string[]
  cta?: { text: string; url: string }
  /** Aclaración bajo el botón. */
  after?: string
  /** Por qué llega este correo. */
  reason: string
  /** Enlace del pie; por defecto Ajustes. `null` lo omite. */
  footerLink?: { text: string; url: string } | null
}

export function renderEmail(m: Email): string {
  const site = m.siteUrl.replace(/\/$/, '')
  const link = m.footerLink === undefined ? { text: 'Cambiar mis avisos', url: `${site}/ajustes` } : m.footerLink
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(m.title)}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Fredoka:wght@600&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap') screen;
:root { color-scheme: light; supported-color-schemes: light; }
@media (max-width:480px) { .bm-pad { padding-left:20px !important; padding-right:20px !important; } }
@media (prefers-color-scheme: dark) {
  .bm-page, .bm-soft { background:${C.page} !important; }
  .bm-card { background:${C.surface} !important; }
  .bm-hero, .bm-cta { background:${C.blue} !important; color:#ffffff !important; }
}
</style></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${SANS};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(m.preheader)}${'&#847;&zwnj;&nbsp;'.repeat(40)}</div>
<table ${T} class="bm-page" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:28px 12px 32px;font-family:${SANS}">
<table width="560" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;max-width:560px">
<tr><td class="bm-pad" style="padding:0 32px 16px">
<table cellpadding="0" cellspacing="0" border="0" role="presentation"><tr>
<td style="padding-right:9px;vertical-align:middle"><img src="${esc(site)}/icon-192.png" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0"></td>
<td style="vertical-align:middle;font-family:${TITLE};font-size:17px;line-height:28px;font-weight:600;color:${C.ink}">Bolsillo Mágico</td>
</tr></table></td></tr>
<tr><td class="bm-card bm-pad" bgcolor="${C.surface}" style="background:${C.surface};border-radius:22px;padding:28px 32px 30px">
<table ${T} style="margin:0 0 8px"><tr>
<td style="vertical-align:middle;font-size:14px;line-height:24px;color:${C.muted}">${esc(m.context)}</td>
${m.chip ? `<td align="right" style="vertical-align:middle;text-align:right;padding-left:10px">${chip(m.chip.text, m.chip.tone)}</td>` : ''}
</tr></table>
<h1 style="margin:0 0 16px;font-family:${TITLE};font-size:25px;line-height:1.25;font-weight:600;color:${C.ink}">${esc(m.title)}</h1>
${m.hello === null ? '' : text(m.hello ? `Hola, ${esc(m.hello)}.` : 'Hola.')}
${m.blocks.filter(Boolean).join('\n')}
${m.cta ? `<table ${T}><tr><td class="bm-cta" bgcolor="${C.blue}" align="center" style="background:${C.blue};border-radius:14px"><a href="${esc(m.cta.url)}" style="display:block;padding:15px 20px;font-size:16px;line-height:20px;font-weight:700;color:#ffffff;text-decoration:none;text-align:center">${esc(m.cta.text)}</a></td></tr></table>` : ''}
${m.after ? `<p style="margin:16px 0 0;font-size:13px;line-height:1.55;color:${C.muted}">${esc(m.after)}</p>` : ''}
</td></tr>
<tr><td class="bm-pad" style="padding:20px 32px 0;font-size:12px;line-height:1.6;color:${C.muted}">${esc(m.reason)}${link ? `<br><a href="${esc(link.url)}" style="color:${C.muted};text-decoration:underline">${esc(link.text)}</a>` : ''}</td></tr>
</table></td></tr></table></body></html>`
}
