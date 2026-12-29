# Guía de correos de Bolsillo Mágico

Norma para todos los correos que manda la app: finanzas, inversiones, depósitos, arriendo, cuenta y administración.
Los PDF adjuntos siguen [PDF_SYSTEM.md](PDF_SYSTEM.md).

La plantilla es código, no una maqueta: [`supabase/functions/_shared/email.ts`](../supabase/functions/_shared/email.ts).
Ningún correo escribe su propio HTML. Si falta un bloque, se agrega ahí y queda disponible para todos.

## La idea

Un correo responde una pregunta: **qué pasó y qué tengo que hacer**. Se entiende en tres segundos, desde el teléfono, sin abrir la app.

1. **Una cifra.** Si el correo gira en torno a un número, va en el bloque azul. Máximo uno por correo; si no hay una cifra central, no hay bloque azul.
2. **Una acción.** Un solo botón, siempre azul, con el verbo de lo que hace: «Registrar mi depósito», no «Ver más».
3. **El color dice urgencia, no tema.** Un correo de inversiones y uno de arriendo se ven iguales. Solo cambia la etiqueta de estado.
4. **Nada dos veces.** Si la cifra está en el bloque azul, no se repite en la lista.

## Anatomía

Siempre en este orden. Lo marcado con * es opcional.

| Parte | Contenido |
|---|---|
| Asunto | El dato o el hecho. Hasta 75 caracteres y lo importante en los primeros 40. Sin «· Bolsillo Mágico»: el remitente ya lo dice |
| Vista previa | Lo que se lee junto al asunto en la bandeja. Agrega algo, no lo repite |
| Marca | Ícono y nombre, chicos, fuera de la tarjeta |
| Contexto y etiqueta* | De qué trata («Depósitos a plazo») y su estado («Por registrar») |
| Título | Una frase completa: «Tu tarjeta Visa cierra mañana» |
| Saludo y entrada | «Hola, Ana.» y una o dos frases |
| Bloque azul* | Etiqueta, cifra y una línea que la explica |
| Detalle* | Filas, lista, conteos o secciones con título |
| Botón* | Uno. Los correos que solo confirman algo no llevan |
| Pie | Por qué llega y cómo cambiarlo |

## Color

| Uso | Color |
|---|---|
| Fondo de página y cajas interiores | `#F4F7FB` |
| Tarjeta | `#FFFFFF` |
| Título y cifras | `#0E2A52` |
| Texto | `#4A5B75` |
| Texto secundario | `#5B6B82` |
| Bloque azul, botón y enlaces | `#1B6DD4` |

Etiquetas de estado, con la misma jerarquía de alertas de la app:

| Tono | Cuándo | Ejemplo |
|---|---|---|
| `urgent` coral | Hay que actuar hoy, o es venta o pérdida en inversiones | Atrasado, Sobre el límite |
| `soon` dorado | Hay que mirarlo pronto | Cierra pronto, Por registrar |
| `good` verde | Confirmación, compra o ganancia | Recibido, Completo |
| `info` y `neutral` | Dato sin urgencia | Mantener |

- La mayoría de los correos informativos no lleva etiqueta.
- El color nunca va solo: siempre lo acompaña una palabra o un signo.
- Texto de color usa el tono oscuro (`toneInk`), nunca el de relleno. Contraste mínimo 4,5:1.
- Sobre el azul, todo el texto es blanco.
- Las barras de categoría usan el color que la persona eligió.

## Tipografía

Títulos y cifras centrales en **Fredoka**; lo demás en **Plus Jakarta Sans**, como la app. Gmail y Outlook no cargan
fuentes web y muestran Helvetica o Arial: el diseño tiene que verse bien también así.

| Rol | Tamaño |
|---|---|
| Cifra del bloque azul | 36 px (28 o 21 si es larga, lo decide la plantilla) |
| Título | 25 px |
| Sección | 18 px |
| Botón | 16 px |
| Texto y valores | 15 px |
| Etiqueta de fila y contexto | 14 px |
| Nota y dato secundario | 13 px |
| Pie y etiqueta de estado | 12 px |

El texto de lectura no baja de 12 px. Solo un ticker de 4 o 5 letras dentro de su cuadro usa 11.

## Forma

- Tarjeta de 560 px como máximo, 100% en el teléfono. Esquinas: 22 tarjeta, 18 bloque azul, 14 cajas y botón.
- Sin líneas, bordes, sombras ni franjas de color. Los grupos se separan con espacio y con la caja gris.
- Sin texto en mayúsculas sostenidas.
- Sin emojis ni íconos decorativos. **Gmail no muestra SVG**, así que tampoco SVG en línea.
- Imágenes: solo el ícono de la app y el de la marca (Netflix, NVIDIA). Sin imágenes, el correo se entiende igual.
- Las barras no se cortan en 100%: si algo se pasó del límite, el exceso se ve.

