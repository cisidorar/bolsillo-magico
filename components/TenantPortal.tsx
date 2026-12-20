'use client'

// La página del arrendatario sigue la misma lógica que Estado en la app: una
// tarjeta azul con el arriendo del mes y una fila por cuenta. Sin alarmas de atraso.

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Paperclip, ReceiptText, X } from 'lucide-react'
import { Wordmark } from '@/components/site/SiteChrome'
import { formatCLP } from '@/lib/utils'
import { MAX_FILE_BYTES } from '@/lib/tenant-file'
import type { TenantItem } from '@/lib/tenant-portal'
import { KIND_STYLE } from '@/components/property/kind-style'

const date = (d: string) => new Date(d + 'T12:00:00')
const monthName = (m: string) => date(m + '-01').toLocaleDateString('es-CL', { month: 'long' })
const shortDay = (d: string) => date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const title = (i: TenantItem) => `${i.label} de ${monthName(i.month)}`

const isDone = (i: TenantItem) => i.state === 'recibido' || i.state === 'por_confirmar' || i.state === 'confirmado'
/** Pide algo de él ahora. "Avisaste que no llega" queda en espera. */
const isPending = (i: TenantItem) => !isDone(i) && i.state !== 'no_emitida'

/** «5 dic»: en las filas el mes va abreviado para que quepan en una línea. */
const rowDay = (d: string) => date(d).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace(/\./g, '').replace(/-/g, ' ')

/** La línea de cada fila: qué pasa con esa cuenta. */
function rowNote(i: TenantItem, today: string) {
  switch (i.state) {
    case 'confirmado':    return 'Confirmado'
    case 'recibido':      return 'Recibido'
    case 'por_confirmar': return i.kind === 'rent' ? 'Enviado · por confirmar' : 'Enviado · en revisión'
    case 'incompleto':    return `Faltan ${formatCLP(i.missing)}`
    case 'pedir_nuevo':   return i.reason ? `Envíalo de nuevo: «${i.reason}»` : 'Envíalo de nuevo'
    case 'no_emitida':    return 'Avisaste que no te ha llegado'
    default: {
      const days = Math.round((date(i.dueDate).getTime() - date(today).getTime()) / 86_400_000)
      if (days === 0) return 'Vence hoy'
      if (days === 1) return 'Vence mañana'
      return `${days > 0 ? 'Vence' : 'Era para'} el ${rowDay(i.dueDate)}`
    }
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

const readable = (f: File) => f.type.startsWith('image/') || f.type === 'application/pdf'

/** Soltar archivos encima, desde el computador. */
const dropTarget = (onFiles: (files: File[]) => void) => ({
  onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() },
  onDrop: (e: React.DragEvent) => {
    if (!e.dataTransfer.files.length) return
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files).filter(readable)
    if (files.length) onFiles(files)
  },
})

type Sent = { lines: { label: string; amount: number; paidOn: string }[] }

