import { context2d } from './canvas'
import { detectFace, type Point } from './detection'
import type { PencilStudies } from './pencil'
import { canvasOf, studiesFor, type Project } from './studio'

// Comisuras de los ojos, puente y base de la nariz, boca y mentón.
const anchors = [33, 133, 362, 263, 168, 2, 61, 291, 152]
type Transform = [number, number, number, number, number, number]

/** Ajuste de semejanza por mínimos cuadrados, sin deformar ni reflejar la cara. */
export function faceTransform(drawing: Point[], photo: Point[]): Transform | null {
  let x = 0,
    y = 0,
    u = 0,
    v = 0
  for (const id of anchors) {
    if (!drawing[id] || !photo[id]) return null
    x += drawing[id].x
    y += drawing[id].y
    u += photo[id].x
    v += photo[id].y
  }
  x /= anchors.length
  y /= anchors.length
  u /= anchors.length
  v /= anchors.length

  let dot = 0,
    cross = 0,
    source = 0,
    target = 0
  for (const id of anchors) {
    const dx = drawing[id].x - x,
      dy = drawing[id].y - y
    const du = photo[id].x - u,
      dv = photo[id].y - v
    dot += dx * du + dy * dv
    cross += dx * dv - dy * du
    source += dx * dx + dy * dy
    target += du * du + dv * dv
  }
  const a = dot / source,
    b = cross / source
  const scale = Math.hypot(a, b)
  // Una detección espuria, un cambio de pose o una cara reflejada no
  // justifican mover el dibujo. Comparamos el error con el tamaño del rostro.
  const error = target - (a * dot + b * cross)
  if (!(
    scale >= 0.4 &&
    scale <= 2.5 &&
    Math.abs(Math.atan2(b, a)) < Math.PI / 4 &&
    error < 0.04 * target
  ))
    return null
  return [a, b, -b, a, u - a * x + b * y, v - b * x - a * y]
}

/** Quita el tinte del papel sin perder la presión de los trazos finos. */
function normalizePaper({ data }: ImageData) {
  const tones = new Uint32Array(256)
  let colored = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 24) colored++
    data[i] = 0.299 * r + 0.587 * g + 0.114 * b
    tones[data[i]]++
  }
  // Sólo ajustamos el blanco si predomina un gris claro muy uniforme.
  // Ignoramos el margen blanco que hemos añadido al encajar el dibujo.
  let white = 248
  let peak = (data.length / 4) * 0.025
  for (let tone = 225; tone < 252; tone++) {
    if (tones[tone] > peak) {
      peak = tones[tone]
      white = tone - 3
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = (255 * data[i]) / white
  }
  return colored > (data.length / 4) * 0.05
}

export async function externalStudies(
  project: Project,
  blob: Blob,
  signal: AbortSignal,
): Promise<PencilStudies> {
  signal.throwIfAborted()
  const image = new Image()
  const url = URL.createObjectURL(blob)
  const stop = () => image.removeAttribute('src')
  signal.addEventListener('abort', stop, { once: true })
  const canvas = canvasOf(project.source, true)
  try {
    image.src = url
    await image.decode().catch(() => {
      signal.throwIfAborted()
      throw new Error(
        'No se pudo abrir el dibujo recibido. Comprueba que sea un PNG, JPEG o WebP válido.',
      )
    })
    signal.throwIfAborted()
    const { width, height } = canvas
    const ctx = context2d(canvas)
    const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
    const w = image.naturalWidth * scale,
      h = image.naturalHeight * scale
    const draw = () => ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h)
    draw()
    if (project.automatic) {
      const points = await detectFace(canvas).catch(() => null)
      signal.throwIfAborted()
      const transform = points && faceTransform(points, project.points)
      if (transform) {
        ctx.fillRect(0, 0, width, height)
        ctx.setTransform(...transform)
        draw()
        ctx.resetTransform()
      }
    }
    const pixels = ctx.getImageData(0, 0, width, height)
    const colored = normalizePaper(pixels)
    ctx.putImageData(pixels, 0, 0)
    const studies = await studiesFor(canvas, false, signal)
    signal.throwIfAborted()
    // Si el servidor devolvió color, damos más peso al grafito del motor.
    // En un boceto conservamos sobre todo el detalle del lápiz recibido.
    const weight = colored ? 0.85 : 0.2
    const final = studies.final.data
    for (let i = 0; i < final.length; i += 4) {
      const tone = pixels.data[i]
      final[i] = final[i + 1] = final[i + 2] = tone === 255 ? 255 : tone + (final[i] - tone) * weight
    }
    return studies
  } finally {
    signal.removeEventListener('abort', stop)
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}
