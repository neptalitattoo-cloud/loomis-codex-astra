import {
  useLayoutEffect,
  useRef,
  type CSSProperties,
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
  Scan,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { IconButton } from './Controls'
import { clamp, construction, distance, handles, offsetPin, type Adjustment } from './geometry'
import type { Point } from './detection'
import {
  initialView,
  paintBase,
  paintStroke,
  type Mode,
  type Opacity,
  type Project,
  type Stroke,
  type Tool,
  type View,
} from './studio'
import { guideCount } from './lessons'

interface StageProps {
  project?: Project
  mode: Mode
  step: number
  opacity: Opacity
  adjust: Adjustment
  setAdjust: (value: Adjustment) => void
  tool: Tool
  changeTool: (t: Tool) => void
  history: boolean
  strokes: Stroke[]
  add: (s: Stroke) => void
  undo: () => void
  redo: () => void
  canRedo: boolean
  resetInk: () => void
  mirror: boolean
  toggleMirror: () => void
  grid: boolean
  toggleGrid: () => void
  view: View
  setView: (v: View) => void
  focus: boolean
  toggleFocus: () => void
  size: number
  setSize: (s: number) => void
}

type Gesture = {
  start: Point
  view: View
  adjust: Adjustment
  dist?: number
  stroke?: Stroke
  pin?: string
  pen?: boolean
}
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function Stage({
  project,
  mode,
  step,
  opacity,
  adjust,
  setAdjust,
  tool,
  changeTool,
  history,
  strokes,
  add,
  undo,
  redo,
  canRedo,
  resetInk,
  mirror,
  toggleMirror,
  grid,
  toggleGrid,
  view,
  setView,
  focus,
  toggleFocus,
  size,
  setSize,
}: StageProps) {
  const panel = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLCanvasElement>(null)
  const ink = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const lastTap = useRef<{ time: number; position: Point } | null>(null)
  const active = useRef<Gesture | null>(null)
  const drawing = tool === 'pen' || tool === 'eraser'
  const adjusting = tool === 'align' || tool === 'sphere' || tool === 'pins'
  const pins = tool === 'pins' && project ? handles(construction(project.points, adjust), step) : []
  const { width = 4, height = 5 } = project?.source ?? {}
  const redraw = () => {
    if (!ink.current) return
    const ctx = ink.current.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    strokes.forEach((s) => paintStroke(ctx, s))
  }
  useLayoutEffect(() => {
    if (project && base.current) paintBase(base.current, project, mode, step, opacity, adjust, history)
  }, [project, step, mode, opacity, adjust, history])
  useLayoutEffect(() => {
    if (!ink.current) return
    const ctx = ink.current.getContext('2d')!
    ctx.clearRect(0, 0, width, height)
    strokes.forEach((s) => paintStroke(ctx, s))
  }, [strokes, width, height])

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
  const point = (e: ReactPointerEvent | PointerEvent) => {
    const rect = base.current!.getBoundingClientRect()
    const u = (e.clientX - rect.x) / rect.width
    return {
      x: (mirror ? 1 - u : u) * width,
      y: ((e.clientY - rect.y) * height) / rect.height,
      pressure: e.pointerType === 'pen' ? Math.max(0.05, e.pressure) : 0.5,
    }
  }
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!project || e.button !== 0 || !base.current || !ink.current) return
    if (e.pointerType === 'touch' && active.current?.pen) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const start = { x: e.clientX, y: e.clientY }
    const fingers = pointers.current
    fingers.set(e.pointerId, start)
    if (fingers.size > 1) {
      if (active.current?.stroke) redraw()
      const [a, b] = [...fingers.values()]
      active.current = { start: midpoint(a, b), view, adjust, dist: Math.max(distance(a, b), 5) }
      return
    }
    const gesture: Gesture = { start, view, adjust, pen: e.pointerType === 'pen' }
    if (tool === 'pins') {
      const hit = point(e)
      const nearest = pins.sort((a, b) => distance(a.point, hit) - distance(b.point, hit))[0]
      if (
        nearest &&
        distance(nearest.point, hit) < (24 * width) / base.current.getBoundingClientRect().width
      )
        gesture.pin = nearest.key
    }
    if (drawing) {
      const p = point(e)
      const brush = {
        width: (size * (tool === 'eraser' ? 6 : 1) * width) / 520,
        points: [p],
        erase: tool === 'eraser',
      }
      gesture.stroke = brush
      paintStroke(ink.current.getContext('2d')!, brush)
    }
    active.current = gesture
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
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
      else gesture.stroke.points.push(point(e))
      paintStroke(ink.current!.getContext('2d')!, gesture.stroke, last)
    } else if (adjusting) {
      const scale = width / base.current.getBoundingClientRect().width
      const dx = (pos.x - gesture.start.x) * scale * (mirror ? -1 : 1)
      const dy = (pos.y - gesture.start.y) * scale
      const orig = gesture.adjust
      if (tool === 'pins') {
        if (gesture.pin) setAdjust(offsetPin(orig, gesture.pin, dx, dy))
      } else if (tool === 'sphere') {
        const { angle } = construction(project!.points, orig)
        setAdjust({
          ...orig,
          cx: orig.cx + dx * Math.cos(angle) + dy * Math.sin(angle),
          cy: orig.cy + dy * Math.cos(angle) - dx * Math.sin(angle),
        })
      } else setAdjust({ ...orig, x: orig.x + dx, y: orig.y + dy })
    } else cameraZoom(gesture.view.zoom, pos, gesture.view, gesture.start)
  }
  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    const gesture = active.current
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
    const stroke = active.current?.stroke
    if (stroke && e.type !== 'pointercancel') add(stroke)
    else if (stroke) redraw()
    active.current = null
  }

  return (
    <section className="studio" aria-label="Lienzo de retrato">
      <div
        className={'viewport tool-' + tool}
        ref={panel}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onWheel={(e) =>
          cameraZoom(view.zoom * Math.exp(-e.deltaY * 0.0015), { x: e.clientX, y: e.clientY })
        }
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
              aria-label="Foto y construcción"
              data-detection={project.demo ? 'demo' : project.automatic ? 'detected' : 'manual'}
            />
            <canvas
              ref={ink}
              aria-label="Práctica"
              width={width}
              height={height}
              style={{ opacity: mode === 'Foto' ? 0 : opacity.ink / 100 }}
            />
            {grid && <div className="grid-lines" />}
            {pins.map(({ key, point: p }) => (
              <span
                key={key}
                className="pin"
                data-pin={key}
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
      {!project && <div className="loading">Preparando el retrato…</div>}
      {project && !project.studies && (mode === 'Lápiz' || (mode === 'Guías' && step >= guideCount)) && (
        <div className="loading">Preparando el dibujo…</div>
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
        <IconButton label="Cuadrícula" active={grid} onClick={toggleGrid}>
          <Grid3X3 />
        </IconButton>
        <IconButton label="Modo espejo" active={mirror} onClick={toggleMirror}>
          <FlipHorizontal2 />
        </IconButton>
        <IconButton
          label={focus ? 'Salir del modo enfoque' : 'Modo enfoque'}
          active={focus}
          onClick={toggleFocus}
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
            onChange={(e) => setSize(+e.target.value)}
            style={{ '--value': ((size - 1) / 9) * 100 + '%' } as CSSProperties}
          />
          <div className="divider" />
          <IconButton label="Deshacer" disabled={!strokes.length} onClick={undo}>
            <Undo2 />
          </IconButton>
          <IconButton label="Rehacer" disabled={!canRedo} onClick={redo}>
            <Redo2 />
          </IconButton>
          <IconButton label="Borrar práctica" disabled={!strokes.length} onClick={resetInk}>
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
}
