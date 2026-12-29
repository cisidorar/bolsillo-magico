// Parser de liquidaciones de sueldo (PDF → texto → campos estructurados).
// Pedido de Cas (ago 2026): sube la liquidación en PDF cada mes y se registra
// sola. El usuario confirmó que su empleador siempre genera el mismo formato
// (mismo software de nómina), así que el parser apunta a labels exactos de
// ESE template. Como la extracción de texto de un PDF multi-columna puede
// reordenar el contenido (pdf.js extrae en el orden del content stream, no
// necesariamente fila por fila), cada campo se busca por su label en TODO el
// texto en vez de asumir una posición fija — tolera reordenamientos de
// columnas, pero no toleraría un layout completamente distinto (por eso el
// resultado siempre se muestra en un formulario editable antes de guardar).

export interface BreakdownLine {
  label: string
  amount: number
}

export interface ParsedPayslip {
  month: number | null
  year: number | null
  employerName: string | null
  employerRut: string | null
  employeeName: string | null
  employeeRut: string | null
  position: string | null
  contractType: string | null
  contractStart: string | null // YYYY-MM-DD
  daysWorked: number | null
  ufValue: number | null
  previsionLabel: string | null
  saludLabel: string | null
  haberesImponibles: BreakdownLine[]
  haberesNoImponibles: BreakdownLine[]
  descuentosLegales: BreakdownLine[]
  otrosDescuentos: BreakdownLine[]
  totalHaberes: number | null
  totalDescuentos: number | null
  liquido: number | null
}

const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

/** "2.154.149" → 2154149 · "39.706,07" → 39706.07 */
function parseCLPNumber(raw: string | undefined | null): number | null {
  if (!raw) return null
  const cleaned = raw.trim().replace(/\$/g, '').replace(/\s/g, '')
  if (!cleaned) return null
  // Miles con "." y decimales con "," (formato chileno)
  const normalized = cleaned.replace(/\./g, '').replace(',', '.')
  const n = parseFloat(normalized)
  return Number.isFinite(n) ? n : null
}

function parseCLPInt(raw: string | undefined | null): number | null {
  const n = parseCLPNumber(raw)
  return n === null ? null : Math.round(n)
}

/** Busca `Label: valor` en cualquier parte del texto (case-insensitive),
 *  cortando el valor antes del siguiente label conocido o salto de línea. */
