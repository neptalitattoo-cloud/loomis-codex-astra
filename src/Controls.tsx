import {
  memo,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleHelp,
  Eye,
  EyeOff,
  Lightbulb,
  ListOrdered,
  PanelsTopLeft,
  RotateCcw,
  ScanFace,
  WandSparkles,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import type { Actions } from './actions'
import { context2d } from './canvas'
import { engineNames } from './engines'
import { guideCount, steps, studyKeys } from './lessons'
import type { PencilStudies } from './pencil'
import type { Session } from './session'
import type { Opacity, Tool } from './studio'
import { canvasOf, opacityDefault } from './studio'

export const number = (i: number) => String(i + 1).padStart(2, '0')

export function IconButton({
  label,
  active,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={'icon-button ' + className}
      {...props}
    >
      {children}
    </button>
  )
}

export function Slider({
  name,
  value,
  onChange,
  min = 0,
  max = 100,
  suffix = '%',
  children,
}: {
  name: string
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  suffix?: string
  children?: ReactNode
}) {
  return (
    <div className="slider">
      <div>
        {children}
        <span>{name}</span>
        <output>
          {value}
          {suffix}
        </output>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        aria-label={name}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        style={{ '--value': ((value - min) / (max - min)) * 100 + '%' } as CSSProperties}
      />
    </div>
  )
}

export function Preview({ i, studies }: { i: number; studies?: PencilStudies }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const data = studies?.[studyKeys[i - guideCount]]
  useLayoutEffect(() => {
    if (!ref.current || !data) return
    const c = canvasOf(data)
    context2d(c).putImageData(data, 0, 0)
    const ctx = context2d(ref.current)
    const s = Math.min(data.width, data.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(c, (data.width - s) * 0.5, (data.height - s) * 0.34, s, s, 0, 0, 120, 120)
    c.width = c.height = 0
  }, [data])
  if (i >= guideCount && data) return <canvas aria-hidden="true" ref={ref} width="120" height="120" />
  // Pequeños estudios de construcción independientes del retrato elegido.
  return (
    <svg
      viewBox="0 0 52 52"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform={i < 3 ? 'translate(-4 -1) scale(1.13)' : 'rotate(-5 26 26)'}>
        <circle cx="26" cy={i < 3 ? 24 : 20} r={i < 3 ? 17 : 15} strokeWidth={i === 0 ? 1.7 : 1.25} />
        {i === 0 ? (
          <g>
            <path d="M12 14c7-8 21-12 30 3M41 34C32 45 13 43 9 29" strokeWidth=".8" opacity=".58" />
            <path d="M9 24Q22 31 43 23M26 7Q11 24 26 41" strokeDasharray="2.4 2" strokeWidth=".95" />
          </g>
        ) : (
          <g transform={i < 3 ? 'translate(-3 1) scale(1.12)' : ''}>
            <path d="M26 5Q17 10 16.5 21L19 36M8 19Q20 23 43 18" strokeWidth={i === 1 ? 1.65 : 1.1} />
            {i === 1 && (
              <path d="M26 5Q37 21 24 35M10 19Q27 12 41 18" strokeDasharray="2 2" strokeWidth=".8" />
            )}
            {i >= 2 && (
              <>
                <ellipse cx="34" cy="19" rx="6" ry="10" strokeWidth={i === 2 ? 1.7 : 1.15} />
                <path d="M34 9v20M28 19h12" />
              </>
            )}
            {i >= 3 && (
              <path
                d="M18.8 36 19 44.5M11 20l.7 11 4.5 13.5h6.4l11-8.5 2-7.5"
                strokeWidth={i === 3 ? 1.85 : 1.25}
              />
            )}
            {i === 4 && <path d="M5 10h34M5 21h34M5 32h33M5 44h23M7 10v34" strokeWidth="1.3" />}
            {i >= 5 && (
              <path
                d="m11 24 4 1m5-1 5-.5m-8 2-2 6 4 1m-4 4 7-.6M13 21l3 .5m4 0 5-1.3m0 12 3-4"
                strokeWidth="1.6"
              />
            )}
          </g>
        )}
      </g>
    </svg>
  )
}

interface StepsProps {
  step: number
  studies?: PencilStudies
  actions: Actions
}

export const Steps = memo(function Steps({ step, studies, actions }: StepsProps) {
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const row = list.current?.children[step] as HTMLElement | undefined
    const nav = list.current
    if (!row || !nav) return
    if (row.offsetTop < nav.scrollTop) nav.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > nav.clientHeight + nav.scrollTop)
      nav.scrollTop = row.offsetTop + row.offsetHeight - nav.clientHeight
  }, [step])
  return (
    <>
      <div className="steps-heading">
        <div>
          <h2>Recorrido</h2>
          <span>
            <b>{number(step)}</b> / {steps.length}
          </span>
          <IconButton
            label="Cerrar recorrido"
            className="mobile-only"
            onClick={() => actions.showSteps(false)}
          >
            <X />
          </IconButton>
        </div>
        <div className="progress">
          <div style={{ width: ((step + 1) / steps.length) * 100 + '%' }} />
        </div>
      </div>
      <div className="step-list" ref={list}>
        {steps.map((s, i) => (
          <button
            key={i}
            onClick={() => actions.selectStep(i)}
            aria-current={step === i ? 'step' : undefined}
            aria-label={number(i) + ' ' + s.title}
          >
            <span className="thumb">
              <Preview i={i} studies={studies} />
            </span>
            <span className="index">{number(i)}</span>
            <span>{s.title}</span>
          </button>
        ))}
      </div>
      <button className="help" onClick={() => actions.open('help')}>
        <CircleHelp size={18} />
        <span>Ayuda y atajos</span>
      </button>
    </>
  )
})