## Bloques

| Función | Para qué |
|---|---|
| `hero` | La cifra del correo, con barra opcional |
| `rows` | Dato y valor: «Tasa del período, 0,34%» |
| `list` | Cosas con nombre: cobros, acciones, categorías |
| `stats` | Hasta tres conteos en columnas |
| `section` | Título de sección, con una línea opcional |
| `text` | Párrafo. Recibe HTML: escapa con `esc()` o `b()` |
| `small` | Aclaraciones dentro de la tarjeta |

## Texto

- Tuteo, frases cortas, el hecho primero. «Superaste tu presupuesto por $120.000», no «Alerta de presupuesto».
- Sin culpa ni alarma: nada de «olvidaste», «URGENTE» ni signos de exclamación.
- Sin jerga: «tasa del período», no «spread»; «puntos», no «pb».
- Si no hay nada que hacer, se dice en el título: «Hoy no hay nada urgente».
- Si falta un dato, la fila no aparece. Nunca un $0 que engañe.
- Al arrendatario nunca le llegan dirección, datos bancarios, multa ni notas internas.

Formatos, siempre con las funciones de la plantilla:

| Dato | Se ve | Función |
|---|---|---|
| Pesos | `$1.840.000` | `clp`, `clpSigned` |
| Dólares | `US$1.852,22` | `usd`, `usdSigned` |
| Porcentaje | `−8,4%` | `pct`, `pctSigned` |
| Fecha | `5 de enero`, `lunes 5 de enero` | `dayMonth`, `dayLong` |

## Todos los correos

| Correo | Asunto de ejemplo | Bloque azul | Etiqueta |
|---|---|---|---|
| Cierre de tarjeta | Tu tarjeta Visa BCI cierra mañana: llevas $842.500 | Gastado en el período | Cierra pronto |
| Presupuesto cerca | Te quedan $150.000 de tu presupuesto de diciembre | Gastado, con barra | Cerca del límite |
| Presupuesto superado | Superaste tu presupuesto de diciembre por $120.000 | Gastado, con barra | Sobre el límite |
| Pagos de hoy | Hoy se cobran 3 pagos: $47.480 | Total del día | Hoy |
| Pagos atrasados | Faltan 3 pagos por registrar ($47.480) | Total por registrar | Atrasado |
| Resumen del mes | Tu noviembre: gastaste $1.280.000 | Gasto del mes | |
| Depósito vencido | Ganaste $1.139 en tu depósito de Banco de Chile: regístralo | Intereses | Por registrar |
| Acciones, diario | Hoy conviene comprar NVDA, y hay 3 señales por revisar | Decisión del día | |
| Acciones, semanal | Tu semana: comprar NVDA y vender MELI | Resultado de 7 días | |
| Caída fuerte | Tu cartera bajó 8,4% hoy: qué pasó y cómo te afecta | Cambio del día | |
| Decisión de la Fed | La Fed decide su tasa el 27 de enero | Fecha | |
| Reajuste del arriendo | El arriendo sube a $408.400 en enero de 2027 | Renta nueva | |
| Arrendatario (7) y dueña (1) | Arriendo de enero: $400.000 | Monto, si hay uno solo | Según el caso |
| Solicitudes de acceso | 2 solicitudes nuevas de acceso | Pendientes, si hay más | |
| Invitación y cambio de clave | Cambia tu clave de Bolsillo Mágico | | |

## Cómo se trabaja

| Qué | Dónde |
|---|---|
| Plantilla común | `supabase/functions/_shared/email.ts` |
| Contenido de cada aviso | `supabase/functions/notify-*/template.ts` (función pura, con datos de muestra) |
| Datos y envío | `supabase/functions/notify-*/index.ts` y `_shared/send.ts` |
| Arriendo | `lib/tenant-mail.ts` (usa la misma plantilla; lo envía Next) |
| Invitación y clave | `supabase/email-templates/build.ts` genera los HTML, que se pegan a mano en Supabase |

Ver todos con datos inventados, en ancho de computador y de teléfono:

```bash
EMAIL_PREVIEW=/tmp/correos.html npx vitest run lib/emails.test.ts && open /tmp/correos.html
```

`lib/emails.test.ts` revisa en cada correo: largo del asunto, un título, un bloque azul y un botón como máximo, sin emojis,
SVG, mayúsculas ni bordes, tamaños de letra y escape de lo que escriben las personas. Un correo nuevo se suma a esa lista.

**Publicar:** subir a `main` actualiza solo los correos del arriendo. Los avisos se despliegan aparte
(`supabase functions deploy notify-…`), conservando el valor de `verify_jwt` que cada función ya tiene. Si cambia
`_shared/`, hay que desplegar todas.
