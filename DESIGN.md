---
name: Bolsillo Mágico
description: Una libreta de cuentas chilena, cálida pero precisa, que traduce lo complejo (ciclos de facturación, señales técnicas de inversión) en números de confianza.
colors:
  primary: "#4D93FF"
  primary-ink: "#FFFFFF"
  primary-soft: "#E8EFFE"
  mint: "#1FBE8D"
  coral: "#FF6F61"
  gold: "#FFC23C"
  gold-ink: "#B45309"
  mint-on-brand: "#34D6A2"
  mint-on-brand-soft: "#6EE7B7"
  coral-on-brand: "#f87171"
  coral-on-brand-soft: "#FCA5A5"
  gold-on-brand: "#FFE08A"
  bronze: "#92400E"
  bg: "#F4F7FB"
  surface: "#FFFFFF"
  surface-2: "#EDF2F8"
  border: "#E4EAF1"
  ink: "#0E2A52"
  ink-2: "#5B6B82"
  ink-3: "#94A3B8"
typography:
  display:
    fontFamily: "Fredoka, system-ui, sans-serif"
    fontWeight: 800
    fontSize: "clamp(1.5rem, 2.2vw, 2.25rem)"
    lineHeight: 1
  headline:
    fontFamily: "Fredoka, system-ui, sans-serif"
    fontWeight: 600
    fontSize: "1.25rem"
    lineHeight: 1.2
  body:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontWeight: 400
    fontSize: "0.875rem"
    lineHeight: 1.5
  label:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontWeight: 700
    fontSize: "0.625rem"
    letterSpacing: "0.1em"
  caption:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontWeight: 400
    fontSize: "0.6875rem"
  micro:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontWeight: 700
    fontSize: "0.5625rem"
    letterSpacing: "0.05em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  card: "18px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.lg}"
    padding: "12px 20px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "16px"
  chip-gold:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
---

# Design System: Bolsillo Mágico

## Overview

**Creative North Star: "The Friendly Ledger"**

Bolsillo Mágico reads like a ledger a trusted friend keeps for you: rounded, warm shapes (Fredoka headlines, 18-16-12px radii, soft tinted borders) that never feel corporate or cold, wrapped around numbers that are never allowed to be ambiguous. The tone is **cálido pero preciso** — warm but precise — personality lives in shape and color, never at the expense of a number reading correctly at a glance. Nothing here performs the "fintech dashboard" look of hard edges and dense data-chrome; nothing performs a toy either. One soft blue (`--primary`) carries nearly all interactive meaning, and three semantic colors (mint, coral, gold) carry alert severity and never mean anything else.

Depth is intentionally quiet. Elevation is a small ambient hint, not a design statement — cards are told apart mostly by their 1.5px tinted border, with shadow in a supporting role. The one place depth gets to speak a little louder is a primary action (the "Nuevo gasto" button, the FAB, a few key CTAs), which carries a soft brand-tinted glow — still restrained, never a loud drop shadow.

**Key Characteristics:**
- Rounded, friendly geometry (Fredoka display type, 12–18px corner radii) paired with disciplined, precise body copy (Plus Jakarta Sans) and `tabular-nums` on every amount.
- One soft blue (`--primary` / Soft Trust Blue) carries almost all interactive and brand meaning; mint/coral/gold are reserved strictly for alert severity (see the Alert Severity Hierarchy rule below).
- Flat-leaning elevation: a near-invisible ambient shadow plus a 1.5px tinted border does most of the "this is a surface" work; shadow intensifies only for primary actions, and even then stays soft.
- Full light/dark parity via CSS custom properties (`--bg`, `--surface`, `--ink`, …) — every token has a dark-mode counterpart, never an afterthought overlay.

## Colors

A deliberately narrow palette: one soft, friendly blue carries the brand and nearly all interaction; three semantic colors are reserved exclusively for alert severity; everything else is a quiet blue-navy-tinted neutral ramp.