function findLabelValue(text: string, label: string): string | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(?<![A-Za-zÁÉÍÓÚÑáéíóúñ/.])${escaped}\\s*:\\s*([^\\n]+?)(?=\\s{2,}[A-ZÁÉÍÓÚÑ][a-záéíóúñ]|\\n|$)`, 'i')
  const m = text.match(re)
  return m ? m[1].trim() : null
}

/** Busca el monto en $ que sigue inmediatamente a un label de línea de
 *  haberes/descuentos (ej: "Sueldo Base" → "$ 359.025"). */
function findLineAmount(text: string, label: string): number | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Sin ":" — distingue una línea de tabla ("Sueldo Base $ 359.025") del
  // campo resumen homónimo que sí lleva ":" ("Sueldo Base: $ 2.154.149",
  // el sueldo base mensual completo antes de prorratear por días trabajados).
  const re = new RegExp(`${escaped}\\s*\\$\\s*([\\d.,]+)`, 'i')
  const m = text.match(re)
  return m ? parseCLPInt(m[1]) : null
}

/** Igual que findLineAmount pero el ":" antes del "$" es opcional — para los
 *  totales, que a veces lo llevan (ej. "LÍQUIDO A RECIBIR: $ 434.397") y a
 *  veces no (ej. "TOTAL HABERES $ 515.447"). */
function findTotalAmount(text: string, label: string): number | null {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`${escaped}\\s*:?\\s*\\$\\s*([\\d.,]+)`, 'i')
  const m = text.match(re)
  return m ? parseCLPInt(m[1]) : null
}

function buildLines(text: string, candidates: string[]): BreakdownLine[] {
  const lines: BreakdownLine[] = []
  for (const label of candidates) {
    const amount = findLineAmount(text, label)
    if (amount !== null && amount > 0) lines.push({ label, amount })
  }
  return lines
}

/** Labels típicos de cada sección — el parser solo incluye las que
 *  efectivamente aparecen (con monto > 0) en el PDF. Si el empleador agrega
 *  una línea nueva que no está en esta lista, no se pierde: el formulario de
 *  revisión permite agregarla a mano antes de guardar. */
const HABERES_IMPONIBLES_LABELS = ['Sueldo Base', 'Gratificación', 'Horas Extras', 'Comisiones', 'Bono']
const HABERES_NO_IMPONIBLES_LABELS = ['Colación', 'Movilización', 'Viático', 'Asignación Familiar']
const DESCUENTOS_LEGALES_LABELS = ['Cotiz. Previ. Obligatoria', 'Cotiz. Salud Obligatoria', 'Seguro Cesantía', 'Impuesto Único']

/** Todas las líneas "Etiqueta $ monto" del texto (sin ":" en la etiqueta, así
 *  se saltan los campos resumen como "UF: $ …" o "IMP. CESANTÍA: $ …"). */
function extractPairs(text: string): BreakdownLine[] {
  const out: BreakdownLine[] = []
  const re = /([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ0-9.()%/ -]*?)[ \t]*\$[ \t]*([\d.]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    const amount = parseCLPInt(m[2])
    if (amount !== null && amount > 0) out.push({ label: m[1].trim(), amount })
  }
  return out
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
const IGNORED_PAIR_LABELS = new Set([
  'haberes imponibles', 'haberes no imponibles', 'descuentos legales', 'otros descuentos',
  'total haberes', 'total descuentos', 'liquido a recibir',
].map(norm))

type Section = 'hi' | 'hni' | 'dl' | 'od'

/** Línea que no está en las listas fijas (aguinaldo, anticipo, un descuento
 *  chico nuevo…): se asigna a la sección cuyo total todavía no cuadra con la
 *  suma de sus líneas — esa diferencia es exactamente lo que falta. Bug real
 *  (Cas): el "Aguinaldo" de $59.967 y varios descuentos chicos se perdían y el
 *  desglose no sumaba el total. */
function assignUnknownLines(
  pairs: BreakdownLine[],
  known: Set<string>,
  sections: Record<Section, { total: number | null; lines: BreakdownLine[] }>,
): void {
  const order: Section[] = ['hi', 'hni', 'dl', 'od']
  const residual = (k: Section) => {
    const sec = sections[k]
    return sec.total === null ? null : sec.total - sec.lines.reduce((s, l) => s + l.amount, 0)
  }
  for (const p of pairs) {
    const n = norm(p.label)
    if (known.has(n) || IGNORED_PAIR_LABELS.has(n)) continue
    const target =
      order.find(k => residual(k) === p.amount) ??
      order.find(k => { const r = residual(k); return r !== null && r > p.amount })
    if (target) sections[target].lines.push({ label: p.label, amount: p.amount })
  }
}

// ═══ Formato "tabla de dos columnas" (dic 2026: nuevo empleador, LATAM) ══════
// Segundo template, distinto al de Buk: no tiene "Label: valor" ni montos con
// "$". El PDF trae una tabla HABERES | DESCUENTOS con cada fila en UNA sola
// línea de texto ("Sueldo Base 30,00 3.372.506 Fondo Pens AFP Uno 10,00 359.162")
// y los datos de cabecera salen como un bloque de etiquetas seguido de un
// bloque de valores en el mismo orden. Para partir cada fila en sus dos mitades:
//  · una fila con DOS ítems es haber (izquierda) + descuento (derecha);
//  · una fila con UN solo ítem no dice de qué lado está (la columna vacía no
//    deja texto), así que se decide por palabras clave y se verifica contra los
//    totales que trae el propio PDF — si no cuadran, se busca la combinación
//    que sí (resolveSide).
// Todo se muestra igual en el formulario editable antes de guardar.

const KNOWN_EMPLOYERS: Record<string, string> = {
  '89862200-2': 'LATAM Airlines Group S.A.',
}

const COL_DESCUENTO_RE = /afp|pens|impuesto|comisi[oó]n|isapre|fonasa|salud|cesant|seguro|desc|anticipo|pr[eé]stamo|cuota|cotiz|apv|dental|legal|7%/i
const COL_LEGAL_RE     = /afp|pens|impuesto|comisi[oó]n|isapre|fonasa|salud|cesant|seguro|cotiz|legal|7%/i
const COL_NO_IMPON_RE  = /ayuda|colaci|moviliz|vi[aá]tico|conexi|teletrab|asignaci[oó]n familiar/i

interface ColItem { label: string; amount: number; base: number | null }

const BASE_TOKEN  = /^\d+,\d{1,2}$/
const VALUE_TOKEN = /^(?:\d{1,3}(?:\.\d{3})+|\d+)$/

/** "Sueldo Base 30,00 3.372.506 Fondo Pens AFP Uno 10,00 359.162" → 2 ítems. */
function parseColumnarRow(line: string): ColItem[] {
  const items: ColItem[] = []
  let label: string[] = []
  let base: number | null = null
  for (const tok of line.trim().split(/\s+/)) {
    if (label.length > 0 && base === null && BASE_TOKEN.test(tok)) { base = parseCLPNumber(tok); continue }
    if (label.length > 0 && VALUE_TOKEN.test(tok)) {
      const amount = parseCLPInt(tok)
      if (amount !== null) items.push({ label: label.join(' '), amount, base })
      label = []; base = null
      continue
    }
    label.push(tok)
  }
  return items
}

/** Elige qué ítems van "de este lado" para que su suma dé `target`. Parte de
 *  la suposición por palabras clave (`preferred`); si ya cuadra, la deja. Si no,
 *  prueba todas las combinaciones (máx. 14 ítems) y toma la que cuadra
 *  cambiando menos ítems. Sin target o sin solución: la suposición original. */
function resolveSide(amounts: number[], preferred: boolean[], target: number | null): boolean[] {
  const sumOf = (flags: boolean[]) => amounts.reduce((s, a, i) => s + (flags[i] ? a : 0), 0)
  if (target === null || sumOf(preferred) === target || amounts.length > 14) return preferred
  let best: boolean[] | null = null
  let bestDist = Infinity
  for (let mask = 0; mask < (1 << amounts.length); mask++) {
    const flags = amounts.map((_, i) => (mask & (1 << i)) !== 0)
    if (sumOf(flags) !== target) continue
    const dist = flags.reduce((d, f, i) => d + (f !== preferred[i] ? 1 : 0), 0)
    if (dist < bestDist) { best = flags; bestDist = dist }
  }
  return best ?? preferred
}

function amountAfterLabel(text: string, label: string): number | null {
  const m = text.match(new RegExp(`${label}\\s*\\n\\s*(\\d{1,3}(?:\\.\\d{3})*|\\d+)`, 'i'))
  return m ? parseCLPInt(m[1]) : null
}

export function isColumnarPayslip(text: string): boolean {
  return /CAUSAL DE PAGO/i.test(text) && /LIQUIDO A PAGAR/i.test(text)
    || /HABERES\s+BASE\s+VALOR\s+DESCUENTOS\s+BASE\s+VALOR/i.test(text)
}

function prettyColumnarLabel(label: string): string {
  return label.replace(/^Gratificacion Legal Mensu$/i, 'Gratificación legal mensual')
}

function parseColumnarPayslip(text: string): ParsedPayslip {
  // ── Mes: "Liquidación de Sueldo del mes de Diciembre de 2026." ────────────
  let month: number | null = null
  let year: number | null = null
  const mes = text.match(/Liquidaci[oó]n de Sueldo del mes de\s+([A-Za-záéíóúñ]+)\s+de\s+(\d{4})/i)
  if (mes) { month = MESES[mes[1].toLowerCase()] ?? null; year = parseInt(mes[2], 10) }

  // ── Empleador (solo viene el RUT; el nombre sale de la lista de conocidos) ─
  const rutEmp = text.match(/RUT EMPRESA:\s*([\dkK.-]+)/i)?.[1] ?? null
  const employerRut = rutEmp
  const employerName = rutEmp ? KNOWN_EMPLOYERS[rutEmp.replace(/\./g, '').toLowerCase()] ?? null : null

  // ── Trabajador: bloque de valores tras NOMBRE / R.U.T. / FECHA INGRESO ─────
  const lines = text.split('\n').map(l => l.trim())
  const rutIdx = lines.findIndex(l => /^\d{7,8}-[\dkK]$/.test(l))
  const employeeRut = rutIdx >= 0 ? lines[rutIdx] : null
  const employeeName = rutIdx > 0 ? lines[rutIdx - 1] || null : null
  const ingreso = rutIdx >= 0 ? lines.slice(rutIdx + 1, rutIdx + 4).find(l => /^\d{2}\/\d{2}\/\d{4}$/.test(l)) : undefined
  let contractStart: string | null = null
  if (ingreso) { const [d, m, y] = ingreso.split('/'); contractStart = `${y}-${m}-${d}` }

  const afp = lines.find(l => /^AFP\s+\S+/i.test(l)) ?? null
  // Con nombre detrás ("Isapre Banmédica"): la etiqueta de cabecera "ISAPRE" va sola.
  const isapre = lines.find(l => /^(Isapre|Fonasa)\s+\S+/i.test(l)) ?? (lines.includes('Fonasa') ? 'Fonasa' : null)
  const plan = lines.find(l => /^\d+,\d+\s*UF$/i.test(l)) ?? null
  const saludLabel = isapre ? (plan ? `${isapre} ${plan}` : isapre) : null

  // ── Tabla de haberes / descuentos ─────────────────────────────────────────
  const tableStart = text.search(/HABERES\s+BASE\s+VALOR\s+DESCUENTOS\s+BASE\s+VALOR/i)
  const tableText = tableStart >= 0
    ? text.slice(text.indexOf('\n', tableStart) + 1, (() => { const e = text.search(/\nTOTAL HABERES/i); return e > tableStart ? e : undefined })())
    : ''
  const rows = tableText.split('\n').map(l => l.trim()).filter(Boolean).map(parseColumnarRow).filter(r => r.length > 0)

  type Tagged = ColItem & { side: 'L' | 'R' | null }
  const tagged: Tagged[] = []
  for (const row of rows) {
    if (row.length >= 2) { tagged.push({ ...row[0], side: 'L' }); tagged.push({ ...row[1], side: 'R' }) }
    else tagged.push({ ...row[0], side: null })
  }

  const totalHaberesPdf   = amountAfterLabel(text, 'TOTAL HABERES')
  const legalesPdf        = amountAfterLabel(text, 'DESCUENTOS LEGALES')
  const variosPdf         = amountAfterLabel(text, 'DESCUENTOS VARIOS')
  const liquido           = amountAfterLabel(text, 'LIQUIDO A PAGAR')
  const imponiblePdf      = text.match(/IMPONIBLE\s+(\d{1,3}(?:\.\d{3})*)/i)?.[1]
  const imponible         = imponiblePdf ? parseCLPInt(imponiblePdf) : null

  // 1) ¿haber o descuento? — lado conocido por posición; el resto por palabras
  //    clave y, si el total de haberes no cuadra, por combinación exacta.
  const guessHaber = tagged.map(t => t.side === 'L' ? true : t.side === 'R' ? false : !COL_DESCUENTO_RE.test(t.label))
  const flexible = tagged.map(t => t.side === null)
  const unknownIdx = tagged.map((_, i) => i).filter(i => flexible[i])
  const knownHaberSum = tagged.reduce((s, t, i) => s + (!flexible[i] && guessHaber[i] ? t.amount : 0), 0)
  const resolvedUnknown = resolveSide(
    unknownIdx.map(i => tagged[i].amount),
    unknownIdx.map(i => guessHaber[i]),
    totalHaberesPdf === null ? null : totalHaberesPdf - knownHaberSum,
  )
  const isHaber = guessHaber.map((g, i) => flexible[i] ? resolvedUnknown[unknownIdx.indexOf(i)] : g)
  const haberes    = tagged.filter((_, i) => isHaber[i])
  const descuentos = tagged.filter((_, i) => !isHaber[i])

  // 2) haberes imponibles vs no imponibles — contra la base IMPONIBLE del PDF
  const imponiblePref = haberes.map(h => !COL_NO_IMPON_RE.test(h.label))
  const imponibleFlags = resolveSide(haberes.map(h => h.amount), imponiblePref, imponible)
  const toLine = (t: ColItem): BreakdownLine => ({ label: prettyColumnarLabel(t.label), amount: t.amount })

  // 3) descuentos legales vs varios — contra "DESCUENTOS LEGALES" del PDF
  const legalPref = descuentos.map(d => COL_LEGAL_RE.test(d.label))
  const legalFlags = resolveSide(descuentos.map(d => d.amount), legalPref, legalesPdf)

  const sum = (l: { amount: number }[]) => l.reduce((s, x) => s + x.amount, 0)
  const descuentosLegales = descuentos.filter((_, i) => legalFlags[i]).map(toLine)
  const otrosDescuentos   = descuentos.filter((_, i) => !legalFlags[i]).map(toLine)

  const sueldoRow = tagged.find(t => /^sueldo base$/i.test(t.label))
  const totalDescuentos =
    legalesPdf !== null || variosPdf !== null
      ? (legalesPdf ?? sum(descuentosLegales)) + (variosPdf ?? sum(otrosDescuentos))
      : sum(descuentos)

  return {
    month, year,
    employerName, employerRut,
    employeeName, employeeRut,
    position: null, contractType: null, contractStart,
    daysWorked: sueldoRow?.base ? Math.round(sueldoRow.base) : null,
    ufValue: null,
    previsionLabel: afp, saludLabel,
    haberesImponibles: haberes.filter((_, i) => imponibleFlags[i]).map(toLine),
    haberesNoImponibles: haberes.filter((_, i) => !imponibleFlags[i]).map(toLine),
    descuentosLegales, otrosDescuentos,
    totalHaberes: totalHaberesPdf ?? sum(haberes),
    totalDescuentos,
    liquido,
  }
}

export function parsePayslipText(text: string): ParsedPayslip {
  const flat = text.replace(/\r/g, '')
  if (isColumnarPayslip(flat)) return parseColumnarPayslip(flat)

  // ── Mes ──────────────────────────────────────────────────────────────────
  let month: number | null = null
  let year: number | null = null
  const mesMatch = findLabelValue(flat, 'Mes')
  if (mesMatch) {
    const m = mesMatch.match(/([a-záéíóúñ]+)\s+(\d{4})/i)
    if (m) {
      month = MESES[m[1].toLowerCase()] ?? null
      year = parseInt(m[2], 10)
    }
  }

  // ── Empleador ────────────────────────────────────────────────────────────
  const empleadorRaw = findLabelValue(flat, 'Empleador')
  let employerName: string | null = null
  let employerRut: string | null = null
  if (empleadorRaw) {
    const m = empleadorRaw.match(/^(.*?)\s*\(([\d.kK-]+)\)\s*$/)
    if (m) { employerName = m[1].trim(); employerRut = m[2].trim() }
    else employerName = empleadorRaw.trim()
  }

  // ── Trabajador ───────────────────────────────────────────────────────────
  const employeeName = findLabelValue(flat, 'Sr(a)')
  const employeeRut = findLabelValue(flat, 'RUT')
  const position = findLabelValue(flat, 'Cargo')
  const contractType = findLabelValue(flat, 'Tipo Contrato')
  const previsionLabel = findLabelValue(flat, 'Previsión')
  const saludLabel = findLabelValue(flat, 'Salud')

  const daysRaw = findLabelValue(flat, 'Días Trabajados')
  const daysWorked = daysRaw ? parseInt(daysRaw.replace(/\D/g, ''), 10) || null : null

  const ufRaw = findLabelValue(flat, 'UF')
  const ufValue = parseCLPNumber(ufRaw)

  let contractStart: string | null = null
  const inicioRaw = findLabelValue(flat, 'Inicio Contrato')
  if (inicioRaw) {
    const m = inicioRaw.match(/(\d{1,2})\s+([a-záéíóúñ]+)\s+(\d{4})/i)
    if (m) {
      const mm = MESES[m[2].toLowerCase()]
      if (mm) contractStart = `${m[3]}-${String(mm).padStart(2, '0')}-${String(parseInt(m[1], 10)).padStart(2, '0')}`
    }
  }

  // ── Desglose ─────────────────────────────────────────────────────────────
  const haberesImponibles = buildLines(flat, HABERES_IMPONIBLES_LABELS)
  const haberesNoImponibles = buildLines(flat, HABERES_NO_IMPONIBLES_LABELS)
  const descuentosLegales = buildLines(flat, DESCUENTOS_LEGALES_LABELS)

  // Otros descuentos: sección con posibles líneas variables (préstamos,
  // anticipos, etc.) — a diferencia de las anteriores no tiene labels fijos,
  // así que solo se captura el total; el detalle línea a línea se deja para
  // que el usuario lo agregue a mano si le importa.
  const otrosDescuentosTotal = findTotalAmount(flat, 'OTROS DESCUENTOS') ?? findTotalAmount(flat, 'Otros Descuentos')

  // Líneas fuera de las listas fijas: se reparten según qué total de sección
  // queda sin cubrir (ver assignUnknownLines).
  const sections: Record<Section, { total: number | null; lines: BreakdownLine[] }> = {
    hi:  { total: findTotalAmount(flat, 'HABERES IMPONIBLES'),    lines: haberesImponibles },
    hni: { total: findTotalAmount(flat, 'HABERES NO IMPONIBLES'), lines: haberesNoImponibles },
    dl:  { total: findTotalAmount(flat, 'DESCUENTOS LEGALES'),    lines: descuentosLegales },
    od:  { total: otrosDescuentosTotal,                           lines: [] },
  }
  const knownLabels = new Set([
    ...HABERES_IMPONIBLES_LABELS, ...HABERES_NO_IMPONIBLES_LABELS, ...DESCUENTOS_LEGALES_LABELS,
  ].map(norm))
  assignUnknownLines(extractPairs(flat), knownLabels, sections)
  const otrosDescuentos: BreakdownLine[] = sections.od.lines.length > 0
    ? sections.od.lines
    : otrosDescuentosTotal && otrosDescuentosTotal > 0 ? [{ label: 'Otros descuentos', amount: otrosDescuentosTotal }] : []

  const totalHaberes = findTotalAmount(flat, 'TOTAL HABERES') ?? findTotalAmount(flat, 'Total Haberes')
  const totalDescuentos = findTotalAmount(flat, 'TOTAL DESCUENTOS') ?? findTotalAmount(flat, 'Total Descuentos')
  const liquido =
    findTotalAmount(flat, 'LÍQUIDO A RECIBIR') ??
    findTotalAmount(flat, 'Líquido a Recibir') ??
    findTotalAmount(flat, 'LIQUIDO A RECIBIR')

  return {
    month, year,
    employerName, employerRut,
    employeeName, employeeRut,
    position, contractType, contractStart, daysWorked, ufValue,
    previsionLabel, saludLabel,
    haberesImponibles, haberesNoImponibles, descuentosLegales, otrosDescuentos,
    totalHaberes, totalDescuentos, liquido,
  }
}
