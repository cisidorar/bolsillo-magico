'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Paperclip, ArrowLeft } from 'lucide-react'
import { formatCLP } from '@/lib/utils'
import { MAX_FILE_BYTES } from '@/lib/tenant-file'
import type { TenantItem } from '@/lib/tenant-portal'

const monthName = (m: string) => new Date(m + '-01T12:00:00').toLocaleDateString('es-CL', { month: 'long' })
const shortDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })

/** Qué se le dice de cada cuenta. Gold = falta algo tuyo; mint = listo. */
export function tenantStatus(i: TenantItem): { text: string; tone: 'ok' | 'todo' | 'neutral' } {
  switch (i.state) {
    case 'confirmado':    return { text: 'Confirmado', tone: 'ok' }
    case 'recibido':
    case 'por_confirmar': return { text: 'Recibido', tone: 'ok' }
    case 'incompleto':    return { text: `Faltan ${formatCLP(i.missing)}`, tone: 'todo' }
    case 'pedir_nuevo':   return { text: 'Envíalo de nuevo', tone: 'todo' }
    case 'no_emitida':    return { text: 'Avisaste que no llega', tone: 'neutral' }
    default:              return i.overdue ? { text: 'Atrasado', tone: 'todo' } : { text: 'Pendiente', tone: 'neutral' }
  }
}

const TONE = {
  ok:      { background: 'color-mix(in srgb, var(--mint) 16%, var(--surface))', color: 'var(--mint-ink)' },
  todo:    { background: 'color-mix(in srgb, var(--gold) 18%, var(--surface))', color: 'var(--gold-ink)' },
  neutral: { background: 'var(--surface-2)', color: 'var(--ink-3)' },
}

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