### Primary
- **Soft Trust Blue** (`#4D93FF`, `--primary`): the only brand/interactive color. Active nav states, icons, focus rings, chart bars, CTA backgrounds, the `/inicio` hero (the hero *surface* itself, `.hero-gradient`, is `#1B6DD4` in light mode so white text on it clears ~5:1; `#4D93FF` only reached 3.2:1). Identical hex in light and dark mode — only its surrounding neutrals shift.
- **Primary Ink** (`#FFFFFF` light / `#07122A` dark, `--primary-ink`): text/icon color placed on top of a primary-filled surface (always flips with theme so it stays legible).
- **Primary Soft** (`#E8EFFE` light / `#16233D` dark, `--primary-soft`): the tint behind an active/selected state (active nav pill, selected chip, focus halo) — never the primary itself at full strength for a background.

### Neutral
- **Page Wash** (`#F4F7FB` light / `#0B1220` dark, `--bg`): the page background behind every card.
- **Surface** (`#FFFFFF` light / `#131C2E` dark, `--surface`): card and sheet background.
- **Surface Subtle** (`#EDF2F8` light / `#1B2740` dark, `--surface-2`): inset wells — input backgrounds, inactive chip fills, unselected nav icon containers.
- **Hairline Border** (`#E4EAF1` light / `#25324C` dark, `--border`): the 1.5px border that does most of a card's definition work.
- **Ink** (`#0E2A52` light / `#EAF1FB` dark, `--ink`): primary text and headline color.
- **Ink Muted** (`#5B6B82` light / `#9DB0CC` dark, `--ink-2`): secondary text, subtitles, section labels.
- **Ink Faint** (`#94A3B8` light / `#64748B` dark, `--ink-3`): tertiary text, placeholder, inactive icon/label color.

### Named Rules
**The Alert Severity Hierarchy Rule.** Coral, gold, and mint each map to exactly one severity and are never interchanged:
- **Coral** (`#FF6F61` light / `#FF8478` dark, `--coral`) + a full bordered banner (icon + tinted background `rgba(255,111,97,0.08-0.1)` + `1-1.5px solid rgba(255,111,97,0.25)`) = requires action **today**. At most one coral banner per screen; a second urgent condition degrades to a gold chip instead of a second banner.
- **Gold** (`#FFC23C` light / `#FFD166` dark, `--gold`) + a small inline pill (`rounded-full`, `rgba(255,194,60,0.15)` background, never a banner-sized box) = attention needed soon, not today.
- **Mint** (`#1FBE8D` light / `#34D6A2` dark, `--mint`) = positive confirmation only — never a banner, never anything actionable, even when the news is good.

**The Gold-Ink Rule.** `--gold` (`#FFC23C`) is a background/icon-tint color only — at ~1.6:1 against white it fails WCAG AA as foreground text. Anywhere gold needs to read as *text or an icon glyph* on a light surface (an overdue-reservation label, an over-cap warning), use `--gold-ink` (`#B45309` light / `#FFD166` dark — in dark mode the bright `--gold` already reads fine on dark surfaces, so the two tokens converge) instead of `--gold` directly.

