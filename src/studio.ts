import { context2d } from './canvas'
import { detectFace, type Point } from './detection'
import { construction, demoPoints, drawGuide, template, defaults, type Adjustment } from './geometry'
import { guideCount, steps, studyKeys } from './lessons'
import type { PencilStudies } from './pencil'
import type { Layer } from './export'

export type Mode = 'Foto' | 'Guías' | 'Lápiz'
export type Tool = 'hand' | 'pen' | 'eraser' | 'align' | 'sphere' | 'pins'
export type Project = {
  source: HTMLCanvasElement
  points: Point[]
  demo: boolean
  automatic: boolean
  /** El detector no pudo cargarse. No significa que falte un rostro en la foto. */
  detectorFailed?: boolean
  studies?: PencilStudies
  isolated?: boolean
}
export type Opacity = { photo: number; guide: number; study: number; ink: number }
export const opacityDefault: Opacity = { photo: 82, guide: 100, study: 100, ink: 100 }
export const initialView = { zoom: 1, x: 0, y: 0 }
export type View = typeof initialView
export type InkPoint = Point & { pressure: number; tilt?: number; azimuth?: number }
export type Stroke = { points: InkPoint[]; width: number; erase: boolean }

export function canvasOf({ width, height }: Pick<HTMLCanvasElement, 'width' | 'height'>, white = false) {
  const result = document.createElement('canvas')
  result.width = width
  result.height = height
  if (white) {
    const ctx = context2d(result)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
  }
  return result
}

/** Dibuja la imagen sobre papel blanco, reducida a un máximo de 1700 px por lado. */
export async function readPhoto(file?: Blob): Promise<HTMLCanvasElement> {
  const image = new Image()
  const url = file ? URL.createObjectURL(file) : import.meta.env.BASE_URL + 'retrato.jpg'
  try {
    image.src = url
    await image.decode()
    if (Math.min(image.naturalWidth, image.naturalHeight) < 32)
      throw new Error('La imagen es demasiado pequeña. Elige otra foto.')
    const ratio = Math.min(1, 1700 / Math.max(image.naturalWidth, image.naturalHeight))
    const source = canvasOf(
      {
        width: Math.max(1, Math.round(image.naturalWidth * ratio)),
        height: Math.max(1, Math.round(image.naturalHeight * ratio)),
      },
      true,
    )
    const ctx = context2d(source)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, source.width, source.height)
    return source
  } finally {
    if (file) URL.revokeObjectURL(url)
  }
}

/** Distingue una foto sin rostro de un detector que no se pudo descargar o iniciar. */
export async function locateFace(source: HTMLCanvasElement) {
  let detectorFailed = false
  const points = await detectFace(source).catch(() => {
    detectorFailed = true
    return null
  })
  return {
    points: points ?? template(source.width, source.height),
    automatic: !!points,
    detectorFailed,
  }
}

export async function openPhoto(file?: Blob, signal?: AbortSignal): Promise<Project> {
  const source = await readPhoto(file)
  signal?.throwIfAborted()
  if (!file) return { source, demo: true, points: demoPoints, automatic: true }
  const face = await locateFace(source)
  signal?.throwIfAborted()
  return { source, demo: false, ...face }
}

export async function studiesFor(
  source: HTMLCanvasElement,
  isolated = false,
  signal?: AbortSignal,
): Promise<PencilStudies> {
  signal?.throwIfAborted()
  const data = isolated
    ? await (await import('./isolate')).isolate(source)
    : context2d(source).getImageData(0, 0, source.width, source.height)
  signal?.throwIfAborted()
  try {
    return await new Promise<PencilStudies>((resolve, reject) => {
      const worker = new Worker(new URL('./pencil.worker.ts', import.meta.url), { type: 'module' })
      const dispose = () => {
        signal?.removeEventListener('abort', cancel)
        worker.terminate()
      }
      const cancel = () => {
        dispose()
        reject(signal?.reason)
      }
      signal?.addEventListener('abort', cancel)
      worker.onmessage = (e: MessageEvent<PencilStudies>) => {
        dispose()
        resolve(e.data)
      }
      worker.onerror = () => {
        dispose()
        reject(new Error('Error en el proceso de dibujo'))
      }
      try {
        worker.postMessage(data)
      } catch (error) {
        dispose()
        reject(error)
      }
    })
  } catch {
    signal?.throwIfAborted()
    const { renderPencil } = await import('./pencil')
    signal?.throwIfAborted()
    return renderPencil(data)
  }
}