export default function TenantPortal() {
  const [token, setToken] = useState('')
  const [data, setData] = useState<{ today: string; items: TenantItem[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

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

  const item = data?.items.find(i => i.id === selected) ?? null

  return (
    <main className="min-h-screen px-4 py-8" style={{ background: 'var(--bg)' }}>
      <div className="max-w-md mx-auto space-y-4">
        <h1 className="font-display text-2xl font-semibold" style={{ color: 'var(--ink)' }}>Tus comprobantes</h1>

        {error && <p className="card p-4 text-sm" role="alert" style={{ color: 'var(--ink)' }}>{error}</p>}
        {!data && !error && <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--primary)' }} aria-label="Cargando" />}

        {data && item && (
          <UploadForm
            key={item.id} item={item} items={data.items} today={data.today} token={token}
            onBack={() => setSelected(null)}
            onDone={async () => { setSelected(null); setSent(true); await load(token) }}
            onNotIssued={async () => { setSelected(null); await load(token) }}
          />
        )}

        {data && !item && (
          <>
            {sent && (
              <p className="flex items-center gap-2 text-sm font-bold rounded-2xl p-4" role="status" style={TONE.ok}>
                <Check className="w-4 h-4" /> Recibido. Gracias.
              </p>
            )}
            {data.items.length === 0 && <p className="card p-4 text-sm" style={{ color: 'var(--ink-2)' }}>No tienes nada pendiente.</p>}
            {data.items.map(i => {
              const status = tenantStatus(i)
              return (
                <section key={i.id} className="card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold" style={{ color: 'var(--ink)' }}>
                      {i.label} de {monthName(i.month)}
                    </p>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full" style={TONE[status.tone]}>{status.text}</span>
                  </div>
                  <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--ink-3)' }}>
                    {i.amount !== null ? `${formatCLP(i.amount)} · ` : ''}vence el {shortDay(i.dueDate)}
                  </p>
                  {i.reason && <p className="text-sm mt-2" style={{ color: 'var(--ink-2)' }}>«{i.reason}»</p>}
                  {i.state !== 'confirmado' && (
                    <button onClick={() => { setSelected(i.id); setSent(false) }}
                      className="w-full min-h-[44px] rounded-xl text-sm font-bold mt-3"
                      style={status.tone === 'ok'
                        ? { background: 'var(--surface-2)', color: 'var(--ink-2)' }
                        : { background: 'var(--primary)', color: 'var(--primary-ink)' }}>
                      {status.tone === 'ok' ? 'Enviar otro' : 'Subir comprobante'}
                    </button>
                  )}
                </section>
              )
            })}
            <p className="text-xs" style={{ color: 'var(--ink-3)' }}>
              Paga como siempre; aquí solo se envía el comprobante. Este enlace es personal: no lo compartas.
            </p>
          </>
        )}
      </div>
    </main>
  )
}

function UploadForm({ item, items, today, token, onBack, onDone, onNotIssued }: {
  item: TenantItem; items: TenantItem[]; today: string; token: string
  onBack: () => void; onDone: () => void; onNotIssued: () => void
}) {
  const suggested = (i: TenantItem) => String(i.state === 'incompleto' ? i.missing : i.amount ?? '')
  const [file, setFile] = useState<File | null>(null)
  const [amounts, setAmounts] = useState<Record<string, string>>({ [item.id]: suggested(item) })
  const [paidOn, setPaidOn] = useState(today)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const others = items.filter(i => i.id !== item.id && i.state !== 'confirmado' && i.state !== 'recibido' && i.state !== 'por_confirmar')
  const chosen = items.filter(i => i.id in amounts)
  const complete = !!file && chosen.every(i => Number(amounts[i.id]) > 0)

  async function run(action: () => Promise<unknown>, done: () => void) {
    setBusy(true); setError(null)
    try { await action(); done() }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const send = () => run(async () => {
    let upload: Blob
    try { upload = await shrinkImage(file!) }
    catch { throw new Error('No se pudo leer la foto. Prueba con una captura de pantalla o un PDF.') }
    if (upload.size > MAX_FILE_BYTES) throw new Error('El archivo pesa más de 4 MB')
    const form = new FormData()
    form.set('token', token)
    form.set('file', upload, 'comprobante')
    form.set('paidOn', paidOn)
    form.set('entries', JSON.stringify(chosen.map(i => ({ chargeId: i.id, amount: Number(amounts[i.id]) }))))
    await post('/api/depto/upload', form)
  }, onDone)

  const field = 'w-full min-h-[44px] px-3 rounded-xl text-base outline-none'
  const fieldStyle = { background: 'var(--surface-2)', color: 'var(--ink)', border: '1px solid var(--border)' }

  return (
    <form className="card p-4 space-y-4" onSubmit={e => { e.preventDefault(); void send() }}>
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm min-h-[44px] -my-2" style={{ color: 'var(--ink-3)' }}>
        <ArrowLeft className="w-4 h-4" /> Volver
      </button>
      <h2 className="text-base font-bold" style={{ color: 'var(--ink)' }}>{item.label} de {monthName(item.month)}</h2>

      <label className="flex items-center gap-2 min-h-[56px] px-4 rounded-xl cursor-pointer text-sm font-semibold"
        style={{ ...fieldStyle, borderStyle: 'dashed' }}>
        <Paperclip className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--primary)' }} />
        <span className="truncate">{file ? file.name : 'Adjuntar foto, captura o PDF'}</span>
        <input type="file" accept="image/*,application/pdf" className="sr-only"
          onChange={e => { setFile(e.target.files?.[0] ?? null); setError(null) }} />
      </label>

      {chosen.map(i => (
        <label key={i.id} className="block text-xs" style={{ color: 'var(--ink-3)' }}>
          Monto pagado{chosen.length > 1 ? ` · ${i.label}` : ''}
          <input inputMode="numeric" className={field + ' mt-1 tabular-nums'} style={fieldStyle}
            value={amounts[i.id] ? formatCLP(Number(amounts[i.id])) : ''}
            onChange={e => setAmounts(a => ({ ...a, [i.id]: e.target.value.replace(/\D/g, '').slice(0, 8) }))} />
        </label>
      ))}

      <label className="block text-xs" style={{ color: 'var(--ink-3)' }}>
        Fecha del pago
        <input type="date" max={today} value={paidOn} onChange={e => setPaidOn(e.target.value)} className={field + ' mt-1'} style={fieldStyle} />
      </label>

      {others.length > 0 && (
        <fieldset>
          <legend className="text-xs mb-1" style={{ color: 'var(--ink-3)' }}>¿El mismo archivo incluye otra cuenta?</legend>
          {others.map(i => (
            <label key={i.id} className="flex items-center gap-2 min-h-[44px] text-sm" style={{ color: 'var(--ink)' }}>
              <input type="checkbox" checked={i.id in amounts}
                onChange={e => setAmounts(a => {
                  const next = { ...a }
                  if (e.target.checked) next[i.id] = suggested(i)
                  else delete next[i.id]
                  return next
                })} />
              {i.label} de {monthName(i.month)}
            </label>
          ))}
        </fieldset>
      )}

      {error && <p className="text-sm font-semibold" role="alert" style={{ color: 'var(--coral-ink)' }}>{error}</p>}

      <button type="submit" disabled={busy || !complete}
        className="w-full min-h-[48px] rounded-xl text-sm font-bold disabled:opacity-50"
        style={{ background: 'var(--primary)', color: 'var(--primary-ink)' }}>
        {busy ? 'Enviando…' : 'Enviar comprobante'}
      </button>

      {item.kind !== 'rent' && item.state === 'falta' && (
        <button type="button" disabled={busy} className="w-full min-h-[44px] text-sm" style={{ color: 'var(--ink-3)' }}
          onClick={() => run(() => post('/api/depto/not-issued', { token, chargeId: item.id }), onNotIssued)}>
          Aún no me llega esta cuenta
        </button>
      )}
    </form>
  )
}
