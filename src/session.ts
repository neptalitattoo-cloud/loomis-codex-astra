import { keepSketch, type Drawing, type Engine, type Sketch } from './engines'
import { defaults, type Adjustment } from './geometry'
import { steps } from './lessons'
import type { PencilStudies } from './pencil'
import type { Binary, SavedPhoto, SavedSketch, Snapshot } from './persistence'
import {
  opacityDefault,
  openPhoto,
  readPhoto,
  type Mode,
  type Opacity,
  type Project,
  type Stroke,
} from './studio'

/** Todo lo que pertenece al trabajo en curso. La interfaz (diálogos, zoom) va aparte. */
export type Session = {
  project?: Project
  /** Grafito local. Se conserva aunque haya un dibujo externo activo. */
  local?: PencilStudies
  studyFailed: boolean
  engine: Engine
  sketch?: Sketch
  step: number
  mode: Mode
  opacity: Opacity
  adjust: Adjustment
  history: boolean
  grid: boolean
  mirror: boolean
  strokes: Stroke[]
  future: Stroke[]
}

export const emptySession: Session = {
  studyFailed: false,
  engine: 'local',
  step: 0,
  mode: 'Guías',
  opacity: opacityDefault,
  adjust: defaults,
  history: true,
  grid: false,
  mirror: false,
  strokes: [],
  future: [],
}

type Settings = Pick<
  Session,
  'step' | 'mode' | 'opacity' | 'adjust' | 'history' | 'grid' | 'mirror' | 'studyFailed'
>
type Face = Pick<Project, 'points' | 'automatic' | 'detectorFailed'>
export type Action =
  | { type: 'open'; project: Project; saved?: Partial<Session> }
  | { type: 'set'; patch: Partial<Settings> }
  | { type: 'face'; source: HTMLCanvasElement; face: Face }
  | { type: 'studies'; source: HTMLCanvasElement; studies: PencilStudies; isolated: boolean }
  | { type: 'studyFailed'; source: HTMLCanvasElement }
  | { type: 'drawing'; source: HTMLCanvasElement; drawing: Drawing }
  | { type: 'local' }
  | { type: 'stroke'; stroke: Stroke }
  | { type: 'undo' | 'redo' | 'clear' }

/** Un resultado que llega tarde, de una foto ya sustituida, nunca cambia la sesión. */
export function reduce(session: Session, action: Action): Session {
  const { project, strokes, future } = session
  if ('source' in action && action.source !== project?.source) return session
  switch (action.type) {
    case 'open':
      // En la primera carga se respeta la vista o el paso elegidos mientras se esperaba.
      return { ...(project ? emptySession : session), ...action.saved, project: action.project }
    case 'set':
      return { ...session, ...action.patch }
    case 'face':
      return {
        ...session,
        project: { ...project!, ...action.face },
        // Las correcciones hechas sobre la plantilla no sirven para el rostro detectado.
        adjust: action.face.automatic ? defaults : session.adjust,
      }
    case 'studies': {
      const { studies, isolated } = action
      const visible = session.engine === 'local' ? studies : project!.studies
      return {
        ...session,
        local: studies,
        studyFailed: false,
        project: { ...project!, isolated, studies: visible },
      }
    }
    case 'studyFailed':
      return { ...session, studyFailed: !session.project?.studies }
    case 'drawing': {
      const { studies, sketch } = action.drawing
      return {
        ...session,
        engine: sketch.settings.provider,
        sketch,
        studyFailed: false,
        project: { ...project!, studies },
      }
    }
    case 'local':
      return {
        ...session,
        engine: 'local',
        sketch: undefined,
        project: project && { ...project, studies: session.local },
      }
    case 'stroke':
      return { ...session, strokes: [...strokes, action.stroke], future: [] }
    case 'undo':
      return strokes.length
        ? { ...session, strokes: strokes.slice(0, -1), future: [...future, strokes.at(-1)!] }
        : session
    case 'redo':
      return future.length
        ? { ...session, strokes: [...strokes, future.at(-1)!], future: future.slice(0, -1) }
        : session
    case 'clear':
      return { ...session, strokes: [], future: [] }
  }
}

/** Hay algo propio que perder: una foto, trazos, correcciones o un dibujo externo. */
export function hasWork({ project, strokes, adjust, sketch }: Session) {
  return !!project && (!project.demo || !!strokes.length || adjust !== defaults || !!sketch)
}

async function binary(blob: Blob): Promise<Binary> {
  return { type: blob.type, bytes: await blob.arrayBuffer() }
}

// La foto y el dibujo se codifican una vez. Repetir el mismo objeto indica al
// guardado que no han cambiado y evita reescribir varios megabytes.
const images = new WeakMap<HTMLCanvasElement, Promise<Binary>>()
const photos = new WeakMap<Project['points'], SavedPhoto>()
const sketches = new WeakMap<Sketch, SavedSketch>()
const demo: SavedPhoto = { demo: true }

function encode(source: HTMLCanvasElement) {
  let image = images.get(source)
  if (!image) {
    // PNG sin pérdida: el estudio recuperado será idéntico. Tampoco lleva metadatos.
    image = new Promise<Blob>((resolve, reject) => {
      source.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Sin memoria'))), 'image/png')
    }).then(binary)
    images.set(source, image)
    image.catch(() => images.delete(source))
  }
  return image
}

export async function snapshotOf(session: Session): Promise<Snapshot | undefined> {
  const { project, sketch, step, mode, opacity, adjust, history, grid, mirror, strokes } = session
  if (!project) return
  const { source, points, automatic } = project
  let photo = project.demo ? demo : photos.get(points)
  if (!photo) {
    photo = { demo: false, image: await encode(source), points, automatic }
    photos.set(points, photo)
  }
  let drawing = sketch && sketches.get(sketch)
  if (sketch && !drawing) {
    drawing = { settings: sketch.settings, image: await binary(sketch.image) }
    sketches.set(sketch, drawing)
  }
  const isolated = !!project.isolated
  const view = { step, mode, opacity, adjust, history, grid, mirror, isolated }
  return { photo, sketch: drawing, view, strokes }
}

/** Reconstruye la foto y el estado. Los estudios se vuelven a calcular en el dispositivo. */
export async function restore({ photo, sketch, view, strokes }: Snapshot, signal: AbortSignal) {
  let project: Project
  if (photo.demo) project = await openPhoto(undefined, signal)
  else {
    const { image, points, automatic } = photo
    const source = await readPhoto(new Blob([image.bytes], { type: image.type }))
    signal.throwIfAborted()
    images.set(source, Promise.resolve(image))
    photos.set(points, photo)
    project = { source, demo: false, points, automatic }
  }
  const { isolated, step, opacity, adjust, ...settings } = view
  project.isolated = isolated
  const saved: Partial<Session> = {
    ...settings,
    step: Math.min(steps.length - 1, Math.max(0, Math.trunc(step) || 0)),
    opacity: { ...opacityDefault, ...opacity },
    // Conserva la identidad de los valores iniciales si no había correcciones.
    adjust: JSON.stringify(adjust) === JSON.stringify(defaults) ? defaults : { ...defaults, ...adjust },
    strokes,
  }
  if (sketch) {
    const { settings, image } = sketch
    const drawing = { settings, image: new Blob([image.bytes], { type: image.type }) }
    keepSketch(project.source, drawing)
    sketches.set(drawing, sketch)
    saved.sketch = drawing
    saved.engine = settings.provider
  }
  return { project, saved }
}
