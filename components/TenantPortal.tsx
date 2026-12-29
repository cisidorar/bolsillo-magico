'use client'

// La página del arrendatario sigue la misma lógica que Estado en la app: una
// tarjeta azul con el arriendo del mes y una fila por cuenta. Sin alarmas de atraso.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ChevronRight, Paperclip, ReceiptText } from 'lucide-react'
import { Wordmark } from '@/components/site/SiteChrome'
import { formatCLP } from '@/lib/utils'
import type { TenantItem, TenantMonth } from '@/lib/tenant-portal'
import {
  UploadForm, capital, cardShadow, date, dropTarget, focusRing, isDone, monthName, post, primaryButton, rowDay, shortDay, title, type Sent, type UploadApi,
} from '@/components/property/ReceiptUpload'
import { KIND_STYLE } from '@/components/property/kind-style'

/** Pide algo de él ahora. "Avisaste que no llega" queda en espera. */
const isPending = (i: TenantItem) => !isDone(i) && i.state !== 'no_emitida'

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


interface PortalData {
  today: string
  items: TenantItem[]
  history: TenantMonth[]
  /** null = todavía no recibe correos. */
  emails: { remindersOff: boolean } | null
}

export default function TenantPortal() {
  const [token, setToken] = useState('')
  const [data, setData] = useState<PortalData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent | null>(null)
  /** Salió el correo de confirmación de lo recién enviado. */
  const [emailed, setEmailed] = useState(false)
  /** Subiendo varios a la vez, sin partir de una cuenta. */
  const [many, setMany] = useState(false)
  /** Archivos soltados en el inicio: la subida parte con ellos. */
  const [dropped, setDropped] = useState<File[]>([])

  const load = useCallback(async (key: string) => {
    try {
      const fresh = await post('/api/depto', { token: key }) as PortalData
      setData(fresh); setError(null)
      return fresh
    } catch (e) { setError((e as Error).message); return null }
  }, [])

  useEffect(() => {
    const read = async () => {
      // «#clave~water»: el botón de un correo abre directo esa cuenta.
      const [key, target] = window.location.hash.slice(1).split('~')
      setToken(key)
      if (!key) { setError('Abre esta página con el enlace que recibiste.'); return }
      const fresh = await load(key)
      const item = target && fresh?.items.find(i => i.kind === target && isPending(i))
      if (item) setSelected(item.id)
      else if (target === 'correos') document.getElementById('correos')?.scrollIntoView()
    }
    void read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [load])

  // Cada pantalla parte desde arriba.
  useEffect(() => { window.scrollTo(0, 0) }, [selected, many, sent])

  const api = useMemo<UploadApi>(() => {
    const withToken = (url: string) => (form: FormData) => { form.set('token', token); return post(url, form) }
    return { classify: withToken('/api/depto/classify'), upload: withToken('/api/depto/upload') }
  }, [token])

  const items = data?.items ?? []
  const item = items.find(i => i.id === selected) ?? null
  const pending = items.filter(isPending)
  const uploading = many || !!item
  const close = () => { setSelected(null); setMany(false); setDropped([]) }
  const open = (id: string) => { setSent(null); setSelected(id); setDropped([]) }
  const start = (files: File[]) => { setSent(null); setDropped(files); setMany(true) }
  const months = Array.from(new Set(items.map(i => i.month)))

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      {/* En computador se usa el ancho; en celular es una sola columna. */}
      <div className="w-full max-w-2xl lg:max-w-6xl mx-auto px-4 sm:px-6 pb-10">
        <header className="h-[72px] flex items-center"><Wordmark /></header>

        <main className="space-y-4 lg:pt-4">
          {error && (
            <div className="card p-6" style={cardShadow} role="alert">
              <h1 className="text-xl font-semibold mb-2" style={{ color: 'var(--ink)' }}>{token ? 'No pudimos abrir tu página.' : 'Abre esta página con tu enlace.'}</h1>
              <p className="text-base leading-relaxed max-w-[60ch]" style={{ color: 'var(--ink)' }}>
                {token ? error : 'Aquí se envían los comprobantes del arriendo, sin crear una cuenta. Busca el enlace en tu correo o pídeselo a quien te arrienda.'}
              </p>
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
              key={item?.id ?? 'varios'} first={item} items={items} today={data.today} api={api} initial={dropped}
              onBack={close}
              onSent={async (summary, complete) => {
                // El correo no hace esperar: si falla, lo recibido ya quedó guardado.
                setEmailed(false)
                void post('/api/depto/done', { token }).then(r => setEmailed(!!r.emailed)).catch(() => {})
                await load(token)
                if (complete) { close(); setSent(summary) }
              }}
              onNotIssued={async id => { await post('/api/depto/not-issued', { token, chargeId: id }); await load(token); close() }}
            />
          )}

          {data && !error && !uploading && (
            <>
              {sent && <SentNotice sent={sent} emailed={emailed} left={pending.filter(i => i.month <= data.today.slice(0, 7)).length} />}

              {items.length === 0 ? (
                <p className="card p-6 text-base" style={{ color: 'var(--ink-2)' }}>Cuando haya una cuenta nueva la verás aquí.</p>
              ) : (
                <div className="space-y-6" {...(pending.length ? dropTarget(start) : {})}>
                  <div className={pending.length ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6' : ''}>
                    <Hero today={data.today} items={items}
                      onUpload={() => (pending.length > 1 ? setMany(true) : setSelected(pending[0].id))} />
                    {pending.length > 0 && <DropZone onFiles={start} />}
                  </div>

                  {months.map(m => (
                    <section key={m} aria-labelledby={`mes-${m}`}>
                      <h2 id={`mes-${m}`} className="text-base font-bold mb-2 px-1" style={{ color: 'var(--ink)', fontFamily: 'inherit' }}>
                        {capital(monthName(m))} {m.slice(0, 4)}
                      </h2>
                      {/* Celular: una lista. Computador: una tarjeta por cuenta. */}
                      <ul className="card px-4 py-1 lg:!bg-transparent lg:!border-0 lg:!shadow-none lg:!p-0 lg:grid lg:grid-cols-2 lg:gap-4">
                        {items.filter(i => i.month === m).map(i => <Row key={i.id} item={i} today={data.today} onOpen={() => open(i.id)} />)}
                      </ul>
                    </section>
                  ))}
                </div>
              )}

              {data.history.length > 0 && <History months={data.history} />}
            </>
          )}
        </main>

        {error && <p className="pt-4"><About /></p>}
        {data && !error && !uploading && (
          <footer className="pt-8 space-y-1 text-center text-sm" style={{ color: 'var(--ink-2)' }}>
            <p>Tus comprobantes los ve solo quien te arrienda. Este enlace es personal: no lo compartas.</p>
            {data.emails && <Reminders off={data.emails.remindersOff} token={token} onChange={() => load(token)} />}
            <p><About /></p>
          </footer>
        )}
      </div>
    </div>
  )
}

/** En otra pestaña: su página privada queda abierta. */
function About() {
  return (
    <a href="/?landing=1#arriendo" target="_blank" rel="noopener noreferrer"
      className={`min-h-[44px] inline-flex items-center px-1 text-sm font-bold rounded-lg ${focusRing}`} style={{ color: 'var(--primary-text)' }}>
      ¿Qué es Bolsillo Mágico?
    </a>
  )
}

function SentNotice({ sent, emailed, left }: { sent: Sent; emailed: boolean; left: number }) {
  return (
    <div className="card p-4 flex items-start gap-3 lp-pop" role="status">
      <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
        style={{ background: 'color-mix(in srgb, var(--mint) 18%, var(--surface))' }}>
        <Check className="w-5 h-5" strokeWidth={2.5} style={{ color: 'var(--mint-ink)' }} aria-hidden />
      </span>
      <span className="min-w-0 text-sm" style={{ color: 'var(--ink-2)' }}>
        <span className="block text-base font-bold" style={{ color: 'var(--ink)' }}>
          {sent.lines.length > 1 ? `Recibimos tus ${sent.lines.length} comprobantes` : 'Recibimos tu comprobante'}
        </span>
        {sent.lines.map(l => (
          <span key={l.label} className="block">{l.label} · {formatCLP(l.amount)} · pagado el {shortDay(l.paidOn)}</span>
        ))}
        {emailed && <span className="block mt-1">Te enviamos una copia por correo.</span>}
        {left > 0 && <span className="block mt-1">{left === 1 ? 'Te queda uno por enviar.' : `Te quedan ${left} por enviar.`}</span>}
      </span>
    </div>
  )
}

/** Los recordatorios se pueden apagar; las confirmaciones de lo que envía, no. */
function Reminders({ off, token, onChange }: { off: boolean; token: string; onChange: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  return (
    <p id="correos">
      {off ? 'No recibes recordatorios por correo.' : 'Te recordamos por correo si falta algo.'}{' '}
      <button disabled={busy} className={`min-h-[44px] px-1 font-bold rounded-lg disabled:opacity-50 ${focusRing}`} style={{ color: 'var(--primary-text)' }}
        onClick={async () => {
          setBusy(true); setFailed(false)
          try { await post('/api/depto/reminders', { token, off: !off }); await onChange() } catch { setFailed(true) }
          setBusy(false)
        }}>
        {off ? 'Volver a recibirlos' : 'Dejar de recibirlos'}
      </button>
      {failed && <span className="block" role="alert" style={{ color: 'var(--coral-ink)' }}>No se pudo guardar. Intenta otra vez.</span>}
    </p>
  )
}

/** Lo ya enviado en meses anteriores: su respaldo. */
function History({ months }: { months: TenantMonth[] }) {
  return (
    <section aria-labelledby="sec-antes" className="pt-2">
      <h2 id="sec-antes" className="text-base font-bold mb-2 px-1" style={{ color: 'var(--ink)', fontFamily: 'inherit' }}>Meses anteriores</h2>
      <ul className="card px-4 py-1">
        {months.map(m => {
          const complete = m.sent === m.total
          return (
            <li key={m.month} className="flex items-center justify-between gap-3 min-h-[48px] text-sm">
              <span className="font-bold" style={{ color: 'var(--ink)' }}>{capital(monthName(m.month))} {m.month.slice(0, 4)}</span>
              <span className="inline-flex items-center gap-1.5" style={{ color: complete ? 'var(--mint-ink)' : 'var(--ink-2)' }}>
                {complete && <Check className="w-4 h-4" strokeWidth={2.5} aria-hidden />}
                {complete ? 'Completo' : `${m.sent} de ${m.total} enviados`}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Solo en computador: ahí lo natural es arrastrar los archivos. */
function DropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  return (
    <label className="hidden lg:flex flex-col items-center justify-center gap-1 px-6 py-6 rounded-3xl cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2"
      style={{ background: 'var(--primary-soft)', border: '1.5px dashed var(--primary-text)' }}>
      <Paperclip className="w-7 h-7 mb-1" style={{ color: 'var(--primary-text)' }} aria-hidden />
      <span className="text-lg font-bold" style={{ color: 'var(--primary-text)' }}>Arrastra aquí tus comprobantes</span>
      <span className="text-sm" style={{ color: 'var(--ink-2)' }}>o haz clic para elegirlos. Varios juntos: foto, captura o PDF.</span>
      <input type="file" accept="image/*,application/pdf" multiple className="sr-only"
        onChange={e => { if (e.target.files?.length) onFiles(Array.from(e.target.files)); e.target.value = '' }} />
    </label>
  )
}

/**
 * Responde «¿qué me toca ahora?»: el arriendo que falta más antiguo; si no falta
 * ninguno, las cuentas del mes; si no falta nada, que ya está.
 */
function Hero({ today, items, onUpload }: { today: string; items: TenantItem[]; onUpload: () => void }) {
  const current = today.slice(0, 7)
  const all = items.filter(isPending)
  // Lo de este mes va antes que el arriendo siguiente.
  const now = all.filter(i => i.month <= current)
  const pending = now.length ? now : all
  const waiting = items.filter(i => i.state === 'no_emitida')
  const rent = pending.find(i => i.kind === 'rent') ?? null
  // El avance es del mes que se está cerrando; el arriendo siguiente no lo baja.
  const due = items.filter(i => i.month <= current)
  const count = due.length ? due : items
  const done = count.filter(isDone).length

  const [top, big, note] = rent
    ? [`Arriendo de ${monthName(rent.month)}`,
       formatCLP(rent.state === 'incompleto' ? rent.missing : rent.amount ?? 0),
       rent.state === 'incompleto' ? 'es lo que falta para completarlo'
         : rent.state === 'pedir_nuevo' ? 'Necesitamos que lo envíes de nuevo'
         : rent.dueDate === today ? 'Vence hoy'
         : `${rent.dueDate < today ? 'Era para' : 'Para'} el ${shortDay(rent.dueDate)}`]
    : pending.length
      ? [capital(monthName(pending[0].month)), pending.length === 1 ? 'Falta 1 cuenta' : `Faltan ${pending.length} cuentas`,
         pending.map(i => i.label).join(', ')]
      : waiting.length
        ? [capital(monthName(current)), 'Vas al día', `Cuando te llegue, envía ${waiting.map(i => i.label.toLowerCase()).join(' y ')}.`]
        : [capital(monthName(current)), 'Todo enviado', 'Gracias, no tienes que hacer nada más.']

  return (
    <section className="hero-gradient rounded-3xl text-white px-5 py-5 lg:px-8 lg:py-7 lp-hero-in" style={cardShadow}>
      <p className="text-sm font-medium">{top}</p>
      <h1 className="font-display text-[2.75rem] lg:text-6xl font-extrabold leading-tight tabular-nums text-white">{big}</h1>
      <p className="text-base">{note}</p>
      <div className="flex gap-1.5 mt-5" aria-hidden>
        {count.map((i, n) => (
          <span key={i.id} className="h-2 flex-1 rounded-full" style={{ background: n < done ? 'var(--gold-on-brand)' : 'rgba(255,255,255,0.24)' }} />
        ))}
      </div>
      <p className="text-sm mt-2">{done} de {count.length} comprobantes de {monthName(due.length ? current : items[0].month)}</p>
      {all.length > 0 && (
        <button onClick={onUpload} className={`w-full lg:hidden min-h-[52px] mt-4 rounded-2xl text-base font-bold transition-transform active:scale-[.98] ${focusRing}`}
          style={{ background: '#FFFFFF', color: '#1B4FB0' }}>
          {all.length > 1 ? 'Subir comprobantes' : 'Subir comprobante'}
        </button>
      )}
    </section>
  )
}

function Row({ item, today, onOpen }: { item: TenantItem; today: string; onOpen: () => void }) {
  const done = isDone(item)
  const { icon: Icon, color } = KIND_STYLE[item.kind] ?? { icon: ReceiptText, color: '#4D93FF' }
  const tone = item.state === 'recibido' || item.state === 'confirmado' ? 'var(--mint-ink)'
    : item.state === 'por_confirmar' || item.state === 'incompleto' || item.state === 'pedir_nuevo' ? 'var(--gold-ink)' : 'var(--ink-2)'
  const body = (
    <>
      <span className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `color-mix(in srgb, ${color} 18%, var(--surface))`, color }}>
        <Icon className="w-5 h-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold" style={{ color: 'var(--ink)' }}>{item.label}</span>
        {/* El monto va con el nombre: al lado derecho queda una sola cosa. */}
        {!done && item.amount !== null && (
          <span className="block text-sm font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>{formatCLP(item.amount)}</span>
        )}
        <span className="block text-sm" style={{ color: tone }}>{rowNote(item, today)}</span>
      </span>
      {done ? (
        <span className="flex items-center gap-1 text-base font-bold tabular-nums shrink-0" style={{ color: 'var(--ink)' }}>
          {item.amount !== null ? formatCLP(item.amount) : ''}
          {item.state !== 'confirmado' && <ChevronRight className="w-4 h-4" style={{ color: 'var(--ink-3)' }} aria-hidden />}
        </span>
      ) : (
        <span className="px-4 min-h-[40px] inline-flex items-center rounded-xl text-sm font-bold shrink-0"
          style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>Subir</span>
      )}
    </>
  )
  const box = 'w-full h-full flex items-center gap-3 py-3 min-h-[72px] text-left rounded-xl lg:card lg:p-4'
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
