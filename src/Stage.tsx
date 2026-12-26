import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  Eraser,
  FlipHorizontal2,
  Grid3X3,
  Hand,
  Maximize,
  Minimize,
  Minus,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Scan,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import type { Actions } from './actions'
import { context2d } from './canvas'
import { IconButton } from './Controls'
import { clamp, construction, distance, handles, offsetPin, pinNames, type Adjustment } from './geometry'
import type { Point } from './detection'
import { PalmGuard, posture } from './pointers'
import type { Session } from './session'
import {
  initialView,
  paintBase,
  paintStroke,
  type InkPoint,
  type Stroke,
  type Tool,
  type View,
} from './studio'
import { guideCount } from './lessons'

interface StageProps {
  session: Session
  tool: Tool
  size: number
  focus: boolean
  /** Al cambiar, la foto vuelve a encajarse en pantalla. */
  fit: number
  /** Queda detrás del menú de pasos: fuera del alcance del teclado y del lector. */
  covered: boolean
  actions: Actions
}

type Gesture = {
  start: Point
  view: View
  adjust: Adjustment
  dist?: number
  stroke?: Stroke
  pin?: string
  /** Se ha movido lo bastante como para no ser un toque. */
  dragged?: boolean
}
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

// El zoom y el desplazamiento viven aquí: mover el lienzo no vuelve a pintar el resto.
export const Stage = memo(function Stage(props: StageProps) {
  const { session, tool, size, focus, fit, covered, actions } = props
  const { project, mode, step, opacity, adjust, history, strokes, mirror, grid } = session
  const { changeTool, set } = actions
  const [view, setView] = useState(initialView)
  const panel = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const palm = useRef(new PalmGuard())
  const lastTap = useRef<{ time: number; position: Point } | null>(null)
  const active = useRef<Gesture | null>(null)
  /** Trazos que ya están en el lienzo, y de qué foto. */
  const painted = useRef<{ source?: HTMLCanvasElement; strokes: Stroke[] }>({ strokes: [] })
  /** Trazo recién terminado: se pintó mientras se dibujaba. */
  const live = useRef<Stroke | null>(null)
  const drawing = tool === 'pen' || tool === 'eraser'
  const adjusting = tool === 'align' || tool === 'sphere' || tool === 'pins'
  const pins = tool === 'pins' && project ? handles(construction(project.points, adjust), step) : []
  const source = project?.source
  const { width = 4, height = 5 } = source ?? {}
  const showsStudy = mode === 'Lápiz' || (mode === 'Guías' && step >= guideCount)

  function redraw() {
    if (!ink.current) return
    const ctx = context2d(ink.current)
    ctx.clearRect(0, 0, width, height)
    strokes.forEach((s) => paintStroke(ctx, s))
    painted.current = { source, strokes }
  }
  useLayoutEffect(() => {
    if (project && base.current) paintBase(base.current, project, mode, step, opacity, adjust, history)
  }, [project, step, mode, opacity, adjust, history])
  // Un trazo nuevo se suma a los anteriores. Solo se repinta todo si alguno
  // desaparece (deshacer, borrar) o si cambia la foto.
  useLayoutEffect(() => {
    if (!ink.current) return
    const previous = painted.current
    const kept =
      previous.source === source &&
      previous.strokes.length <= strokes.length &&
      previous.strokes.every((s, i) => s === strokes[i])
    if (kept) {
      const ctx = context2d(ink.current)
      for (const s of strokes.slice(previous.strokes.length)) if (s !== live.current) paintStroke(ctx, s)
      painted.current = { source, strokes }
    } else redraw()
    live.current = null
    // redraw solo depende de estos mismos valores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, source])
  useLayoutEffect(() => setView(initialView), [source, fit])

  function cameraZoom(zoom: number, position?: Point, original = view, start = position) {
    zoom = clamp(zoom, 0.5, 5)
    const b = panel.current!.getBoundingClientRect()
    const anchorX = (start?.x ?? b.x + b.width / 2) - b.x - b.width / 2
    const anchorY = (start?.y ?? b.y + b.height / 2) - b.y - b.height / 2
    const nextX =
      anchorX -
      ((anchorX - original.x) * zoom) / original.zoom +
      (position && start ? position.x - start.x : 0)
    const nextY =
      anchorY -
      ((anchorY - original.y) * zoom) / original.zoom +
      (position && start ? position.y - start.y : 0)
    setView({
      zoom,
      x: clamp(nextX, -b.width * zoom * 0.65, b.width * zoom * 0.65),
      y: clamp(nextY, -b.height * zoom * 0.65, b.height * zoom * 0.65),
    })
  }
  // React registra «wheel» como pasivo y el pellizco del trackpad ampliaría la página.
  const zoomTo = useRef(cameraZoom)
  const zoomNow = useRef(view.zoom)
  useLayoutEffect(() => {
    zoomTo.current = cameraZoom
    zoomNow.current = view.zoom
  })
  useEffect(() => {
    const element = panel.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const position = { x: e.clientX, y: e.clientY }
      zoomTo.current(zoomNow.current * Math.exp(-e.deltaY * 0.0015), position)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [])

  const point = (e: PointerEvent): InkPoint => {
    const rect = base.current!.getBoundingClientRect()
    const u = (e.clientX - rect.x) / rect.width
    const pen = e.pointerType === 'pen'
    return {
      x: (mirror ? 1 - u : u) * width,
      y: ((e.clientY - rect.y) * height) / rect.height,
      pressure: pen ? Math.max(0.05, e.pressure) : 0.5,
      ...(pen && posture(e, mirror)),
    }
  }
  /** Otro contacto toma el control: el gesto en curso se abandona sin dejar rastro. */
  function abandon() {
    if (active.current?.stroke) redraw()
    if (active.current?.dragged) actions.setDragging(false)
    active.current = null
  }
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!project || e.button !== 0 || !base.current || !ink.current) return
    const now = performance.now()
    const fingers = pointers.current
    if (e.pointerType === 'pen') {
      palm.current.touchdown(e.pointerId, now)
      // La palma pudo llegar antes. Se retira su marca y deja de contar como dedo.
      abandon()
      fingers.clear()
    } else if (e.pointerType === 'touch' && palm.current.ignoresTouch(now)) return
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // El contacto terminó antes de procesarse. El gesto sigue siendo válido.
    }
    const start = { x: e.clientX, y: e.clientY }
    fingers.set(e.pointerId, start)
    if (fingers.size > 1) {
      abandon()
      const [a, b] = [...fingers.values()]
      active.current = { start: midpoint(a, b), view, adjust, dist: Math.max(distance(a, b), 5) }
      return
    }
    const gesture: Gesture = { start, view, adjust }
    if (tool === 'pins') {
      const hit = point(e.nativeEvent)
      const nearest = [...pins].sort((a, b) => distance(a.point, hit) - distance(b.point, hit))[0]
      if (
        nearest &&
        distance(nearest.point, hit) < (24 * width) / base.current.getBoundingClientRect().width
      )
        gesture.pin = nearest.key
    }
    if (drawing && (e.pointerType !== 'touch' || !palm.current.seen)) {
      gesture.stroke = {
        width: (size * (tool === 'eraser' ? 6 : 1) * width) / 520,
        points: [point(e.nativeEvent)],
        erase: tool === 'eraser',
      }
      paintStroke(context2d(ink.current), gesture.stroke)
    }
    active.current = gesture
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'pen') palm.current.pen(performance.now())
    const gesture = active.current
    if (!gesture || !pointers.current.has(e.pointerId) || !base.current) return
    const pos = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, pos)
    if (gesture.dist) {
      const [a, b] = [...pointers.current.values()]
      if (a && b)
        cameraZoom(
          (gesture.view.zoom * distance(a, b)) / gesture.dist,
          midpoint(a, b),
          gesture.view,
          gesture.start,
        )
    } else if (gesture.stroke) {
      const last = gesture.stroke.points.length
      const samples = e.nativeEvent.getCoalescedEvents?.()
      if (samples?.length) for (const sample of samples) gesture.stroke.points.push(point(sample))
      else gesture.stroke.points.push(point(e.nativeEvent))
      paintStroke(context2d(ink.current!), gesture.stroke, last)
    } else if (adjusting) {
      if (!gesture.dragged && distance(gesture.start, pos) > 4 && (tool !== 'pins' || gesture.pin)) {
        gesture.dragged = true
        actions.setDragging(true)
      }
      const scale = width / base.current.getBoundingClientRect().width
      const dx = (pos.x - gesture.start.x) * scale * (mirror ? -1 : 1)
      const dy = (pos.y - gesture.start.y) * scale
      const orig = gesture.adjust
      if (tool === 'pins') {
        if (gesture.pin) set({ adjust: offsetPin(orig, gesture.pin, dx, dy) })
      } else if (tool === 'sphere') {
        const { angle } = construction(project!.points, orig)
        const cx = orig.cx + dx * Math.cos(angle) + dy * Math.sin(angle)
        const cy = orig.cy + dy * Math.cos(angle) - dx * Math.sin(angle)
        set({ adjust: { ...orig, cx, cy } })
      } else set({ adjust: { ...orig, x: orig.x + dx, y: orig.y + dy } })
    } else if (tool === 'hand') cameraZoom(gesture.view.zoom, pos, gesture.view, gesture.start)
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    palm.current.release(e.pointerId, performance.now())
    if (!pointers.current.delete(e.pointerId)) return
    const gesture = active.current
    if (gesture?.dragged) actions.setDragging(false)
    if (gesture && !gesture.dist && tool === 'hand' && e.type === 'pointerup') {
      const position = { x: e.clientX, y: e.clientY }
      const time = performance.now()
      const prev = lastTap.current
      if (distance(gesture.start, position) < 6) {
        if (prev && time - prev.time < 330 && distance(position, prev.position) < 25) {
          setView(initialView)
          lastTap.current = null
        } else lastTap.current = { position, time }
      }
    }
    const stroke = gesture?.stroke
    if (stroke && e.type !== 'pointercancel') {
      live.current = stroke
      actions.addStroke(stroke)
    } else if (stroke) redraw()
    active.current = null
  }
  function nudge(e: KeyboardEvent, key: string) {
    const arrow = arrows[e.key]
    if (!arrow) return
    // Evita que las flechas cambien también de paso.
    e.preventDefault()
    const amount = e.shiftKey ? 10 : 2
    const dx = arrow[0] * amount * (mirror ? -1 : 1)
    set({ adjust: offsetPin(adjust, key, dx, arrow[1] * amount) })
  }

  const waiting = !project
    ? 'Preparando el retrato…'
    : showsStudy && !project.studies && !session.studyFailed && 'Preparando el dibujo…'
  return (
    <section className="studio" aria-label="Lienzo de retrato" inert={covered}>
      <div
        className={'viewport tool-' + tool}
        ref={panel}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
      >
        {project && (
          <div
            className="paper"
            style={
              {
                '--ratio': width / height,
                transform:
                  'translate(' +
                  view.x +
                  'px,' +
                  view.y +
                  'px) scale(' +
                  (mirror ? -view.zoom : view.zoom) +
                  ',' +
                  view.zoom +
                  ')',
              } as CSSProperties
            }
          >
            <canvas
              ref={base}
              role="img"
              aria-label="Foto y construcción"
              data-detection={project.demo ? 'demo' : project.automatic ? 'detected' : 'manual'}
            />
            <canvas
              ref={ink}
              role="img"
              aria-label="Práctica"
              width={width}
              height={height}
              style={{ opacity: mode === 'Foto' ? 0 : opacity.ink / 100 }}
            />
            {grid && <div className="grid-lines" />}
            {pins.map(({ key, point: p }) => (
              <button
                key={key}
                className="pin"
                data-pin={key}
                aria-label={pinNames[key] + '. Mueve con las flechas'}
                onKeyDown={(e) => nudge(e, key)}
                style={{
                  left: (p.x / width) * 100 + '%',
                  top: (p.y / height) * 100 + '%',
                  transform: 'translate(-50%,-50%) scale(' + 1 / view.zoom + ')',
                }}
              />
            ))}
          </div>
        )}
      </div>
      <div role="status">{waiting && <div className="loading">{waiting}</div>}</div>
      {showsStudy && session.studyFailed && (
        <div className="loading failed" role="alert">
          No se pudo preparar el dibujo.
          <button className="secondary" onClick={actions.retryStudies}>
            <RotateCcw />
            Reintentar dibujo
          </button>
        </div>
      )}
      <div className="tools floating">
        <IconButton label="Mover lienzo" active={tool === 'hand'} onClick={() => changeTool('hand')}>
          <Hand />
        </IconButton>
        <IconButton
          label="Lápiz de práctica"
          active={tool === 'pen'}
          onClick={() => changeTool(tool === 'pen' ? 'hand' : 'pen')}
        >
          <Pencil />
        </IconButton>
        <IconButton
          label="Goma de borrar"
          active={tool === 'eraser'}
          onClick={() => changeTool(tool === 'eraser' ? 'hand' : 'eraser')}
        >
          <Eraser />
        </IconButton>
        <div className="divider" />
        <IconButton label="Cuadrícula" active={grid} onClick={() => set({ grid: !grid })}>
          <Grid3X3 />
        </IconButton>
        <IconButton label="Modo espejo" active={mirror} onClick={() => set({ mirror: !mirror })}>
          <FlipHorizontal2 />
        </IconButton>
        <IconButton
          label={focus ? 'Salir del modo enfoque' : 'Modo enfoque'}
          onClick={actions.toggleFocus}
        >
          {focus ? <Minimize /> : <Maximize />}
        </IconButton>
      </div>
      {drawing ? (
        <div className="brush floating">
          <span className="brush-width" style={{ width: Math.min(18, size * 1.5 + 2) }} />
          <input
            type="range"
            min="1"
            max="10"
            aria-label="Grosor del lápiz"
            value={size}
            onChange={(e) => actions.setSize(+e.target.value)}
            style={{ '--value': ((size - 1) / 9) * 100 + '%' } as CSSProperties}
          />
          <div className="divider" />
          <IconButton label="Deshacer" disabled={!strokes.length} onClick={actions.undo}>
            <Undo2 />
          </IconButton>
          <IconButton label="Rehacer" disabled={!session.future.length} onClick={actions.redo}>
            <Redo2 />
          </IconButton>
          <IconButton
            label="Borrar práctica"
            disabled={!strokes.length}
            onClick={() => actions.open('clear')}
          >
            <Trash2 />
          </IconButton>
          <IconButton label="Terminar práctica" onClick={() => changeTool('hand')}>
            <X />
          </IconButton>
        </div>
      ) : (
        <div className="zoom floating">
          <IconButton
            label="Alejar"
            disabled={view.zoom <= 0.5}
            onClick={() => cameraZoom(view.zoom - 0.25)}
          >
            <Minus />
          </IconButton>
          <button
            className="zoom-num"
            aria-label="Restablecer zoom"
            onClick={() => setView(initialView)}
          >
            {Math.round(view.zoom * 100)}%
          </button>
          <IconButton
            label="Acercar"
            disabled={view.zoom >= 5}
            onClick={() => cameraZoom(view.zoom + 0.25)}
          >
            <Plus />
          </IconButton>
          <div className="divider" />
          <IconButton label="Encajar en pantalla" onClick={() => setView(initialView)}>
            <Scan />
          </IconButton>
        </div>
      )}
    </section>
  )
})
