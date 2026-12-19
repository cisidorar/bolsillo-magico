'use client'

// La página del arrendatario habla como la web pública: la marca, un titular que
// dice qué falta, una tarjeta con lo que toca ahora y el resto en filas.

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Paperclip, ShieldCheck, X } from 'lucide-react'
import { Wordmark } from '@/components/site/SiteChrome'
import { formatCLP } from '@/lib/utils'
import { MAX_FILE_BYTES } from '@/lib/tenant-file'
import type { TenantItem } from '@/lib/tenant-portal'

const date = (d: string) => new Date(d + 'T12:00:00')
const monthName = (m: string) => date(m + '-01').toLocaleDateString('es-CL', { month: 'long' })
const shortDay = (d: string) => date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const WITH_ARTICLE: Record<string, string> = {
  rent: 'del arriendo', water: 'del agua', electricity: 'de la luz', gastos_comunes: 'de los gastos comunes', gas: 'del gas',
}
const title = (i: TenantItem) => `${i.label} de ${monthName(i.month)}`

const isDone = (i: TenantItem) => i.state === 'recibido' || i.state === 'por_confirmar' || i.state === 'confirmado'
/** Pide algo de él ahora. "Avisaste que no llega" queda en espera. */
const isPending = (i: TenantItem) => !isDone(i) && i.state !== 'no_emitida'

/** "vence en 2 días", "venció hace 14 días"... */
function when(i: TenantItem, today: string) {
  const days = Math.round((date(i.dueDate).getTime() - date(today).getTime()) / 86_400_000)
  if (days === 0) return 'vence hoy'
  if (days === 1) return 'vence mañana'
  if (days === -1) return 'venció ayer'
  return days > 0 ? `vence en ${days} días` : `venció hace ${-days} días`
}

/** La línea de cada fila: qué pasa con esa cuenta. */
function rowNote(i: TenantItem, today: string) {
  switch (i.state) {
    case 'confirmado':    return 'Confirmado'
    case 'recibido':
    case 'por_confirmar': return 'Recibido'
    case 'incompleto':    return `Faltan ${formatCLP(i.missing)}`
    case 'pedir_nuevo':   return 'Envíalo de nuevo'
    case 'no_emitida':    return 'Avisaste que no te ha llegado'
    default:              return capital(when(i, today))
  }
}

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
const primaryButton = `cta-primary w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-6 rounded-2xl text-base font-bold transition-transform active:scale-[.98] disabled:active:scale-100 ${focusRing}`
const display = { fontFamily: 'var(--font-fredoka), sans-serif', color: 'var(--ink)' }
const cardShadow = { boxShadow: '0 18px 40px var(--shadow)' }

/** Vuelve a generar la foto en el celular: la achica, la endereza y borra la ubicación. */
async function shrinkImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('imagen'))), 'image/jpeg', 0.85))
}

