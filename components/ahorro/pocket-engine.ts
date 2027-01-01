import { pocketLevel } from '@/lib/pocket-level'

// ── Motor del bolsillo ──────────────────────────────────────────────────────
// Un canvas del tamaño de la tarjeta: el bolsillo se dibuja donde está su caja
// y las monedas y estrellas vuelan por toda la tarjeta. La superficie es una
// fila de resortes vecinos, así que una moneda o un dedo levantan olas reales.
// Abajo van los depósitos (color pleno) y encima las cuentas (tono suave).

export interface PocketState {
  deposits: number            // fracción de la meta, 0..1
  accounts: number
  ghost: number | null        // dónde quedaría con el monto que se está escribiendo
  color: string
  bubbles: boolean            // los depósitos ganaron interés hoy
}
interface Coin { x: number; y: number; vy: number; spin: number; wait: number; r: number; wet: number; share: number }
interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; rot: number; star: boolean; color: string }
interface Bubble { x: number; y: number; r: number; vy: number; phase: number }

const COLS = 56
const GOLD = '#FFC23C', GOLD_EDGE = '#E09A12'

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4 - Math.PI / 2
    const d = i % 2 === 0 ? r : r * 0.31
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  ctx.closePath()
}

export class PocketEngine {
  private ctx: CanvasRenderingContext2D
  private h = new Float32Array(COLS)
  private v = new Float32Array(COLS)
  private coins: Coin[] = []
  private bits: Bit[] = []
  private bubbles: Bubble[] = []
  private dep = 0; private acc = 0        // lo que se ve
  private tDep = 0; private tAcc = 0      // hacia dónde va
  private fDep = 0; private fAcc = 0      // de dónde partió la última lluvia de monedas
  private s: PocketState
  private cx = 0; private top = 0; private R = 0; private W = 0; private H = 0
  private raf = 0; private last = 0; private time = 0
  private starKick = 0
  private ink = '#5B6B82'; private font = 'sans-serif'

  constructor(private canvas: HTMLCanvasElement, private box: HTMLElement, s: PocketState, private still: boolean, private compact = false) {
    this.ctx = canvas.getContext('2d')!
    this.s = s
    if (still) this.jump()
  }

  /** Mide la tarjeta y la caja del bolsillo, y relee los colores del tema. */
  measure() {
    const a = this.canvas.getBoundingClientRect(), b = this.box.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.W = a.width; this.H = a.height
    const w = Math.round(a.width * dpr), h = Math.round(a.height * dpr)
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.cx = b.left - a.left + b.width / 2
    this.top = b.top - a.top
    this.R = b.width / 2
    const css = getComputedStyle(this.box)
    this.ink = css.getPropertyValue('--ink-2').trim() || this.ink
    this.font = css.fontFamily
    this.draw()
  }

  private get scale() { return this.compact ? 0.55 : 1 }

  private jump() { this.dep = this.tDep = this.s.deposits; this.acc = this.tAcc = this.s.accounts }

  /** Cambia el estado. Con `coins`, el nivel sube a medida que cada moneda entra. */
  set(s: PocketState, coins = 0) {
    const moved = s.deposits !== this.s.deposits || s.accounts !== this.s.accounts
    this.s = s
    if (this.still) { this.jump(); this.draw(); return }
    if (coins > 0) { this.drop(coins); return }
    if (moved) { this.coins = []; this.tDep = s.deposits; this.tAcc = s.accounts; this.stir(0.5, 2.2) }
  }

  drop(n: number) {
    if (this.still) return
    this.coins = this.coins.filter(c => c.wet > 0)
    this.fDep = this.tDep; this.fAcc = this.tAcc
    for (let i = 0; i < n; i++) {
      this.coins.push({
        x: this.cx + (Math.random() - 0.5) * this.R * 1.1, y: -14, vy: 60 + Math.random() * 80,
        spin: Math.random() * 6, wait: i * Math.min(0.085, 1.1 / n), r: (7 + Math.random() * 3) * this.scale, wet: 0, share: (i + 1) / n,
      })
    }
  }