export default function TenantPortal() {
  const [token, setToken] = useState('')
  const [data, setData] = useState<{ today: string; items: TenantItem[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  /** Subiendo varios a la vez, sin partir de una cuenta. */
  const [many, setMany] = useState(false)
  /** Archivos soltados en el inicio: la subida parte con ellos. */
  const [dropped, setDropped] = useState<File[]>([])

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
  const uploading = many || !!item
  const open = (id: string) => { setSent(null); setSelected(id); setDropped([]) }
  const start = (files: File[]) => { setSent(null); setDropped(files); setMany(true) }
  const done = items.filter(isDone).length
  const current = data?.today.slice(0, 7) ?? ''
  const rent = items.find(i => i.kind === 'rent' && i.month === current) ?? items.find(i => i.kind === 'rent') ?? null

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      {/* En computador se usa el ancho; en celular es una sola columna. */}
      <div className="w-full max-w-2xl lg:max-w-6xl mx-auto px-4 sm:px-6 pb-10 lg:min-h-screen lg:flex lg:flex-col">
        <header className="h-[72px] flex items-center"><Wordmark /></header>

        <main className="space-y-4 lg:my-auto lg:w-full">
          {error && (
            <div className="card p-6" style={cardShadow} role="alert">
              <h1 className="text-xl font-semibold mb-2" style={{ color: 'var(--ink)' }}>No pudimos abrir tu página.</h1>
              <p className="text-base leading-relaxed" style={{ color: 'var(--ink)' }}>{error}</p>
              {token && <button onClick={() => load(token)} className={primaryButton + ' mt-5'}>Intentar de nuevo</button>}
            </div>
          )}

          {!data && !error && (
            <div className="animate-pulse space-y-4" aria-label="Cargando" role="status">
              <div className="h-56 rounded-3xl" style={{ background: 'var(--surface-2)' }} />
              <div className="card h-64" />
            </div>
          )}

          {data && !error && uploading && (
            <UploadForm
              key={item?.id ?? 'varios'} first={item} items={items} today={data.today} token={token} initial={dropped}
              onBack={() => { setSelected(null); setMany(false); setDropped([]) }}
              onSent={async (summary, complete) => {
                await load(token)
                if (complete) { setSelected(null); setMany(false); setDropped([]); setSent(summary) }
              }}
              onNotIssued={async () => { await load(token); setSelected(null) }}
            />
          )}

          {data && !error && !uploading && (
            <>
              {sent && (
                <div className="card p-4 flex items-start gap-3 lp-pop" role="status">
                  <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: 'color-mix(in srgb, var(--mint) 18%, var(--surface))' }}>
                    <Check className="w-5 h-5" strokeWidth={2.5} style={{ color: 'var(--mint-ink)' }} aria-hidden />
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block font-bold" style={{ color: 'var(--ink)' }}>
                      {sent.lines.length > 1 ? `Recibimos tus ${sent.lines.length} comprobantes` : 'Recibimos tu comprobante'}
                    </span>
                    {sent.lines.map(l => (
                      <span key={l.label} className="block" style={{ color: 'var(--ink-2)' }}>
                        {l.label} · {formatCLP(l.amount)} · pagado el {shortDay(l.paidOn)}
                      </span>
                    ))}
                  </span>
                </div>
              )}

              {items.length === 0 ? (
                <p className="card p-6 text-base" style={{ color: 'var(--ink-2)' }}>Cuando haya una cuenta nueva la verás aquí.</p>
              ) : (
                <div className={`space-y-4 lg:space-y-0 lg:grid lg:gap-6 ${pending.length ? 'lg:grid-cols-2' : ''}`}
                  {...(pending.length ? dropTarget(start) : {})}>
                  <Hero today={data.today} rent={rent} done={done} total={items.length} pending={pending.length}
                    onUpload={() => (pending.length > 1 ? setMany(true) : setSelected(pending[0].id))} />

                    {pending.length > 0 && <DropZone onFiles={start} />}
                    <section aria-labelledby="sec-mes" className="lg:col-span-full">
                      <h2 id="sec-mes" className="text-sm font-bold mb-2 px-1" style={{ color: 'var(--ink)' }}>
                        {capital(monthName(current))} {current.slice(0, 4)}
                      </h2>
                      {/* Celular: una lista. Computador: una tarjeta por cuenta. */}
                      <ul className="card px-4 py-2 lg:!bg-transparent lg:!border-0 lg:!shadow-none lg:!p-0 lg:grid lg:grid-cols-2 xl:grid-cols-4 lg:gap-4">
                        {items.map(i => <Row key={i.id} item={i} today={data.today} onOpen={() => open(i.id)} />)}
                      </ul>
                    </section>
                </div>
              )}
            </>
          )}
        </main>

        <footer className="pt-6 text-center text-xs" style={{ color: 'var(--ink-2)' }}>
          Sin crear cuenta ni pedir la clave de tu banco. Este enlace es personal: no lo compartas.
        </footer>
      </div>
    </div>
  )
}