async function post(url: string, body: FormData | object) {
  const res = await fetch(url, body instanceof FormData
    ? { method: 'POST', body }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Algo falló. Intenta otra vez.')
  return data
}

type Sent = { lines: { label: string; amount: number; paidOn: string }[] }

export default function TenantPortal() {
  const [token, setToken] = useState('')
  const [data, setData] = useState<{ today: string; items: TenantItem[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  /** Subiendo varios a la vez, sin partir de una cuenta. */
  const [many, setMany] = useState(false)

  const load = useCallback(async (key: string) => {
    try { setData(await post('/api/depto', { token: key })); setError(null) }
    catch (e) { setError((e as Error).message) }
  }, [])

  useEffect(() => {
    const read = () => {
      const key = window.location.hash.slice(1)
      setToken(key)
      if (key) void load(key)
      else setError('Abre esta página con el enlace que recibiste por correo.')
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [load])

  // Cada pantalla parte desde arriba.
  useEffect(() => { window.scrollTo(0, 0) }, [selected, many, sent])

  const items = data?.items ?? []
  const item = items.find(i => i.id === selected) ?? null
  const pending = items.filter(isPending)
  const next = pending[0]
  const uploading = many || !!item
  const open = (id: string) => { setSent(null); setSelected(id) }
  // Primero lo que falta, después lo que está en espera y al final lo enviado.
  const order = (i: TenantItem) => (isPending(i) ? 0 : isDone(i) ? 2 : 1)
  const rest = items.filter(i => i !== next).sort((a, b) => order(a) - order(b))

  let headline = 'Tus comprobantes.'
  let intro = 'Paga como siempre y envía aquí el comprobante.'
  if (error) headline = 'No pudimos abrir tu página.'
  else if (sent && !uploading) {
    headline = sent.lines.length > 1 ? `Recibimos tus ${sent.lines.length} comprobantes.` : 'Recibimos tu comprobante.'; intro = 'Quedó registrado. Quien te arrienda ya puede verlo.' }
  else if (item) { headline = `Sube el comprobante ${WITH_ARTICLE[item.kind] ?? ''}.`; intro = 'Una foto, una captura o el PDF sirven.' }
  else if (many) { headline = 'Sube tus comprobantes.'; intro = 'Elígelos todos juntos y marca de qué es cada uno.' }
  else if (data) {
    if (pending.length === 1) headline = `Falta el comprobante ${WITH_ARTICLE[next.kind] ?? ''}.`
    else if (pending.length > 1) headline = `Faltan ${pending.length} comprobantes.`
    else { headline = `${capital(monthName(data.today.slice(0, 7)))} está al día.`; intro = 'No tienes que hacer nada más por ahora.' }
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <header className="px-5 h-[72px] flex items-center"><Wordmark /></header>

      <main className="flex-1 w-full mx-auto max-w-6xl px-4 sm:px-6 pt-4 pb-10 lg:pt-16 grid gap-x-14 gap-y-7 lg:grid-cols-[0.85fr_1.15fr] content-start lg:items-start">
        <div className="min-w-0 max-w-xl">
          <h1 key={headline} className="lp-hero-in font-semibold leading-[1.05] text-balance"
            style={{ fontSize: 'clamp(2.1rem, 5vw, 3.5rem)', letterSpacing: '-0.02em', color: 'var(--ink)' }}>
            {data || error ? headline : 'Tus comprobantes.'}
          </h1>
          {!error && <p className="mt-4 text-lg leading-relaxed max-w-[40ch]" style={{ color: 'var(--ink-2)' }}>{intro}</p>}
          {!error && !uploading && !sent && (
            <p className="mt-3 inline-flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ink-2)' }}>
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--primary-text)' }} aria-hidden />
              Sin crear cuenta ni pedir la clave de tu banco.
            </p>
          )}
        </div>

        <div className="min-w-0 w-full max-w-xl lg:justify-self-end">
          {error && (
            <div className="card p-6" style={cardShadow} role="alert">
              <p className="text-base leading-relaxed" style={{ color: 'var(--ink)' }}>{error}</p>
              {token && <button onClick={() => load(token)} className={primaryButton + ' mt-5'}>Intentar de nuevo</button>}
            </div>
          )}

          {!data && !error && (
            <div className="card p-6 animate-pulse" style={cardShadow} aria-label="Cargando" role="status">
              <div className="h-4 w-32 rounded-full" style={{ background: 'var(--surface-2)' }} />
              <div className="h-10 w-48 rounded-xl mt-5" style={{ background: 'var(--surface-2)' }} />
              <div className="h-[52px] rounded-2xl mt-6" style={{ background: 'var(--surface-2)' }} />
              <div className="h-16 rounded-2xl mt-5" style={{ background: 'var(--surface-2)' }} />
            </div>
          )}

          {data && !error && uploading && (
            <UploadForm
              key={item?.id ?? 'varios'} first={item} items={items} today={data.today} token={token}
              onBack={() => { setSelected(null); setMany(false) }}
              onSent={async (summary, complete) => {
                await load(token)
                if (complete) { setSelected(null); setMany(false); setSent(summary) }
              }}
              onNotIssued={async () => { await load(token); setSelected(null) }}
            />
          )}

          {data && !error && !uploading && sent && (
            <div className="card p-5 lg:p-6 lp-pop" style={cardShadow} role="status">
              <span className="w-12 h-12 rounded-full flex items-center justify-center"
                style={{ background: 'color-mix(in srgb, var(--mint) 18%, var(--surface))' }}>
                <Check className="w-6 h-6" strokeWidth={2.5} style={{ color: 'var(--mint-ink)' }} aria-hidden />
              </span>
              <ul className="mt-5 space-y-3">
                {sent.lines.map(l => (
                  <li key={l.label} className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{l.label}</span>
                      <span className="block text-xs" style={{ color: 'var(--ink-2)' }}>Pagado el {shortDay(l.paidOn)}</span>
                    </span>
                    <span className="text-2xl font-semibold tabular-nums shrink-0" style={{ ...display, color: 'var(--primary-text)' }}>{formatCLP(l.amount)}</span>
                  </li>
                ))}
              </ul>
              {next ? (
                <>
                  <button onClick={() => open(next.id)} className={primaryButton + ' mt-6'}>
                    Seguir con lo que falta
                  </button>
                  <button onClick={() => setSent(null)} className={`w-full min-h-[44px] mt-2 rounded-xl text-sm font-bold ${focusRing}`} style={{ color: 'var(--primary-text)' }}>
                    Ver todo
                  </button>
                </>
              ) : (
                <button onClick={() => setSent(null)} className={primaryButton + ' mt-6'}>Ver todo</button>
              )}
            </div>
          )}

          {data && !error && !uploading && !sent && (
            <div className="card p-5 lg:p-6 lp-hero-in" style={{ ...cardShadow, ['--i' as string]: 1 }}>
              {next ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>{title(next)}</p>
                    <span className="text-xs font-semibold text-right" style={{ color: 'var(--ink-3)' }}>vence el {shortDay(next.dueDate)}</span>
                  </div>
                  <p className="mt-5 text-4xl lg:text-5xl font-semibold leading-tight tabular-nums" style={display}>
                    {next.state === 'incompleto' ? formatCLP(next.missing) : next.amount !== null ? formatCLP(next.amount) : capital(monthName(next.month))}
                  </p>
                  <p className="mt-1 text-sm" style={{ color: next.overdue ? 'var(--gold-ink)' : 'var(--ink-2)' }}>
                    {next.state === 'incompleto' ? `Es lo que falta para completar ${formatCLP(next.amount ?? 0)}`
                      : next.state === 'pedir_nuevo' ? 'Necesitamos que lo envíes de nuevo'
                      : capital(when(next, data.today))}
                  </p>
                  {next.reason && (
                    <p className="mt-3 rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>«{next.reason}»</p>
                  )}
                  <button onClick={() => (pending.length > 1 ? setMany(true) : setSelected(next.id))} className={primaryButton + ' mt-5'}>
                    {pending.length > 1 ? 'Subir comprobantes' : 'Subir comprobante'} <ArrowRight className="w-4 h-4" aria-hidden />
                  </button>
                </>
              ) : items.length === 0 ? (
                <p className="text-base" style={{ color: 'var(--ink-2)' }}>Cuando haya una cuenta nueva la verás aquí.</p>
              ) : (
                <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Lo que enviaste</p>
              )}

              {rest.length > 0 && (
                <ul className={next ? 'mt-6 space-y-2' : items.length ? 'mt-4 space-y-2' : 'space-y-2'}>
                  {rest.map(i => <Row key={i.id} item={i} today={data.today} onOpen={() => open(i.id)} />)}
                </ul>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="px-5 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Wordmark />
        <p className="text-sm" style={{ color: 'var(--ink-3)' }}>Este enlace es personal: no lo compartas.</p>
      </footer>
    </div>
  )
}

function Row({ item, today, onOpen }: { item: TenantItem; today: string; onOpen: () => void }) {
  const done = isDone(item)
  const attention = !done && (item.overdue || item.state === 'pedir_nuevo' || item.state === 'incompleto')
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{title(item)}</span>
        <span className="flex items-center gap-1 text-xs mt-0.5"
          style={{ color: done ? 'var(--mint-ink)' : attention ? 'var(--gold-ink)' : 'var(--ink-2)' }}>
          {done && <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden />}
          {rowNote(item, today)}
        </span>
      </span>
      {item.amount !== null && <span className="text-sm font-bold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>{formatCLP(item.amount)}</span>}
    </>
  )
  const box = 'w-full flex items-center gap-3 rounded-2xl px-4 py-3 min-h-[64px] text-left'
  return (
    <li>
      {item.state === 'confirmado' ? (
        <div className={box} style={{ background: 'var(--surface-2)' }}>{body}<span className="w-4 shrink-0" /></div>
      ) : (
        <button onClick={onOpen} className={`${box} transition-transform active:scale-[.99] ${focusRing}`} style={{ background: 'var(--surface-2)' }}
          aria-label={`${title(item)}: ${rowNote(item, today)}. ${done ? 'Enviar otro comprobante' : 'Subir comprobante'}`}>
          {body}
          <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--primary-text)' }} aria-hidden />
        </button>
      )}
    </li>
  )
}

/**
 * El día del archivo: una captura se toma al pagar, así que casi siempre es la
 * fecha del pago. Él la ve y la puede cambiar.
 */
function fileDay(file: File, today: string) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(file.lastModified)
  const age = (date(today).getTime() - date(day).getTime()) / 86_400_000
  return age >= 0 && age <= 90 ? day : today
}

/** Un archivo elegido, con las cuentas que cubre y lo que escribió de cada una. */
interface Draft {
  key: number
  file: File
  preview: string | null
  amounts: Record<string, string>
  paidOn: string
}

const field = `w-full min-w-0 min-h-[48px] px-4 rounded-2xl ${focusRing}`
const fieldStyle = { background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--border)' }
const suggested = (i: TenantItem) => String(i.state === 'incompleto' ? i.missing : i.amount ?? '')

function UploadForm({ first, items, today, token, onBack, onSent, onNotIssued }: {
  /** La cuenta desde la que entró; null si viene a subir varias. */
  first: TenantItem | null
  items: TenantItem[]; today: string; token: string
  onBack: () => void
  /** Algo se envió. `complete` = no quedó nada por reintentar. */
  onSent: (sent: Sent, complete: boolean) => Promise<void>
  onNotIssued: () => void
}) {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const nextKey = useRef(0)
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), [])

  // Se ofrecen las cuentas que faltan y la que eligió; las ya enviadas, desde su fila.
  const options = items.filter(i => i.id === first?.id || (!isDone(i) && i.state !== 'confirmado'))
  const taken = new Set(drafts.flatMap(d => Object.keys(d.amounts)))
  const complete = drafts.length > 0 && drafts.every(d => {
    const list = Object.values(d.amounts)
    return list.length > 0 && list.every(v => Number(v) > 0)
  })

  function add(files: FileList | null) {
    if (!files?.length) return
    setError(null)
    setDrafts(current => {
      const added = Array.from(files).map((file, n): Draft => {
        const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
        if (preview) urls.current.push(preview)
        // La primera hereda la cuenta desde la que entró (o la única que falta).
        const only = current.length === 0 && n === 0 ? first ?? (options.length === 1 ? options[0] : null) : null
        return { key: nextKey.current++, file, preview, paidOn: fileDay(file, today), amounts: only ? { [only.id]: suggested(only) } : {} }
      })
      return [...current, ...added]
    })
  }

  const update = (key: number, change: (d: Draft) => Draft) =>
    setDrafts(list => list.map(d => (d.key === key ? change(d) : d)))

  const toggle = (key: number, i: TenantItem) => update(key, d => {
    const amounts = { ...d.amounts }
    if (i.id in amounts) delete amounts[i.id]
    else amounts[i.id] = suggested(i)
    return { ...d, amounts }
  })

  async function send() {
    setBusy(true); setError(null)
    const sent: Sent['lines'] = []
    const done = new Set<number>()
    let failure: string | null = null
    for (const d of drafts) {
      try {
        let upload: Blob
        try { upload = await shrinkImage(d.file) }
        catch { throw new Error('No se pudo leer una foto. Prueba con una captura de pantalla o un PDF.') }
        if (upload.size > MAX_FILE_BYTES) throw new Error('Un archivo pesa más de 4 MB')
        const form = new FormData()
        form.set('token', token)
        form.set('file', upload, 'comprobante')
        form.set('paidOn', d.paidOn)
        form.set('entries', JSON.stringify(Object.entries(d.amounts).map(([chargeId, v]) => ({ chargeId, amount: Number(v) }))))
        await post('/api/depto/upload', form)
        done.add(d.key)
        for (const [id, v] of Object.entries(d.amounts)) {
          const i = items.find(x => x.id === id)!
          sent.push({ label: title(i), amount: Number(v), paidOn: d.paidOn })
        }
      } catch (e) { failure = (e as Error).message; break }
    }
    // Lo que sí llegó sale de la lista; lo demás queda listo para reintentar.
    setDrafts(list => list.filter(d => !done.has(d.key)))
    if (sent.length) await onSent({ lines: sent }, !failure)
    if (failure) setError(sent.length ? `Se enviaron ${sent.length}. El resto no: ${failure}` : failure)
    setBusy(false)
  }

  const single = first && drafts.length === 0

  return (
    <form className="card p-5 lg:p-6 space-y-4 lp-pop" style={cardShadow} onSubmit={e => { e.preventDefault(); void send() }}>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={`flex items-center gap-1.5 text-sm font-bold min-h-[44px] -my-3 rounded-xl ${focusRing}`} style={{ color: 'var(--primary-text)' }}>
          <ArrowLeft className="w-4 h-4" aria-hidden /> Volver
        </button>
        {first && <p className="text-sm font-bold text-right" style={{ color: 'var(--ink)' }}>{title(first)}</p>}
      </div>

      {first?.reason && <p className="rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>«{first.reason}»</p>}

      {drafts.map((d, n) => (
        <fieldset key={d.key} className="rounded-2xl p-3 space-y-3 min-w-0" style={{ background: 'var(--surface-2)' }}>
          <legend className="sr-only">Comprobante {n + 1}</legend>
          <div className="flex gap-3">
            {d.preview ? (
              <button type="button" onClick={() => setZoom(d.preview)} aria-label={`Ver en grande el comprobante ${n + 1}`}
                className={`w-24 h-32 shrink-0 rounded-xl overflow-hidden ${focusRing}`} style={{ background: 'var(--surface)' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.preview} alt="" className="w-full h-full object-cover object-top" />
              </button>
            ) : (
              <span className="w-24 h-32 shrink-0 rounded-xl flex items-center justify-center text-xs font-bold" style={{ background: 'var(--surface)', color: 'var(--ink-2)' }}>PDF</span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>¿De qué es?</p>
                <button type="button" disabled={busy} onClick={() => setDrafts(list => list.filter(x => x.key !== d.key))}
                  aria-label={`Quitar el comprobante ${n + 1}`}
                  className={`w-11 h-11 -m-2 flex items-center justify-center rounded-xl ${focusRing}`} style={{ color: 'var(--ink-2)' }}>
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                {options.map(i => {
                  const on = i.id in d.amounts
                  if (!on && taken.has(i.id)) return null
                  return (
                    <button key={i.id} type="button" aria-pressed={on} onClick={() => toggle(d.key, i)}
                      className={`min-h-[44px] px-3 rounded-xl text-sm font-bold ${on ? 'cta-primary' : ''} ${focusRing}`}
                      style={on ? undefined : { background: 'var(--surface)', color: 'var(--ink)' }}>
                      {i.label}{i.month !== today.slice(0, 7) ? ` de ${monthName(i.month)}` : ''}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {Object.keys(d.amounts).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {Object.entries(d.amounts).map(([id, v]) => {
                const i = items.find(x => x.id === id)
                return (
                  <label key={id} className="block text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
                    Monto{Object.keys(d.amounts).length > 1 ? ` · ${i?.label}` : ''}
                    <input inputMode="numeric" className={field + ' mt-1 text-xl font-semibold tabular-nums'}
                      style={{ ...fieldStyle, fontFamily: 'var(--font-fredoka), sans-serif' }}
                      value={v ? formatCLP(Number(v)) : ''} placeholder="$"
                      onChange={e => update(d.key, x => ({ ...x, amounts: { ...x.amounts, [id]: e.target.value.replace(/\D/g, '').slice(0, 8) } }))} />
                  </label>
                )
              })}
              <label className="block text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
                Fecha del pago
                <input type="date" max={today} value={d.paidOn} className={field + ' mt-1 text-base'} style={fieldStyle}
                  onChange={e => update(d.key, x => ({ ...x, paidOn: e.target.value }))} />
              </label>
            </div>
          )}
        </fieldset>
      ))}

      <label className={`flex items-center justify-center gap-3 px-4 rounded-2xl cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 ${drafts.length ? 'min-h-[56px]' : 'flex-col py-8'}`}
        style={{ background: 'var(--primary-soft)', border: '1.5px dashed var(--primary-text)' }}>
        <Paperclip className={drafts.length ? 'w-4 h-4' : 'w-7 h-7'} style={{ color: 'var(--primary-text)' }} aria-hidden />
        <span className="text-base font-bold" style={{ color: 'var(--primary-text)' }}>
          {drafts.length ? 'Agregar otro' : single ? 'Adjuntar comprobante' : 'Elegir las capturas'}
        </span>
        {!drafts.length && (
          <span className="text-xs" style={{ color: 'var(--ink-2)' }}>
            {single ? 'Foto, captura o PDF' : 'Puedes marcar varias a la vez. También sirven PDF.'}
          </span>
        )}
        <input type="file" accept="image/*,application/pdf" multiple className="sr-only" disabled={busy}
          onChange={e => { add(e.target.files); e.target.value = '' }} />
      </label>

      {error && <p className="text-sm font-semibold" role="alert" style={{ color: 'var(--coral-ink)' }}>{error}</p>}

      {drafts.length > 0 && (
        <button type="submit" disabled={busy || !complete} className={primaryButton}>
          {busy ? 'Enviando…' : drafts.length === 1 ? 'Enviar comprobante' : `Enviar ${drafts.length} comprobantes`}
        </button>
      )}
      {drafts.length > 0 && !complete && (
        <p className="text-xs text-center -mt-2" style={{ color: 'var(--ink-2)' }}>Marca de qué es cada uno y escribe el monto.</p>
      )}

      {first && first.kind !== 'rent' && first.state === 'falta' && drafts.length === 0 && (
        <button type="button" disabled={busy} className={`w-full min-h-[44px] rounded-xl text-sm font-bold ${focusRing}`} style={{ color: 'var(--ink-2)' }}
          onClick={async () => {
            setBusy(true)
            try { await post('/api/depto/not-issued', { token, chargeId: first.id }); onNotIssued() }
            catch (e) { setError((e as Error).message); setBusy(false) }
          }}>
          Aún no me llega esta cuenta
        </button>
      )}

      {zoom && (
        <div role="dialog" aria-modal="true" aria-label="Comprobante en grande" className="fixed inset-0 z-50 flex flex-col p-4 gap-3"
          style={{ background: 'rgba(10,31,68,.92)' }} onKeyDown={e => { if (e.key === 'Escape') setZoom(null) }}>
          <button type="button" autoFocus onClick={() => setZoom(null)} className={`self-end min-h-[44px] px-4 rounded-xl text-sm font-bold ${focusRing}`}
            style={{ background: 'var(--surface)', color: 'var(--ink)' }}>
            Cerrar
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt="Comprobante" className="flex-1 min-h-0 w-full object-contain" onClick={() => setZoom(null)} />
        </div>
      )}
    </form>
  )
}