interface InspectorProps {
  session: Session
  tool: Tool
  expanded: boolean
  /** Panel reducido a una fila. Solo cambia algo en el móvil. */
  folded: boolean
  drawing: boolean
  actions: Actions
}

export const Inspector = memo(function Inspector({
  session,
  tool,
  expanded,
  folded,
  drawing,
  actions,
}: InspectorProps) {
  const { step, adjust, opacity, project, history } = session
  const { changeTool, set } = actions
  const photoMode = session.mode === 'Foto'
  const { width = 1, height = 1 } = project?.source ?? {}
  const values = useRef({ ...opacityDefault })
  const adjusting = tool === 'align' || tool === 'sphere' || tool === 'pins'
  const lesson = steps[step]
  const last = step === steps.length - 1
  const slider = (key: keyof Opacity, name: string) => {
    const value = opacity[key]
    const update = (v: number) => {
      if (v) values.current[key] = v
      set({ opacity: { ...opacity, [key]: v } })
    }
    return (
      <Slider name={name} value={value} onChange={update}>
        <IconButton
          label={(value ? 'Ocultar ' : 'Mostrar ') + name.toLowerCase()}
          onClick={() => update(value ? 0 : values.current[key] || 100)}
        >
          {value ? <Eye /> : <EyeOff />}
        </IconButton>
      </Slider>
    )
  }
  return (
    <>
      <div className="inspector-scroll" key={step}>
        <div className="lesson">
          <div className="lesson-top">
            <button
              className="mobile-only steps-trigger"
              onClick={() => actions.showSteps(true)}
              aria-label="Abrir recorrido"
              aria-controls="recorrido"
            >
              <ListOrdered size={19} />
              <span>Paso</span> {number(step)} / {steps.length}
            </button>
            <div className="eyebrow desktop-only">Paso {number(step)}</div>
            <IconButton
              label={expanded ? 'Cerrar controles' : 'Controles de capas'}
              className="mobile-only toggle"
              aria-expanded={expanded}
              onClick={actions.toggleControls}
            >
              {expanded ? <X /> : <SlidersHorizontal />}
            </IconButton>
            {/* En Puntos no hay deslizadores que desplegar. */}
            {(adjusting ? tool !== 'pins' : !expanded) && (
              <IconButton
                label={folded ? 'Desplegar panel' : 'Plegar panel'}
                className="mobile-only fold"
                aria-expanded={!folded}
                onClick={actions.toggleFold}
              >
                {folded ? <ChevronUp /> : <ChevronDown />}
              </IconButton>
            )}
          </div>
          <h1>{lesson.title}</h1>
          <p>{lesson.instruction}</p>
          <button className="mobile-tip" onClick={() => actions.open('tip')}>
            <Lightbulb />
            Ver consejo
          </button>
          <div className="tip">
            <Lightbulb />
            <div>
              <strong>Consejo</strong>
              <p>{lesson.tip}</p>
            </div>
          </div>
        </div>
        <div className="properties">
          <div className="property-heading">
            <h2>{adjusting ? 'Ajustar guías' : 'Capas'}</h2>
            <IconButton
              label={adjusting ? 'Restablecer ajustes' : 'Restablecer opacidades'}
              onClick={() => (adjusting ? actions.resetAdjust() : set({ opacity: opacityDefault }))}
            >
              <RotateCcw />
            </IconButton>
          </div>
          {adjusting ? (
            <div className="align-settings">
              <div className="segments">
                <button aria-pressed={tool === 'align'} onClick={() => changeTool('align')}>
                  Conjunto
                </button>
                <button aria-pressed={tool === 'sphere'} onClick={() => changeTool('sphere')}>
                  Esfera
                </button>
                {step > 0 && (
                  <button aria-pressed={tool === 'pins'} onClick={() => changeTool('pins')}>
                    Puntos
                  </button>
                )}
              </div>
              {tool === 'pins' ? (
                <p>
                  Arrastra los puntos. Amplía con dos dedos para afinar.
                  <span> Con teclado, llega a cada punto con Tab y muévelo con las flechas.</span>
                </p>
              ) : (
                <p>
                  Arrastra sobre la foto para mover{' '}
                  {tool === 'align' ? 'todas las guías.' : 'el centro de la esfera.'}
                </p>
              )}
              {tool !== 'pins' && (
                <div className="align-sliders">
                  {/* Alternativa al arrastre, también para teclado. Porcentaje del tamaño de la foto. */}
                  <Slider
                    name="Posición horizontal"
                    min={-50}
                    value={Math.round((100 * (tool === 'align' ? adjust.x : adjust.cx)) / width)}
                    max={50}
                    onChange={(v) => {
                      const offset = (v / 100) * width
                      set({ adjust: { ...adjust, [tool === 'align' ? 'x' : 'cx']: offset } })
                    }}
                  />
                  <Slider
                    name="Posición vertical"
                    min={-50}
                    value={Math.round((100 * (tool === 'align' ? adjust.y : adjust.cy)) / height)}
                    max={50}
                    onChange={(v) => {
                      const offset = (v / 100) * height
                      set({ adjust: { ...adjust, [tool === 'align' ? 'y' : 'cy']: offset } })
                    }}
                  />
                  {tool === 'align' ? (
                    <>
                      <Slider
                        name="Escala"
                        min={20}
                        max={240}
                        value={Math.round(100 * adjust.scale)}
                        onChange={(v) => set({ adjust: { ...adjust, scale: v / 100 } })}
                      />
                      <Slider
                        name="Rotación"
                        value={adjust.angle}
                        suffix="°"
                        min={-90}
                        max={90}
                        onChange={(v) => set({ adjust: { ...adjust, angle: v } })}
                      />
                    </>
                  ) : (
                    <Slider
                      name="Radio"
                      min={50}
                      max={180}
                      value={Math.round(100 * adjust.radius)}
                      onChange={(v) => set({ adjust: { ...adjust, radius: v / 100 } })}
                    />
                  )}
                </div>
              )}
              <button className="secondary wide done" onClick={() => changeTool('hand')}>
                <Check />
                <span>Listo</span>
              </button>
            </div>
          ) : (
            <>
              {photoMode ? (
                <p className="small-text">
                  Estás viendo la referencia original. Vuelve a Guías para ajustar las capas.
                </p>
              ) : drawing ? (
                <>
                  {slider('study', 'Dibujo')}
                  <button className="secondary wide" disabled={!session.local} onClick={actions.isolate}>
                    <ScanFace />
                    {project?.isolated ? 'Restaurar fondo' : 'Aislar retrato'}
                  </button>
                  <button className="secondary wide engine-link" onClick={() => actions.open('engine')}>
                    <WandSparkles />
                    Motor de dibujo · {engineNames[session.engine]}
                  </button>
                </>
              ) : (
                <>
                  {slider('guide', 'Guías Loomis')}
                  {slider('photo', 'Fotografía')}
                  {step > 0 && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={history}
                        onChange={(e) => set({ history: e.target.checked })}
                      />
                      Guías anteriores
                    </label>
                  )}
                  <button className="secondary wide" onClick={() => changeTool('align')}>
                    <ScanFace />
                    Ajustar guías
                  </button>
                </>
              )}
              {!!session.strokes.length && !photoMode && slider('ink', 'Mis trazos')}
            </>
          )}
        </div>
      </div>
      <div className="step-actions">
        <IconButton
          className="secondary"
          label="Paso anterior"
          disabled={!step}
          onClick={() => actions.selectStep(step - 1)}
        >
          <ChevronLeft />
        </IconButton>
        <button
          className="primary"
          onClick={() => (last ? actions.open('export') : actions.selectStep(step + 1))}
        >
          <span>{last ? 'Exportar capas' : 'Siguiente'}</span>
          {last ? <PanelsTopLeft /> : <ChevronRight />}
        </button>
      </div>
    </>
  )
})