export function paintBase(
  canvas: HTMLCanvasElement,
  project: Project,
  mode: Mode,
  step: number,
  opacity: Opacity,
  adjust: Adjustment,
  showHistory: boolean,
) {
  const ctx = context2d(canvas)
  const { source, studies, points } = project
  const { width, height } = source
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  const isDrawing = mode === 'Lápiz' || (mode === 'Guías' && step >= guideCount)
  if (isDrawing && studies) {
    const study = studies[mode === 'Lápiz' ? 'final' : studyKeys[step - guideCount]]
    ctx.putImageData(study, 0, 0)
    ctx.globalAlpha = 1 - opacity.study / 100
    ctx.fillRect(0, 0, width, height)
  } else {
    ctx.globalAlpha = mode === 'Foto' ? 1 : opacity.photo / 100
    ctx.drawImage(source, 0, 0)
  }
  ctx.globalAlpha = 1
  if (mode === 'Guías' && !isDrawing) {
    const g = construction(points, adjust)
    if (showHistory)
      for (let i = 0; i < step; i++) {
        drawGuide(ctx, g, i, (opacity.guide / 100) * (step > 3 ? 0.32 : 0.58))
      }
    drawGuide(ctx, g, step, opacity.guide / 100)
  }
}

/** Con la mina de costado, el trazo se ensancha al cruzar la dirección en que se apoya. */
function spread(a: InkPoint, b: InkPoint) {
  const tilt = ((a.tilt ?? 0) + (b.tilt ?? 0)) / 2
  if (!tilt || a === b) return 1
  const direction = Math.atan2(b.y - a.y, b.x - a.x)
  return 1 + 5 * tilt * (b.azimuth === undefined ? 1 : Math.abs(Math.sin(direction - b.azimuth)))
}

export function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, start = 0) {
  ctx.save()
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = '#282526'
  ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over'
  for (let i = start; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1] ?? stroke.points[0]
    const b = stroke.points[i]
    ctx.lineWidth =
      stroke.width * (stroke.erase ? 1 : (0.24 + (1.52 * (a.pressure + b.pressure)) / 2) * spread(a, b))
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x + 0.001, b.y)
    ctx.stroke()
  }
  ctx.restore()
}

// Las capas se codifican en serie. Un solo búfer se reutiliza en cada paso
// para mantener estable el uso de memoria de Canvas en Safari.
export function assemble(project: Project, adjust: Adjustment = defaults, strokes: Stroke[] = []) {
  const { source, points, studies } = project
  const canvas = canvasOf(source)
  const ctx = context2d(canvas)
  const { width, height } = canvas
  const g = construction(points, adjust)
  const layers: Layer[] = [
    {
      name: 'Papel blanco',
      canvas,
      kind: 'opaque',
      prepare: () => {
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, width, height)
      },
    },
    { name: 'Foto de referencia', canvas: source, kind: 'opaque' },
  ]
  steps.forEach(({ title }, i) => {
    layers.push({
      name: title,
      canvas,
      kind: i < guideCount ? 'transparent' : 'graphite',
      prepare: () => {
        ctx.clearRect(0, 0, width, height)
        if (i < guideCount) drawGuide(ctx, g, i)
        else if (studies) ctx.putImageData(studies[studyKeys[i - guideCount]], 0, 0)
      },
    })
  })
  if (strokes.length) {
    layers.push({
      name: 'Práctica',
      canvas,
      kind: 'transparent',
      prepare: () => {
        ctx.clearRect(0, 0, width, height)
        for (const stroke of strokes) paintStroke(ctx, stroke)
      },
    })
  }
  return {
    layers,
    dispose() {
      canvas.width = canvas.height = 0
    },
  }
}