/** Solo en computador: ahí lo natural es arrastrar los archivos. */
function DropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  return (
    <label className="hidden lg:flex flex-col items-center justify-center gap-1 px-6 py-8 rounded-3xl cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2"
      style={{ background: 'var(--primary-soft)', border: '1.5px dashed var(--primary-text)' }}>
      <Paperclip className="w-7 h-7 mb-1" style={{ color: 'var(--primary-text)' }} aria-hidden />
      <span className="text-lg font-bold" style={{ color: 'var(--primary-text)' }}>Arrastra aquí tus comprobantes</span>
      <span className="text-sm" style={{ color: 'var(--ink-2)' }}>o haz clic para elegirlos. Puedes soltar varios juntos: foto, captura o PDF.</span>
      <input type="file" accept="image/*,application/pdf" multiple className="sr-only"
        onChange={e => { if (e.target.files?.length) onFiles(Array.from(e.target.files)); e.target.value = '' }} />
    </label>
  )
}

function Hero({ today, rent, done, total, pending, onUpload }: {
  today: string; rent: TenantItem | null; done: number; total: number; pending: number; onUpload: () => void
}) {
  const month = monthName(today.slice(0, 7))
  const allSent = done === total
  const rentLine = !rent ? ''
    : rent.state === 'incompleto' ? `Faltan ${formatCLP(rent.missing)} para completarlo`
    : rent.state === 'por_confirmar' ? 'Enviado · por confirmar'
    : rent.state === 'confirmado' ? 'Confirmado'
    : rent.state === 'pedir_nuevo' ? 'Necesitamos que lo envíes de nuevo'
    : `${rent.dueDate < today ? 'Era para' : 'Para'} el ${shortDay(rent.dueDate)}`
  const big = allSent ? 'Todo enviado' : rent && rent.amount !== null ? formatCLP(rent.amount) : capital(month)
  return (
    <section className="hero-gradient rounded-3xl text-white px-5 py-5 lg:px-8 lg:py-7 lp-hero-in" style={cardShadow}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium">{allSent ? capital(month) : rent ? `Arriendo de ${monthName(rent.month)}` : 'Tus comprobantes'}</p>
          <h1 className="font-display text-4xl lg:text-5xl font-extrabold leading-tight tabular-nums text-white">{big}</h1>
          <p className="text-sm">{allSent ? 'Gracias, no tienes que hacer nada más.' : rentLine}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-medium">Enviados</p>
          <p className="font-display text-xl lg:text-2xl font-extrabold tabular-nums whitespace-nowrap">{done} de {total}</p>
        </div>
      </div>
      <div className="h-2 rounded-full overflow-hidden mt-4" style={{ background: 'rgba(255,255,255,0.22)' }} aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${(done / total) * 100}%`, background: 'var(--gold-on-brand)' }} />
      </div>
      {pending > 0 && (
        <button onClick={onUpload} className={`w-full lg:hidden min-h-[52px] mt-4 rounded-2xl text-base font-bold transition-transform active:scale-[.98] ${focusRing}`}
          style={{ background: '#FFFFFF', color: '#1B4FB0' }}>
          {pending > 1 ? 'Subir comprobantes' : 'Subir comprobante'}
        </button>
      )}
    </section>
  )
}

function Row({ item, today, onOpen }: { item: TenantItem; today: string; onOpen: () => void }) {
  const done = isDone(item)
  const { icon: Icon, color } = KIND_STYLE[item.kind] ?? { icon: ReceiptText, color: '#4D93FF' }
  const name = item.month === today.slice(0, 7) ? item.label : title(item)
  const tone = item.state === 'recibido' || item.state === 'confirmado' ? 'var(--mint-ink)'
    : item.state === 'por_confirmar' || item.state === 'incompleto' || item.state === 'pedir_nuevo' ? 'var(--gold-ink)' : 'var(--ink-2)'
  const body = (
    <>
      <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))`, color }}>
        <Icon className="w-[18px] h-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 lg:basis-[calc(100%-3.25rem)]">
        <span className="block text-sm font-bold" style={{ color: 'var(--ink)' }}>{name}</span>
        <span className="block text-xs" style={{ color: tone }}>{rowNote(item, today)}</span>
      </span>
      {!done && (
        <span className="px-3 py-2 rounded-xl text-xs font-bold shrink-0 lg:order-last lg:ml-auto" style={{ background: 'var(--surface-2)', color: 'var(--ink)' }}>Subir</span>
      )}
      {done && item.state !== 'confirmado' && <ChevronRight className="w-4 h-4 shrink-0 lg:order-last lg:ml-auto" style={{ color: 'var(--ink-3)' }} aria-hidden />}
      <span className="min-w-[4.75rem] text-right text-sm font-bold tabular-nums shrink-0 lg:text-left lg:text-xl lg:basis-auto lg:min-h-[2rem] lg:flex lg:items-center" style={{ color: 'var(--ink)' }}>
        {item.amount !== null ? formatCLP(item.amount) : ''}
      </span>
    </>
  )
  const box = 'w-full h-full flex items-center gap-3 py-3 min-h-[68px] text-left rounded-xl lg:card lg:p-4 lg:flex-wrap lg:content-between'
  return (
    <li>
      {item.state === 'confirmado' ? (
        <div className={box}>{body}</div>
      ) : (
        <button onClick={onOpen} className={`${box} transition-transform active:scale-[.99] ${focusRing}`}
          aria-label={`${title(item)}: ${rowNote(item, today)}. ${done ? 'Enviar otro comprobante' : 'Subir comprobante'}`}>
          {body}
        </button>
      )}
    </li>
  )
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