**The Ink-Token Rule.** `--coral` and `--mint` are fill/graphic colors (bars, banners' tint, dots); as *text* on a light surface they only reach ~2.7:1 and ~2.4:1. Any coral or mint text uses `--coral-ink` (`#B84136` light / `#FF8478` dark) and `--mint-ink` (`#0F7A5A` light / `#34D6A2` dark). `--ink-3` was darkened to `#5F6F86` (light) / `#8396B3` (dark) so tertiary text clears 4.5:1 on `--surface`.

**The On-Brand Accent Rule.** `--mint`/`--coral`/`--gold` are tuned for neutral (`--surface`/`--bg`) grounds, not for sitting directly on the hero's solid `--primary` blue — on that one surface, use `--mint-on-brand` (`#34D6A2`), `--coral-on-brand` (`#f87171`), and `--gold-on-brand` (`#FFE08A`) instead, each theme-invariant like `--primary` itself since the hero is always that blue regardless of light/dark. A `-soft` variant of mint/coral (`--mint-on-brand-soft` `#6EE7B7`, `--coral-on-brand-soft` `#FCA5A5`) exists for a second, lower-emphasis figure on the same hero (e.g. a month-over-month delta next to the primary remaining-budget figure) — never introduce a third shade by hand; reach for `-soft` first.


**The Primary-Text Rule.** `--primary` (`#4D93FF`) as *text* on a light surface only reaches ~3.2:1. Blue text and links on light grounds use `--primary-text` (`#1B6DD4` light / `#4D93FF` dark, the same blue as the hero surface). The filled CTA of the public and access screens (landing, demo, login) is `.cta-primary` — `#1B6DD4` with white text in light mode, `--primary` with `--primary-ink` in dark — for the same reason.

**The One Interactive Blue Rule.** `--primary` is the only color that means "this is interactive / this is the brand." A second static blue utility (`.text-brand-600` etc., `#2B7CF6`) exists purely as a technical workaround — Tailwind JIT can't generate responsive variants of a CSS-custom-property-backed color — and should be treated as an implementation detail of that workaround, never a second brand hue to design with intentionally.

## Typography

**Display Font:** Fredoka (with system-ui, sans-serif fallback)
**Body Font:** Plus Jakarta Sans (with system-ui, sans-serif fallback)

**Character:** Fredoka's rounded, slightly playful letterforms carry warmth on headlines and hero amounts; Plus Jakarta Sans stays clean and businesslike everywhere money needs to be read precisely. The pairing is the Cálido pero preciso rule made literal — one typeface for feeling, one for facts.

### Hierarchy
- **Display** (extrabold/800, `text-3xl` → `text-4xl` on `lg:`, `leading-none`, `tabular-nums`, Fredoka): the single hero amount on a stat card (`/inicio`'s spent-this-month, portfolio value). Always paired with a `text-[10px]` uppercase label above it.
- **Headline** (semibold/600, `text-xl`, Fredoka — applied automatically to every `h1`/`h2`/`h3`): page titles ("Categorías", "Inicio").
- **Title** (bold/700, `text-sm`, Plus Jakarta Sans): card section headers ("Por categoría", "Flujo de caja").
- **Body** (regular/400, `text-sm`, Plus Jakarta Sans): list rows, descriptions, form labels.
- **Label** (bold/700, `text-[10px]`–`text-xs`, uppercase, `tracking-widest`, Plus Jakarta Sans): micro-labels above a stat ("Disponible", "Por día"), nav captions.
- **Caption** (regular/400, `text-[11px]`, Plus Jakarta Sans): secondary hint text under a field or section header — the single most-repeated size in the app (`FieldLabel`'s hint, section hints), promoted from an undocumented one-off to a real step rather than left as drift.
- **Micro** (bold/700, `text-[9px]`, uppercase, `tracking-wider`, Plus Jakarta Sans): the smallest live step — a stamp-like status badge ("Anulado"), a chart's rotated month label. Used sparingly; reach for Label (10px) first.

### Named Rules
**The Tabular Numerals Rule.** Every monetary amount renders with `tabular-nums`, no exceptions — numbers must line up in lists and never visually jitter as digits change.

## Layout

Mobile-first, no `max-width` container on dashboard pages — the shell provides the only horizontal constraint (`lg:pl-60` for the fixed sidebar), and each page owns its own `px-4 lg:px-8`. Two-column desktop layouts collapse to a single stacked column below `lg:` via `space-y-5 lg:space-y-0` rather than a separate mobile template. Floating bulk-action bars sit `fixed bottom-24 lg:bottom-8`, clearing the mobile `BottomNav` and offsetting for the desktop `SideNav`. Vertical rhythm: `pt-6 lg:pt-8 pb-8` at the top of a page, `gap-4`–`gap-6` between card-level sections.

## Elevation & Depth

Flat-by-default, ambient-not-material. Most of a surface's separation from the page comes from its 1.5px tinted border (`--border`), not its shadow — the shadow is a near-invisible hint (`--shadow`: `rgba(14,42,82,.06)` light / `rgba(0,0,0,.28)` dark) layered under every `.card`. Depth is never used to imply a z-axis stack of overlapping panels; there is no elevation *scale*, just "flat card" and "primary action, slightly lifted."

### Shadow Vocabulary
- **Ambient card shadow** (`box-shadow: 0 8px 18px var(--shadow)`): the default and only resting-state shadow for any `.card` surface. Supporting role only — the border carries the definition.
- **Primary action glow** (`box-shadow: 0 Npx Mpx rgba(43,124,246,0.18)` light / `rgba(77,147,255,0.18)` dark, N/M scaled to the control's size — 14-20px blur on buttons, 28px on the FAB): reserved for the one or two primary CTAs on a screen (FAB, "Nueva categoría", a submit button, a selected chart bar). Soft, not a loud drop shadow — intensity was deliberately brought down from an earlier, heavier glow (previously up to `0.45`) to stay consistent with the Flat-by-Default rule.

### Named Rules
**The Flat-by-Default Rule.** Surfaces are flat at rest, told apart by their border; shadow only intensifies as a response to being the primary action on screen, and even then stays soft rather than becoming a "lifted panel" effect.

## Shapes

Generously rounded throughout — the system has no sharp corners outside of hairline dividers. `.card` uses an 18px radius (a deliberate value between Tailwind's `rounded-xl`/12px and `rounded-2xl`/16px steps); inputs and modals use `rounded-2xl` (16px); nav items, chips, and small buttons use `rounded-xl` (12px); pills, avatars, and the FAB use `rounded-full`. Borders are consistently 1.5px (never 1px or 2px) and always drawn from the `--border` token, never a one-off gray.

## Components

### Buttons
- **Shape:** `rounded-xl`–`rounded-2xl` (12–16px) depending on the button's size; the FAB is the one `rounded-full` exception.
- **Primary:** `background: var(--primary)`, `color: var(--primary-ink)`, bold text, a soft brand-tinted glow (see Elevation), `active:scale-[.98]` and `hover:brightness-110` as the only state feedback — no color-swap on hover.
- **Ghost/Secondary:** transparent background, `--ink-2` text, background lightens to `--surface-2` on hover; used for the "¿Me lo puedo comprar?" and similar low-emphasis actions.
- **Touch target:** every tappable control (bottom nav items, chips) keeps a `min-width/min-height: 44px` hit area even when its visible icon is smaller.

### Chips / Badges
- **Category badge** (`.cat-badge`): background and text color come from the category's own `color`/`bg_color` fields, never the brand palette — this is the one place per-item customization overrides the system palette.
- **Severity chip:** `rounded-full`, `text-[10px] font-bold`, `px-2 py-0.5`, background = the severity color at ~15% opacity, text = the severity color at full strength. Gold is the only severity that appears as a chip rather than a banner by default.
- **Sheet toggle chip:** `rounded-2xl` pill with `--surface-2`/`--border` at rest, flips to `--primary-soft` background + `--primary` border + bold text when active.

### Cards / Containers
- **Corner Style:** 18px radius (`.card` class), consistent everywhere.
- **Background:** `--surface`; `.card-brand` variant uses `--bg` instead for a nested card against the page wash.
- **Shadow Strategy:** ambient card shadow only (see Elevation).
- **Border:** transparent by default (`1.5px solid transparent`) — the card is told apart from the page by surface tone alone. An alert card may tint it with `borderColor` to carry severity; never draw a visible neutral border or hairline dividers between rows.
- **Internal Padding:** `px-5 py-4` on stat/hero cards, `p-4` on general content cards.

### Inputs / Fields
- **Style:** `--surface-2` background, `1px solid --border` (via `.sheet-input`), `rounded-2xl`, `px-4 py-2.5`–`py-3`.
- **Focus:** border shifts to `--primary` (`focus-within:border-brand-400` in light; the dark override targets `--primary` directly).
- **Error:** background and border shift to a coral tint (`border-red-300 bg-red-50` light; themed equivalently in dark).

### Navigation
- **Desktop (`SideNav`):** fixed `w-60` rail, `--surface` background, `--border` right edge. Active item: `--primary-soft` background pill + `--primary` text/icon. Inactive: `--ink-2` text, `--ink-3` icon, hover lightens to `--surface-2`.
- **Mobile (`BottomNav`):** frosted glass (`backdrop-filter: blur(20px)` over a translucent `--surface`), active icon gets a `--primary-soft` chip behind it, FAB floats center with the Primary Action Glow.

### Page Hero
- **One question per page:** each main section opens with a single `.hero-gradient` block that answers its question with one number (`/inicio`: how much have I spent, `/inversiones`: what is it worth, `/analisis`: how will the month close; its Anual tab: how much has the year cost; its Patrimonio tab: how much do I have). A narrow `.card` beside it (310–340px on `lg:`) carries the breakdown. Never two heroes in one view.
- **The hero may carry its own evidence:** in `/analisis` the figure sits on the month curve (`MonthHero`): this month in solid white, projection dashed, previous month in white at 50%, budget in `--gold-on-brand`. All on one CLP axis.

### Charts and proportion bars
- **The Honest Bar Rule.** A bar never stops at 100% and hides the rest. Past its limit, the bar rescales to what was spent: the category color runs up to where the limit was, and coral is only the excess (`budgetBar` in `lib/month-curve.ts`). The text gives the real percentage ("667% del límite").
- **The Split Is Not an Alert Rule.** Parts of a whole (spent / invested / left) use one blue ramp (`SPLIT_COLORS`), never coral or mint: spending your salary is not an emergency.
- **Category color on dark:** `.cat-text` for icons and text, `.cat-bar` for bars. Both lighten the hue in dark mode; an inline `color: c.color` gets lost on the card.
- **Stretched line charts:** SVG with `preserveAspectRatio="none"` and `vectorEffect="non-scaling-stroke"`; every label is HTML positioned in %, so type never distorts. Pointer and arrow keys read out one day at a time.

- **The Written Outlier Rule.** An unusual month is said in words inside its cell ("3× lo habitual"), never painted gold: gold means attention soon, and a peak in the past needs none. Heat cells (`YearTable`) use one blue capped at 55% so the amount stays readable on dark.
- **Asset types** use `ASSET_COLORS` (same blue ramp), always with the name and percentage beside each tone.
- **Clipped bars say so.** When one extreme value would flatten the rest (`RateBars`), clip the bar, keep the real number on it, and add a line saying it is clipped.
- **Bars per period on mobile:** prefer HTML bars or horizontal rows over an SVG scaled to the container, which shrinks its type below reading size at 375px.

### Ledgers
Una lista de movimientos en el tiempo es un solo libro agrupado por mes, con filtro arriba; no varias listas lado a lado. Cada fila: ícono del tipo, nombre, una línea de estado con la fecha, y el monto. El color va en la línea de estado (sin etiquetas), y los identificadores internos nunca se muestran. Los números que se usan para pagar (cliente, ROL) se copian con un toque.

### Metas: el bolsillo que se llena
En Ahorro, y en chico en Inicio (`MiniGoal`, sin marcas de cuartos), cada meta es el bolsillo del logo (`components/ahorro/`, canvas sin librerías). Es el único lugar de la app con movimiento continuo, porque su trabajo es motivar.
- Se llena por altura (`pocketLevel`): el 25% queda a un cuarto exacto del alto, con líneas guía en 25, 50 y 75. Abajo van los depósitos en color pleno, encima cuentas en tono suave. Las burbujas solo aparecen si los depósitos ganaron interés desde ayer.
- Lo que se mueve es el dibujo, nunca la verdad: los montos muestran el valor real desde la carga y solo ruedan cuando cambian.
- Las monedas caen cuando el total sube; las estrellas salen solo al cruzar 25, 50, 75 o 100%. El dorado acá es la estrella y las monedas de la marca, no un aviso.
- El monto que se escribe se ve antes de guardar (línea punteada), y cada mes se toca para ver cómo estaba.
- Fuera de pantalla se detiene; con movimiento reducido se dibuja quieto.

### Inicio con el mes en blanco
Sin gastos, el héroe no muestra «$0»: `MonthStart` escribe la resta (presupuesto menos cobros fijos), deja en el bolsillo solo lo libre (nunca dos cifras adentro), lista los próximos cobros y el sueldo y una sola acción. Las listas vacías dan paso a `MonthRecap` (cómo cerraste el mes anterior).

### Momentos
`components/Moments.tsx`: la boleta que cae al bolsillo al guardar un gasto nuevo (`dropReceipt`) y el sello «Pagado»/«Cobrado» al pagar (`stamp`). Duran 1,4 s, no reciben toques y solo salen si se guardó. Con movimiento reducido no hay boleta y el sello aparece quieto.

### Grouped disclosures
- Secondary readings that open on demand live as rows of one card (`SignalRow`: 40px badge, title, summary, chevron), never as a stack of full-width collapsed cards.

### Alert Severity Hierarchy (signature system)
The project's most distinctive, load-bearing component convention: coral banner (urgent, today, max one per screen) → gold chip (soon, inline, never banner-sized) → mint (confirmation only, never actionable). See the Named Rule under Colors; this governs every alert-shaped surface in the app, from budget overruns to statement due dates to investment signals.

## Portada pública

La portada (`app/(marketing)/page.tsx`) habla con el logo, no con tarjetas de la app: **bolsillo** (medio círculo, `border-radius: 0 0 9999px 9999px` en proporción 2:1), azul, blanco, azul marino y estrella dorada.

- **El bolsillo guarda algo.** Solo se dibuja cuando contiene un dato (compras del próximo pago, sueldo que queda) o como cierre de página. Si muestra una parte, se rellena por altura: el 25% es un cuarto del alto.
- **Cada sección tiene su propia forma:** boletas, tira de días, frase, bolsillo, calendario, cuenta cortada en cuatro. Se toca con un toque, nunca arrastrando: sin controles deslizantes; lo que avanza (el día, el sueldo) lo mueve el scroll. Nunca texto a un lado y tarjeta al otro repetido.
- **Color por bloque completo.** Azul abre y cierra, azul marino para el sueldo, dorado para quien llega por un arriendo. Acá el dorado es marca, no aviso; dentro de la app sigue significando «pronto».
- **Una acción principal:** «Probar la demo», dorada sobre el azul.
- **Movimiento que explica, nunca decora:** la primera boleta cae al bolsillo y, al bajar, caen las demás. El día de compra y el sueldo se quedan fijos en pantalla mientras el scroll los hace avanzar (`.lp-pin` + `useAvance`, con GSAP); máximo dos tramos fijos por página, de menos de una pantalla cada uno. Los cobros caen en su día con intervalos que se acortan y la cuenta se parte en cuatro. Los textos no aparecen por scroll. Sin JS o con movimiento reducido todo se ve en su estado final, y apenas la persona toca algo, manda ella.
- **Todo lo que se ve sin cuenta comparte este mundo:** encabezado azul, y las piezas de `components/site/Bolsillo.tsx` (`Estrella`, `BolsilloCierre`, `PaginaMensaje`). Ingreso y clave van en tarjeta sobre azul; un enlace vencido, una página que no existe o un error usan `PaginaMensaje`: qué pasó, qué hacer y una salida. Lo que ya es herramienta (demo, página del arriendo con enlace) sigue el sistema de la app.
- Datos ficticios y rotulados como ejemplo; nunca la dueña ni la propiedad.

## Do's and Don'ts

### Do:
- **Do** keep `--primary` as the only color that signals "interactive" — new UI should reach for it before reaching for any other hue.
- **Do** use `tabular-nums` on every rendered money amount, no exceptions.
- **Do** let the surface tone (`--surface` against `--bg`) carry a card's definition; spacing, not hairlines, separates rows.
- **Do** reserve the Primary Action Glow for the one or two true primary CTAs on a screen — not every button with `background: var(--primary)` needs one.
- **Do** keep every new color token dark-mode-complete (a light value with no `.dark` counterpart is an incomplete token).

### Don't:
- **Don't** add visible borders, hairline row dividers, colored side stripes, or uppercase letter-spaced micro-labels — they read as generic AI-dashboard chrome.
- **Don't** mix severity colors — mint never appears on anything actionable, and coral never appears as mere "soon" information once it already escalated.
- **Don't** add a second coral banner to a screen that already has one; degrade the lesser condition to a gold chip instead.
- **Don't** reach for a sharp corner or a hard, high-contrast drop shadow anywhere — both read as off-system immediately.
- **Don't** introduce a new blue. The `.text-brand-600`-family static utility (`#2B7CF6`) is a Tailwind-JIT workaround for responsive contexts, not license to design with a second brand blue.
- **Don't** give category badges a palette-driven color — they intentionally read from the category's own `color`/`bg_color` fields.
