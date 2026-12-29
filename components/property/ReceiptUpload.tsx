'use client'

// Subir comprobantes: lo usan la página del arrendatario y la dueña en Estado.
// Cada una dice a dónde se manda (`api`) y con qué palabras (`copy`).

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Paperclip, ReceiptText, X } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { MAX_FILE_BYTES } from '@/lib/tenant-file'
import { isSent, type TenantItem } from '@/lib/tenant-portal'
import { KIND_STYLE } from './kind-style'

export const date = (d: string) => new Date(d + 'T12:00:00')
export const monthName = (m: string) => date(m + '-01').toLocaleDateString('es-CL', { month: 'long' })
export const shortDay = (d: string) => date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
export const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export const title = (i: TenantItem) => `${i.label} de ${monthName(i.month)}`

export const isDone = (i: TenantItem) => isSent(i.state)

/** «5 dic»: en las filas el mes va abreviado para que quepan en una línea. */
export const rowDay = (d: string) => date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/-/g, ' ')

export const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
export const primaryButton = `cta-primary w-full inline-flex items-center justify-center gap-2 min-h-[52px] px-6 rounded-2xl text-base font-bold transition-transform active:scale-[.98] disabled:active:scale-100 ${focusRing}`
export const cardShadow = { boxShadow: '0 18px 40px var(--shadow)' }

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

export async function post(url: string, body: FormData | object) {
  const res = await fetch(url, body instanceof FormData
    ? { method: 'POST', body }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Algo falló. Intenta otra vez.')
  return data
}

const readable = (f: File) => f.type.startsWith('image/') || f.type === 'application/pdf'

/** Soltar archivos encima, desde el computador. */
export const dropTarget = (onFiles: (files: File[]) => void) => ({
  onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() },
  onDrop: (e: React.DragEvent) => {
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files).filter(readable)
    if (files.length) onFiles(files)
  },
})

export type Sent = { lines: { label: string; amount: number; paidOn: string }[] }

export interface UploadApi {
  classify: (form: FormData) => Promise<{ kind: string | null; amount: number | null; paidOn: string | null }>
  upload:   (form: FormData) => Promise<unknown>
}