function UploadForm({ first, items, today, token, initial, onBack, onSent, onNotIssued }: {
  /** Archivos que ya venían soltados. */
  initial: File[]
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
      form.set('token', token)
      // Para leer va el original si cabe: recomprimir le quita nitidez a las cifras.
      const original = /^(image\/(jpeg|png)|application\/pdf)$/.test(file.type) && file.size <= MAX_FILE_BYTES
      form.set('file', original ? file : await shrinkImage(file), 'comprobante')
      ;({ kind, amount, paidOn } = (await post('/api/depto/classify', form)) as { kind: string | null; amount: number | null; paidOn: string | null })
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
        <button type="button" onClick={onBack} className={`flex items-center gap-1.5 text-sm font-bold min-h-[44px] -my-3 rounded-xl ${focusRing}`} style={{ color: 'var(--primary-text)' }}>
          <ArrowLeft className="w-4 h-4" aria-hidden /> Volver
        </button>
        {about && <p className="text-sm font-bold text-right" style={{ color: 'var(--ink)' }}>{title(about)}</p>}
      </div>

      <div>
        <h1 className="text-xl font-semibold" style={{ color: 'var(--ink)' }}>{about ? `Sube ${about.label.toLowerCase()}` : 'Sube tus comprobantes'}</h1>
        <p className="text-sm" style={{ color: 'var(--ink-2)' }}>
          {about ? 'Una foto, una captura o el PDF sirven.' : 'Elígelos todos juntos: los marcamos al leerlos.'}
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
            <h2 className="text-sm font-bold mb-1" style={{ color: 'var(--ink)' }}>Vas a enviar</h2>
            <Summary drafts={drafts} items={items} />
          </div>
          <button type="submit" disabled={busy || !complete} className={primaryButton}>
            {busy ? 'Enviando…' : drafts.length === 1 ? 'Enviar comprobante' : `Enviar ${drafts.length} comprobantes`}
          </button>
          {!complete && (
            <p className="text-xs text-center" style={{ color: 'var(--ink-2)' }}>{reading ? 'Espera un momento, lo estamos leyendo.' : 'Falta marcar de qué es cada uno o su monto.'}</p>
          )}
        </div>
      )}

      {first && first.kind !== 'rent' && first.state === 'falta' && drafts.length === 0 && (
        <button type="button" disabled={busy} className={`lg:order-4 w-full min-h-[44px] rounded-xl text-sm font-bold ${focusRing}`} style={{ color: 'var(--ink-2)' }}
          onClick={async () => {
            setBusy(true)
            try { await post('/api/depto/not-issued', { token, chargeId: first.id }); onNotIssued() }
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