  /** Estrellas que salen del bolsillo al cruzar un cuarto de la meta. */
  celebrate(big: boolean) {
    if (this.still) return
    this.starKick = 1
    const n = Math.round((big ? 90 : 34) * this.scale)
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * (big ? 2.3 : 1.5)
      const p = ((big ? 300 : 230) + Math.random() * (big ? 420 : 200)) * this.scale
      this.bits.push({
        x: this.cx + (Math.random() - 0.5) * this.R, y: this.top, vx: Math.cos(a) * p, vy: Math.sin(a) * p,
        life: 0, max: 1.3 + Math.random() * 0.9, r: (4 + Math.random() * 7) * this.scale, rot: Math.random() * 3, star: true,
        color: i % 3 === 0 ? this.s.color : GOLD,
      })
    }
    for (let i = 0; i < 5; i++) this.stir(i / 4, big ? 9 : 5)
  }

  /** Empuja la superficie. `at` va de 0 (izquierda) a 1 (derecha). */
  stir(at: number, force: number) {
    const c = Math.round(Math.max(0, Math.min(1, at)) * (COLS - 1))
    for (let i = -3; i <= 3; i++) if (this.v[c + i] !== undefined) this.v[c + i] += force * (this.compact ? 7 : 26) * (1 - Math.abs(i) / 4)
  }

  /** Dedo o mouse sobre el bolsillo, en coordenadas de la ventana. */
  touch(clientX: number, speed: number, press: boolean) {
    if (this.still) return
    const b = this.box.getBoundingClientRect()
    const at = (clientX - b.left) / b.width
    this.stir(at, press ? 7 : Math.max(-2.4, Math.min(2.4, speed * 0.12)))
    if (press && this.dep + this.acc > 0) this.splash(b.left - this.canvas.getBoundingClientRect().left + at * b.width, 9)
  }

  private surface() { return this.top + this.R * (1 - pocketLevel(this.dep + this.acc)) }

  private splash(x: number, n: number) {
    const y = this.surface()
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5, p = 90 + Math.random() * 170
      this.bits.push({ x, y, vx: Math.cos(a) * p, vy: Math.sin(a) * p, life: 0, max: 0.7, r: 1.5 + Math.random() * 2.5, rot: 0, star: false, color: this.s.color })
    }
  }

  start() {
    if (this.still || this.raf) return
    this.last = performance.now()
    const loop = (t: number) => {
      const dt = Math.min(0.033, (t - this.last) / 1000); this.last = t
      this.step(dt); this.draw()
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0 }

  private step(dt: number) {
    this.time += dt
    const k = 1 - Math.exp(-dt * 4.5)
    this.dep += (this.tDep - this.dep) * k
    this.acc += (this.tAcc - this.acc) * k
    this.starKick *= Math.exp(-dt * 1.6)

    for (let i = 0; i < COLS; i++) {
      const l = this.h[Math.max(0, i - 1)], r = this.h[Math.min(COLS - 1, i + 1)]
      this.v[i] += ((l + r - 2 * this.h[i]) * 420 - this.h[i] * 26 - this.v[i] * 2.1) * dt
    }
    const cap = this.R * 0.16
    for (let i = 0; i < COLS; i++) this.h[i] = Math.max(-cap, Math.min(cap, this.h[i] + this.v[i] * dt))

    const sy = this.surface()
    for (const c of this.coins) {
      if (c.wait > 0) { c.wait -= dt; continue }
      c.spin += dt * (c.wet ? 3 : 9)
      if (c.wet) { c.wet += dt; c.vy *= Math.exp(-dt * 5); c.y += (c.vy + 26) * dt; continue }
      c.vy += 1150 * dt; c.y += c.vy * dt
      const dx = (c.x - this.cx) / this.R
      const floor = this.top + this.R * Math.sqrt(Math.max(0, 1 - dx * dx)) - c.r
      if (c.y >= Math.min(sy, floor)) {
        c.y = Math.min(sy, floor); c.wet = 0.001; c.vy *= 0.3
        this.stir((dx + 1) / 2, 4.5); this.splash(c.x, 5)
        // Cada moneda sube su parte; la última deja el nivel exacto
        this.tDep = this.fDep + (this.s.deposits - this.fDep) * c.share
        this.tAcc = this.fAcc + (this.s.accounts - this.fAcc) * c.share
      }
    }
    this.coins = this.coins.filter(c => c.wet < 0.8)

    for (const b of this.bits) { b.life += dt; b.vy += (b.star ? 560 : 820) * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += dt * 4 }
    this.bits = this.bits.filter(b => b.life < b.max)

    if (this.s.bubbles && this.dep > 0.02 && Math.random() < dt * 2.4) {
      const t = this.R * pocketLevel(this.dep), x = (Math.random() - 0.5) * this.R * 0.9
      this.bubbles.push({ x: this.cx + x, y: this.top + this.R - Math.min(6, t * 0.2) - (x * x) / (2 * this.R), r: 1.5 + Math.random() * 3, vy: 18 + Math.random() * 22, phase: Math.random() * 6 })
    }
    for (const b of this.bubbles) { b.y -= b.vy * dt; b.x += Math.sin(this.time * 3 + b.phase) * 8 * dt }
    this.bubbles = this.bubbles.filter(b => b.y > sy + b.r)
  }

  private wave(level: number, amp: number) {
    const { ctx, cx, R, top } = this
    const base = top + R * (1 - level)
    ctx.beginPath()
    for (let i = 0; i < COLS; i++) {
      const calm = this.still ? 0 : Math.sin(this.time * 1.7 + i * 0.22) * 0.8 + Math.sin(this.time * 1.1 - i * 0.13) * 0.6
      const y = base - (this.h[i] + calm) * amp
      const x = cx - R + (i / (COLS - 1)) * 2 * R
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y)
    }
  }
  private closeWave() {
    this.ctx.lineTo(this.cx + this.R, this.top + this.R); this.ctx.lineTo(this.cx - this.R, this.top + this.R); this.ctx.closePath()
  }

  private draw() {
    const { ctx, cx, top, R, s } = this
    if (!R) return
    ctx.clearRect(0, 0, this.W, this.H)

    // Estrella del logo: crece a medida que el bolsillo se llena
    const total = Math.min(1, this.dep + this.acc)
    const bob = this.still ? 0 : Math.sin(this.time * 1.6) * 3
    starPath(ctx, cx, top - 26 * this.scale + bob, (11 + total * 8 + this.starKick * 12) * this.scale, this.starKick * 3)
    ctx.fillStyle = GOLD; ctx.fill()

    for (const c of this.coins) if (!c.wet && c.wait <= 0) this.coin(c, 1)

    ctx.save()
    ctx.beginPath(); ctx.arc(cx, top, R, 0, Math.PI); ctx.closePath(); ctx.clip()
    const all = this.dep + this.acc
    // Líneas guía a la altura exacta de cada cuarto, encima del líquido
    const guides = () => {
      if (this.compact) return
      ctx.setLineDash([2, 7]); ctx.lineWidth = 1; ctx.strokeStyle = this.ink; ctx.globalAlpha = 0.35
      for (const q of [25, 50, 75]) {
        const y = top + R * (1 - q / 100)
        ctx.beginPath(); ctx.moveTo(cx - R, y); ctx.lineTo(cx + R, y); ctx.stroke()
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1
    }
    if (all > 0.0005) {
      this.wave(pocketLevel(all), 1); this.closeWave()
      ctx.globalAlpha = 0.45; ctx.fillStyle = s.color; ctx.fill(); ctx.globalAlpha = 1
      if (this.dep > 0.0005) {
        this.wave(pocketLevel(Math.min(1, this.dep)), this.acc > 0.0005 ? 0.45 : 1); this.closeWave()
        ctx.fillStyle = s.color; ctx.fill()
      }
      this.wave(pocketLevel(all), 1)
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.stroke()
    }
    guides()
    for (const c of this.coins) if (c.wet) this.coin(c, Math.max(0, 1 - c.wet / 0.8))
    ctx.fillStyle = 'rgba(255,255,255,.4)'
    for (const b of this.bubbles) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill() }

    if (s.ghost !== null) {
      const y = top + R * (1 - pocketLevel(s.ghost))
      ctx.fillStyle = s.color; ctx.globalAlpha = this.still ? 0.22 : 0.2 + Math.sin(this.time * 4) * 0.07
      ctx.fillRect(cx - R, y, 2 * R, Math.max(0, this.surface() - y)); ctx.globalAlpha = 1
      ctx.setLineDash([6, 6]); ctx.lineDashOffset = this.still ? 0 : -this.time * 22
      ctx.strokeStyle = s.color; ctx.lineWidth = 2.5
      ctx.beginPath(); ctx.moveTo(cx - R, y); ctx.lineTo(cx + R, y); ctx.stroke(); ctx.setLineDash([])
    }
    ctx.restore()

    // Cuartos de la meta, por fuera del borde
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
    for (const q of this.compact ? [] : [25, 50, 75]) {
      const d = 1 - pocketLevel(q / 100), x = cx + R * Math.sqrt(1 - d * d), y = top + R * d
      const on = all * 100 >= q - 0.01
      ctx.beginPath(); ctx.arc(x, y, on ? 5 : 3.5, 0, 7); ctx.fillStyle = on ? s.color : this.ink; ctx.fill()
      ctx.font = `${on ? 800 : 600} 11px ${this.font}`; ctx.fillStyle = this.ink
      ctx.fillText(`${q}%`, x + 10, y)
    }

    for (const b of this.bits) {
      ctx.globalAlpha = Math.min(1, (1 - b.life / b.max) * 2); ctx.fillStyle = b.color
      if (b.star) starPath(ctx, b.x, b.y, b.r, b.rot); else { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7) }
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  private coin(c: Coin, alpha: number) {
    const { ctx } = this
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(c.x, c.y); ctx.scale(Math.max(0.18, Math.abs(Math.cos(c.spin))), 1)
    ctx.beginPath(); ctx.arc(0, 0, c.r, 0, 7); ctx.fillStyle = GOLD_EDGE; ctx.fill()
    ctx.beginPath(); ctx.arc(0, 0, c.r * 0.76, 0, 7); ctx.fillStyle = GOLD; ctx.fill()
    ctx.restore()
  }
}