/** Lo que sale al enviar, cuenta por cuenta. */
function Summary({ drafts, items }: { drafts: Draft[]; items: TenantItem[] }) {
  const lines = drafts.flatMap(d => {
    const list = Object.entries(d.amounts)
    if (!list.length) return [{ key: `${d.key}`, item: undefined, amount: 0, paidOn: d.paidOn }]
    return list.map(([id, v]) => ({ key: `${d.key}-${id}`, item: items.find(i => i.id === id), amount: Number(v), paidOn: d.paidOn }))
  })
  return (
    <ul>
      {lines.map(l => {
        const { icon: Icon, color } = (l.item && KIND_STYLE[l.item.kind]) || { icon: ReceiptText, color: '#4D93FF' }
        const ready = !!l.item && l.amount > 0
        return (
          <li key={l.key} className="flex items-center gap-3 py-2">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))`, color }}>
              <Icon className="w-[18px] h-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{l.item?.label ?? 'Sin marcar'}</span>
              <span className="block text-xs" style={{ color: ready ? 'var(--mint-ink)' : 'var(--gold-ink)' }}>
                {!l.item ? 'Falta de qué es' : ready ? `Listo${l.paidOn ? ` · ${rowDay(l.paidOn)}` : ''}` : 'Falta el monto'}
              </span>
            </span>
            <span className="text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>{l.amount > 0 ? formatCLP(l.amount) : ''}</span>
          </li>
        )
      })}
    </ul>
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
  /** Por qué no se pudo enviar este archivo. */
  error?: string
  /** Se está leyendo para saber de qué cuenta es. */
  reading?: boolean
  /** Ya eligió a mano: la lectura no le cambia la opción. */
  chosen?: boolean
  /** Lo que se marcó solo después de leerlo. */
  detected?: string
  /** El monto que se leyó en el archivo. */
  read?: string
  /** Ya escribió un monto: la lectura no se lo pisa. */
  typed?: boolean
  /** Ya eligió la fecha a mano. */
  dated?: boolean
  /** La fecha que muestra salió de la imagen. */
  dateRead?: boolean
}

const field = `w-full min-w-0 min-h-[48px] px-4 rounded-2xl ${focusRing}`
const fieldStyle = { background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--border)' }
const suggested = (i: TenantItem) => String(i.state === 'incompleto' ? i.missing : i.amount ?? '')

export function UploadForm({ first, items, today, api, copy, initial, onBack, onSent, onNotIssued }: {
  api: UploadApi
  copy?: { title: string; hint: string; submit: string }
  /** Archivos que ya venían soltados. */
  initial: File[]
  /** La cuenta desde la que entró; null si viene a subir varias. */
  first: TenantItem | null
  items: TenantItem[]; today: string
  onBack: () => void
  /** Algo se envió. `complete` = no quedó nada por reintentar. */
  onSent: (sent: Sent, complete: boolean) => Promise<void>
  /** Solo el arrendatario puede avisar que una cuenta no le llega. */
  onNotIssued?: (id: string) => Promise<void>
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
  const reading = drafts.some(d => d.reading)
  const complete = drafts.length > 0 && !reading && drafts.every(d => {
    const list = Object.values(d.amounts)
    return list.length > 0 && list.every(v => Number(v) > 0)
  })

  const started = useRef(false)
  useEffect(() => {
    if (started.current || !initial.length) return
    started.current = true
    add(initial)
  // Solo al abrir.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function add(files: FileList | File[] | null) {
    if (!files?.length) return
    setError(null)
    const picked = Array.from(files).map(file => ({ key: nextKey.current++, file }))
    setDrafts(current => {
      const added = picked.map(({ key, file }, n): Draft => {
        const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null
        if (preview) urls.current.push(preview)
        // La primera hereda la cuenta desde la que entró (o la única que falta).
        const only = current.length === 0 && n === 0 ? first ?? (options.length === 1 ? options[0] : null) : null
        return { key, file, preview, reading: true, paidOn: fileDay(file, today), amounts: only ? { [only.id]: suggested(only) } : {} }
      })
      return [...current, ...added]
    })
    // De a uno: leer una imagen cuesta.
    void picked.reduce((previous, p) => previous.then(() => classify(p.key, p.file)), Promise.resolve())
  }

  /** Marca la cuenta que dice el archivo. Si no se puede leer, queda como estaba. */
  async function classify(key: number, file: File) {
    let kind: string | null = null
    let amount: number | null = null
    let paidOn: string | null = null
    try {
      const form = new FormData()
      // Para leer va el original si cabe: recomprimir le quita nitidez a las cifras.
      const original = /^(image\/(jpeg|png)|application\/pdf)$/.test(file.type) && file.size <= MAX_FILE_BYTES
      form.set('file', original ? file : await shrinkImage(file), 'comprobante')
      ;({ kind, amount, paidOn } = await api.classify(form))
    } catch { /* se marca a mano y el envío lo vuelve a revisar */ }
    setDrafts(list => list.map(d => {
      if (d.key !== key) return d
      const next: Draft = { ...d, reading: false, read: amount ? String(amount) : undefined }
      const match = kind && !d.chosen ? options.find(i => i.kind === kind) : undefined
      if (match) {
        next.detected = match.label
        next.amounts = { [match.id]: d.amounts[match.id] ?? suggested(match) }
      }
      const ids = Object.keys(next.amounts)
      if (next.read && !d.typed && ids.length === 1) next.amounts = { [ids[0]]: next.read }
      if (paidOn && !d.dated) { next.paidOn = paidOn; next.dateRead = true }
      return next
    }))
  }

  const update = (key: number, change: (d: Draft) => Draft) =>
    setDrafts(list => list.map(d => (d.key === key ? { ...change(d), error: undefined } : d)))

  const toggle = (key: number, i: TenantItem) => update(key, d => {
    const amounts = { ...d.amounts }
    if (i.id in amounts) delete amounts[i.id]
    else amounts[i.id] = d.read && Object.keys(amounts).length === 0 ? d.read : suggested(i)
    return { ...d, amounts, chosen: true, detected: undefined }
  })

  async function send() {
    setBusy(true); setError(null)
    const sent: Sent['lines'] = []
    const done = new Set<number>()
    const failed = new Map<number, string>()
    for (const d of drafts) {
      try {
        let upload: Blob
        try { upload = await shrinkImage(d.file) }
        catch { throw new Error('No se pudo leer una foto. Prueba con una captura de pantalla o un PDF.') }
        if (upload.size > MAX_FILE_BYTES) throw new Error('Un archivo pesa más de 4 MB')
        const form = new FormData()
          form.set('file', upload, 'comprobante')
        form.set('paidOn', d.paidOn)
        form.set('entries', JSON.stringify(Object.entries(d.amounts).map(([chargeId, v]) => ({ chargeId, amount: Number(v) }))))
        await api.upload(form)
        done.add(d.key)
        for (const [id, v] of Object.entries(d.amounts)) {
          const i = items.find(x => x.id === id)!
          sent.push({ label: title(i), amount: Number(v), paidOn: d.paidOn })
        }
      } catch (e) { failed.set(d.key, (e as Error).message) }
    }
    // Lo que sí llegó sale de la lista; lo demás queda con su motivo para corregirlo.
    setDrafts(list => list.filter(d => !done.has(d.key)).map(d => ({ ...d, error: failed.get(d.key) })))
    if (sent.length) await onSent({ lines: sent }, failed.size === 0)
    if (failed.size && sent.length) setError(`Se ${sent.length === 1 ? 'envió 1' : `enviaron ${sent.length}`}. Revisa lo que quedó.`)
    setBusy(false)
  }

  const single = first && drafts.length === 0
  // Si lo leído es de otra cuenta, el título deja de hablar de la fila por la que entró.
  const about = first && !drafts.some(d => d.detected && d.detected !== first.label) ? first : null

  return (
    <form className={`lp-pop ${drafts.length ? 'space-y-4' : 'card p-5 lg:p-6 space-y-4 max-w-2xl mx-auto'} ${drafts.length ? 'max-w-2xl mx-auto lg:max-w-none' : ''}`}
      style={drafts.length ? undefined : cardShadow} onSubmit={e => { e.preventDefault(); void send() }} {...dropTarget(add)}>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className={`flex items-center gap-1.5 text-sm font-bold min-h-[44px] rounded-xl ${focusRing}`} style={{ color: 'var(--primary-text)' }}>
          <ArrowLeft className="w-4 h-4" aria-hidden /> Volver
        </button>
        {about && <p className="text-sm font-bold text-right" style={{ color: 'var(--ink)' }}>{title(about)}</p>}
      </div>

      <div>
        <h1 className="text-xl font-semibold" style={{ color: 'var(--ink)' }}>{about ? `Sube ${about.kind === 'rent' ? 'el arriendo' : about.label.toLowerCase()}` : copy?.title ?? 'Sube tus comprobantes'}</h1>
        <p className="text-sm" style={{ color: 'var(--ink-2)' }}>
          {about ? 'Una foto, una captura o el PDF sirven.' : copy?.hint ?? 'Elígelos todos juntos: los marcamos al leerlos.'}
        </p>
      </div>

      {first?.reason && <p className="rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>«{first.reason}»</p>}

      <div className={drafts.length ? 'space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6 lg:items-start' : 'space-y-4'}>
      <div className={drafts.length ? `space-y-4 lg:space-y-0 lg:grid lg:gap-4 ${drafts.length > 1 ? 'xl:grid-cols-2' : ''}` : 'hidden'}>
      {drafts.map((d, n) => (
        <fieldset key={d.key} className="rounded-2xl lg:rounded-3xl p-3 lg:p-4 min-w-0"
          style={{ background: 'var(--surface)', border: '1.5px solid var(--surface-2)' }}>
          <legend className="sr-only">Comprobante {n + 1}</legend>
          {/* Celular: imagen y opciones arriba, datos abajo. Computador: la imagen a un lado, para comparar. */}
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 lg:gap-x-4 lg:grid-rows-[auto_1fr]">
            {d.preview ? (
              <button type="button" onClick={() => setZoom(d.preview)} aria-label={`Ver en grande el comprobante ${n + 1}`}
                className={`w-24 h-32 lg:w-36 lg:h-full lg:min-h-[18rem] lg:row-span-2 rounded-xl overflow-hidden ${focusRing}`} style={{ background: '#FFFFFF' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.preview} alt="" className="w-full h-full object-cover object-top lg:object-contain" />
              </button>
            ) : (
              <span className="w-24 h-32 lg:w-36 lg:h-full lg:row-span-2 rounded-xl flex items-center justify-center text-xs font-bold" style={{ background: 'var(--surface-2)', color: 'var(--ink-2)' }}>PDF</span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold" role="status" style={{ color: 'var(--ink)' }}>
                  {d.reading ? 'Leyendo el comprobante…' : d.detected ? `Es de ${d.detected.toLowerCase()}` : '¿De qué es?'}
                </p>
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
                      className={`min-h-[44px] px-3 rounded-xl text-sm font-bold leading-tight ${on ? 'cta-primary' : ''} ${focusRing}`}
                      style={on ? undefined : { background: 'var(--surface-2)', color: 'var(--ink)' }}>
                      {i.label}{i.month !== today.slice(0, 7) ? ` de ${monthName(i.month)}` : ''}
                    </button>
                  )
                })}
              </div>
            </div>

          <div className="col-span-2 lg:col-span-1 space-y-3 min-w-0">
          {Object.keys(d.amounts).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {Object.entries(d.amounts).map(([id, v]) => {
                const i = items.find(x => x.id === id)
                return (
                  <label key={id} className="block text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
                    Monto{Object.keys(d.amounts).length > 1 ? ` · ${i?.label}` : ''}
                    <input inputMode="numeric" className={field + ' mt-1 text-xl font-semibold tabular-nums'}
                      style={{ ...fieldStyle, fontFamily: 'var(--font-fredoka), sans-serif' }}
                      value={v ? formatCLP(Number(v)) : ''} placeholder="$"
                      onChange={e => update(d.key, x => ({ ...x, typed: true, amounts: { ...x.amounts, [id]: e.target.value.replace(/\D/g, '').slice(0, 8) } }))} />
                  </label>
                )
              })}
              <label className="block text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
                Fecha del pago
                <input type="date" max={today} value={d.paidOn} className={field + ' mt-1 text-base'} style={fieldStyle}
                  onChange={e => update(d.key, x => ({ ...x, paidOn: e.target.value, dated: true, dateRead: false }))} />
              </label>
            </div>
          )}
          {Object.keys(d.amounts).length > 0 && (() => {
            const amount = !!d.read && !d.typed && Object.values(d.amounts).includes(d.read)
            if (!amount && !d.dateRead) return null
            return (
              <p className="text-xs" style={{ color: 'var(--ink-2)' }}>
                Leímos {amount && d.dateRead ? 'el monto y la fecha' : amount ? 'el monto' : 'la fecha'} de la imagen. Revisa que {amount && d.dateRead ? 'estén' : 'esté'} bien.
              </p>
            )
          })()}
          {d.error && <p className="text-sm font-bold" role="alert" style={{ color: 'var(--coral-ink)' }}>{d.error}</p>}
          </div>
          </div>
        </fieldset>
      ))}
      </div>

      {/* Computador: resumen y envío siempre a la vista. */}
      <div className={drafts.length ? 'flex flex-col gap-4 lg:sticky lg:top-4' : 'flex flex-col gap-4'}>

      <label className={`lg:order-2 flex items-center justify-center gap-3 px-4 rounded-2xl cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 ${drafts.length ? 'min-h-[56px]' : 'flex-col py-8'}`}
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

      {error && <p className="lg:order-3 text-sm font-semibold" role="alert" style={{ color: 'var(--coral-ink)' }}>{error}</p>}

      {drafts.length > 0 && (
        <div className="space-y-3 lg:order-1 lg:card lg:p-5">
          <div className="hidden lg:block">
            <h2 className="text-sm font-bold mb-1" style={{ color: 'var(--ink)' }}>{copy ? 'Vas a registrar' : 'Vas a enviar'}</h2>
            <Summary drafts={drafts} items={items} />
          </div>
          <button type="submit" disabled={busy || !complete} className={primaryButton}>
            {busy ? 'Un momento…' : `${copy?.submit ?? 'Enviar'} ${drafts.length === 1 ? 'comprobante' : `${drafts.length} comprobantes`}`}
          </button>
          {!complete && (
            <p className="text-xs text-center" style={{ color: 'var(--ink-2)' }}>{reading ? 'Espera un momento, lo estamos leyendo.' : 'Falta marcar de qué es cada uno o su monto.'}</p>
          )}
        </div>
      )}

      {onNotIssued && first && first.kind !== 'rent' && first.state === 'falta' && drafts.length === 0 && (
        <button type="button" disabled={busy} className={`lg:order-4 w-full min-h-[44px] rounded-xl text-sm font-bold ${focusRing}`} style={{ color: 'var(--ink-2)' }}
          onClick={async () => {
            setBusy(true)
            try { await onNotIssued(first.id) }
            catch (e) { setError((e as Error).message); setBusy(false) }
          }}>
          Aún no me llega esta cuenta
        </button>
      )}
      </div>
      </div>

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
