import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  ChevronDown,
  Download,
  FileArchive,
  Image as Photo,
  ImagePlus,
  Layers,
  LoaderCircle,
  Menu,
  Pencil,
  Upload,
  WandSparkles,
  X,
} from 'lucide-react'
import { IconButton, Inspector, Steps } from './Controls'
import { EnginePanel } from './EnginePanel'
import { engineNames, type Drawing, type Engine, type Options } from './engines'
import type { Provider } from './external'
import type { PencilStudies } from './pencil'
import { Stage } from './Stage'
import { defaults } from './geometry'
import { guideCount, steps } from './lessons'
import {
  assemble,
  canvasOf,
  initialView,
  opacityDefault,
  openPhoto,
  studiesFor,
  type Mode,
  type Project,
  type Stroke,
  type Tool,
} from './studio'
import { guide, layerPng, layersZip, saveBlob } from './export'

type DialogName = 'photo' | 'export' | 'help' | 'clear' | 'tip' | 'engine'
const modes = [
  ['Foto', Photo],
  ['Guías', Layers],
  ['Lápiz', Pencil],
] as const

function Dialog({ close, title, children }: { close: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="dialog-title">
          <h2>{title}</h2>
          <IconButton label="Cerrar" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function App() {
  const [project, setProject] = useState<Project>()
  const [step, setStep] = useState(0)
  const [mode, setMode] = useState<Mode>('Guías')
  const [opacity, setOpacity] = useState(opacityDefault)
  const [adjust, setAdjust] = useState(defaults)
  const [tool, setTool] = useState<Tool>('hand')
  const [size, setSize] = useState(2)
  const [history, setHistory] = useState(true)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [future, setFuture] = useState<Stroke[]>([])
  const [grid, setGrid] = useState(false)
  const [mirror, setMirror] = useState(false)
  const [view, setView] = useState(initialView)
  const [focus, setFocus] = useState(false)
  const [showSteps, setShowSteps] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [dialog, setDialog] = useState<DialogName>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [ready, setReady] = useState(false)
  const [exportLayer, setExportLayer] = useState('final')
  const [failure, setFailure] = useState('')
  const file = useRef<HTMLInputElement>(null)
  // El grafito local es siempre el punto de partida. El motor activo y los
  // estudios locales se conservan aparte para poder volver a ellos sin recalcular.
  const [engine, setEngine] = useState<Engine>('local')
  const engineRef = useRef<Engine>('local')
  const local = useRef<{ source: HTMLCanvasElement; studies?: PencilStudies; isolated: boolean }>(null)
  const preferences = useRef(new Map<Provider, Options>())
  const changeEngine = (next: Engine) => {
    engineRef.current = next
    setEngine(next)
  }
  const drawing = mode === 'Lápiz' || (mode === 'Guías' && step >= guideCount)
  const manual = tool === 'align' || tool === 'sphere' || tool === 'pins'
  const clear = () => {
    setStrokes([])
    setFuture([])
  }
  const undo = () => {
    if (strokes.length) {
      setStrokes(strokes.slice(0, -1))
      setFuture([...future, strokes.at(-1)!])
    }
  }
  const redo = () => {
    if (future.length) {
      setFuture(future.slice(0, -1))
      setStrokes([...strokes, future.at(-1)!])
    }
  }
  const load = useCallback(async (upload?: File) => {
    setFailure('')
    setBusy(upload ? 'Analizando el rostro…' : '')
    setNotice('')
    try {
      const current = await openPhoto(upload)
      setProject(current)
      local.current = { source: current.source, isolated: false }
      changeEngine('local')
      setDialog(undefined)
      setStep(0)
      setMode('Guías')
      setView(initialView)
      setGrid(false)
      setMirror(false)
      setHistory(true)
      setStrokes([])
      setFuture([])
      setAdjust(defaults)
      setOpacity(opacityDefault)
      setTool('hand')
      setExpanded(false)
      setFocus(false)
      if (!current.automatic)
        setNotice('No se detectó un rostro. Usa Ajustar guías para colocar la plantilla.')
      else if (upload) setNotice('Rostro detectado · 478 puntos')
      void studiesFor(current.source)
        .then((studies) => {
          if (local.current?.source === current.source) local.current.studies = studies
          // Un dibujo externo aplicado mientras tanto no debe perderse.
          setProject((p) =>
            p?.source === current.source && engineRef.current === 'local' ? { ...p, studies } : p,
          )
        })
        .catch(() => setNotice('No se pudo preparar el dibujo. Prueba con otra foto.'))
    } catch (e) {
      const reason =
        e instanceof Error && e.message.startsWith('La imagen')
          ? e.message
          : 'No se pudo abrir la imagen. Prueba con una foto JPG, PNG o WebP.'
      setFailure(reason)
      setDialog('photo')
    } finally {
      setBusy('')
    }
  }, [])
  useEffect(() => {
    void load()
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker
        .register(import.meta.env.BASE_URL + 'sw.js')
        .then(() => navigator.serviceWorker.ready)
        .then(() => setReady(true))
        .catch(() => setNotice('No se pudo instalar la copia sin conexión.'))
    }
  }, [load])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 5500)
    return () => clearTimeout(id)
  }, [notice])
  function chooseStep(i: number) {
    setStep(i)
    setMode('Guías')
    setShowSteps(false)
    setExpanded(false)
    if (manual) setTool('hand')
  }
  function changeTool(t: Tool) {
    setTool(t)
    if (t === 'align' || t === 'sphere' || t === 'pins') {
      setMode('Guías')
      if (step >= guideCount) setStep(0)
      if (t === 'sphere' && step > 0) setHistory(true)
      setOpacity({ ...opacity, guide: opacity.guide || 100 })
      setExpanded(true)
    } else {
      if (t !== 'hand' && mode === 'Foto') setMode('Guías')
      if (t !== 'hand' && !opacity.ink) setOpacity({ ...opacity, ink: 100 })
      setExpanded(false)
    }
  }
  function switchMode(m: Mode) {
    setMode(m)
    setExpanded(false)
    if (manual || m === 'Foto') setTool('hand')
  }
  function openDialog(name: DialogName) {
    setFailure('')
    setShowSteps(false)
    setDialog(name)
    setExportLayer('final')
  }
  async function isolatePhoto() {
    if (!project || busy || !project.studies) return
    setBusy('Preparando el dibujo…')
    try {
      const isolated = !project.isolated
      const studies = await studiesFor(project.source, isolated)
      if (local.current?.source === project.source)
        local.current = { source: project.source, studies, isolated }
      // Con un motor externo activo, aislar solo prepara el grafito local.
      setProject((p) =>
        p?.source !== project.source
          ? p
          : engineRef.current === 'local'
            ? { ...p, isolated, studies }
            : { ...p, isolated },
      )
      setNotice(isolated ? 'Fondo blanco aplicado al dibujo' : 'Fondo original restaurado')
    } catch {
      setNotice('No se pudo separar el sujeto del fondo. Se conserva el dibujo original.')
    } finally {
      setBusy('')
    }
  }
  async function download(zip: boolean) {
    if (!project?.studies || busy) return
    setFailure('')
    setBusy(zip ? 'Preparando capas…' : 'Preparando PNG…')
    let batch: ReturnType<typeof assemble> | undefined
    try {
      batch = assemble(project, adjust, strokes)
      const { layers } = batch
      if (zip) saveBlob(await layersZip(layers), 'Loomis-Procreate.zip')
      else if (exportLayer === 'final') {
        const canvas = canvasOf(project.source)
        canvas.getContext('2d')!.putImageData(project.studies.final, 0, 0)
        saveBlob(await layerPng({ name: 'Retrato', canvas, kind: 'opaque' }), 'Loomis-retrato.png')
        canvas.width = 0
      } else if (exportLayer === 'practice') {
        saveBlob(await layerPng(layers.at(-1)!), 'Loomis-practica.png')
      } else {
        const i = +exportLayer
        saveBlob(await layerPng(layers[i + 2]), 'Loomis-' + (i + 1) + '-' + steps[i].title + '.png')
      }
    } catch {
      setFailure('No se pudo generar el archivo. Prueba con una imagen más pequeña.')
    } finally {
      batch?.dispose()
      setBusy('')
    }
  }
  function applyEngine(drawing?: Drawing) {
    if (!project) return
    if (drawing) {
      setProject({ ...project, studies: drawing.studies })
      changeEngine(drawing.provider)
      setNotice('Dibujo de ' + engineNames[drawing.provider] + ' aplicado a los estudios 07–10')
    } else {
      const saved = local.current
      if (saved?.source === project.source && saved.studies)
        setProject({ ...project, studies: saved.studies, isolated: saved.isolated })
      else if (engine !== 'local') {
        const isolated = !!project.isolated
        void studiesFor(project.source, isolated)
          .then((studies) => {
            if (local.current?.source === project.source)
              local.current = { source: project.source, studies, isolated }
            setProject((p) =>
              p?.source === project.source && engineRef.current === 'local' ? { ...p, studies } : p,
            )
          })
          .catch(() => setNotice('No se pudo preparar el dibujo. Prueba con otra foto.'))
      }
      if (engine !== 'local') setNotice('Grafito local restaurado')
      changeEngine('local')
    }
    setDialog(undefined)
    setStep(steps.length - 1)
    setMode('Lápiz')
    setExpanded(false)
    if (manual) setTool('hand')
  }
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if (dialog || busy || ['INPUT', 'SELECT'].includes((e.target as Element)?.tagName)) return
      if (e.key === 'Escape') {
        setShowSteps(false)
        setFocus(false)
        changeTool('hand')
      } else if (e.key === 'ArrowRight' && step < steps.length - 1) chooseStep(step + 1)
      else if (e.key === 'ArrowLeft' && step > 0) chooseStep(step - 1)
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === 'b') changeTool('pen')
        if (e.key === 'e') changeTool('eraser')
        if (e.key === 'h') changeTool('hand')
        if (e.key === 'g') setGrid(!grid)
        if (e.key === 'm') setMirror(!mirror)
        if (e.key === 'f') setFocus(!focus)
        if (e.key === '0') setView(initialView)
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  })
  return (
    <main className={'app' + (focus ? ' focus' : '') + (expanded ? ' expanded' : '')}>
      <header>
        <div className="brand-group">
          <IconButton label="Ver pasos" className="mobile-only" onClick={() => setShowSteps(true)}>
            <Menu />
          </IconButton>
          <div className="brand">
            <img src={import.meta.env.BASE_URL + 'marca.svg'} width="42" height="42" alt="" />
            Loomis
          </div>
          <span className="brand-sub">Taller de retrato</span>
        </div>
        <div className="segments modes" role="group" aria-label="Vista del lienzo">
          {modes.map(([name, Icon]) => (
            <button key={name} onClick={() => switchMode(name)} aria-pressed={mode === name}>
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <div className="header-actions">
          <button
            className={'secondary engine-trigger' + (engine !== 'local' ? ' external' : '')}
            aria-label="Motor de dibujo"
            title={'Motor de dibujo · ' + engineNames[engine]}
            onClick={() => openDialog('engine')}
            disabled={!project}
          >
            <WandSparkles />
            <span>Motor</span>
          </button>
          <button className="secondary" aria-label="Nueva foto" onClick={() => openDialog('photo')}>
            <ImagePlus />
            <span>Nueva foto</span>
          </button>
          <button
            className="primary"
            aria-label="Exportar"
            onClick={() => openDialog('export')}
            disabled={!project}
          >
            <Download />
            <span>Exportar</span>
          </button>
        </div>
      </header>
      {showSteps && (
        <button aria-label="Volver al lienzo" className="scrim" onClick={() => setShowSteps(false)} />
      )}
      <nav aria-label="Recorrido" className={showSteps ? 'visible' : ''}>
        <Steps
          step={step}
          project={project}
          select={chooseStep}
          help={() => openDialog('help')}
          close={() => setShowSteps(false)}
        />
      </nav>
      <Stage
        {...{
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
          undo,
          redo,
          mirror,
          grid,
          view,
          setView,
          focus,
          size,
          setSize,
        }}
        add={(s) => {
          setStrokes([...strokes, s])
          setFuture([])
        }}
        canRedo={!!future.length}
        resetInk={() => openDialog('clear')}
        toggleMirror={() => setMirror(!mirror)}
        toggleGrid={() => setGrid(!grid)}
        toggleFocus={() => setFocus(!focus)}
      />
      <aside className={manual ? 'manual' : ''}>
        <Inspector
          {...{
            step,
            tool,
            changeTool,
            adjust,
            setAdjust,
            opacity,
            setOpacity,
            project,
            history,
            setHistory,
            expanded,
            drawing,
          }}
          ink={!!strokes.length}
          select={chooseStep}
          photoMode={mode === 'Foto'}
          onExport={() => openDialog('export')}
          onIsolate={isolatePhoto}
          onEngine={() => openDialog('engine')}
          engineName={engineNames[engine]}
          showSteps={() => setShowSteps(true)}
          onTip={() => openDialog('tip')}
          showControls={() => {
            if (manual) changeTool('hand')
            setExpanded(!expanded)
          }}
        />
      </aside>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <IconButton label="Cerrar aviso" onClick={() => setNotice('')}>
            <X />
          </IconButton>
        </div>
      )}
      {busy && !dialog && (
        <div className="busy">
          <LoaderCircle />
          {busy}
        </div>
      )}
      {dialog && (
        <Dialog
          close={() => {
            if (!busy) setDialog(undefined)
          }}
          title={
            {
              photo: 'Nueva foto',
              export: 'Exportar',
              help: 'Ayuda y atajos',
              clear: 'Borrar práctica',
              tip: 'Consejo del paso ' + (step + 1),
              engine: 'Motor de dibujo',
            }[dialog]
          }
        >
          {dialog === 'photo' && (
            <>
              <p>
                Elige una foto con un solo rostro bien iluminado. La imagen se procesa en tu dispositivo.
              </p>
              <input
                hidden
                data-testid="photo"
                ref={file}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const chosen = e.target.files?.[0]
                  if (chosen) void load(chosen)
                  e.target.value = ''
                }}
              />
              <button
                className="upload"
                disabled={!!busy}
                onClick={() => file.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (!busy && e.dataTransfer.files[0]) void load(e.dataTransfer.files[0])
                }}
              >
                <Upload />
                <strong>Elegir una foto</strong>
                <span>JPG, PNG, WebP y otros formatos compatibles</span>
              </button>
              <button className="demo-link" disabled={!!busy} onClick={() => load()}>
                <img src={import.meta.env.BASE_URL + 'retrato.jpg'} alt="" />
                Usar foto de demostración
              </button>
              {strokes.length > 0 && (
                <p className="warning">
                  Al cambiar de foto se borrarán tus trazos. Expórtalos antes si quieres conservarlos.
                </p>
              )}
            </>
          )}
          {dialog === 'export' && project && (
            <>
              <p>
                {project.source.width} × {project.source.height} px · Tamaño de trabajo
              </p>
              <button
                className="primary wide"
                disabled={!!busy || !project.studies}
                onClick={() => download(true)}
              >
                <FileArchive />
                Descargar capas para Procreate
              </button>
              <p className="small-text">
                ZIP con {strokes.length ? 13 : 12} PNG ordenados y una guía de importación en español.
                Las guías y el grafito tienen fondo transparente.
              </p>
              <div className="export-row">
                <div className="select-wrap">
                  <select
                    aria-label="Capa PNG"
                    value={exportLayer}
                    onChange={(e) => setExportLayer(e.target.value)}
                  >
                    <option value="final">Retrato sobre blanco</option>
                    {strokes.length > 0 && <option value="practice">Mis trazos</option>}
                    {steps.map((s, i) => (
                      <option key={i} value={i}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
                <button
                  className="secondary"
                  disabled={!!busy || !project.studies}
                  onClick={() => download(false)}
                >
                  <Download />
                  PNG
                </button>
              </div>
              <details>
                <summary>Cómo importar en Procreate</summary>
                {guide.split('\n\n').map((s) => (
                  <p key={s}>{s}</p>
                ))}
              </details>
            </>
          )}
          {dialog === 'engine' && project && (
            <EnginePanel
              project={project}
              active={engine}
              preferences={preferences.current}
              apply={applyEngine}
            />
          )}
          {dialog === 'help' && (
            <>
              <h3>
                <BookOpen />
                Tu primer retrato
              </h3>
              <p>
                Avanza con Siguiente o elige un paso del recorrido. Alterna Foto, Guías y Lápiz para
                comparar la referencia y el resultado. En el móvil, abre los controles junto al número de
                paso para ajustar las capas.
              </p>
              <p>
                Usa la mano para mover el lienzo y dos dedos para ampliar. Con la mano activa, toca dos
                veces para encajar la foto. El lápiz permite practicar con el dedo, el ratón o el Apple
                Pencil con presión. Guarda tus trazos desde Exportar antes de salir o cambiar de foto.
              </p>
              <h3>Ajustes de precisión</h3>
              <p>
                En los seis primeros pasos, abre Ajustar guías. Conjunto mueve todas las guías y Esfera
                permite afinar el cráneo. Desde el segundo paso, elige Puntos y arrastra los marcadores
                blancos. Los cambios se guardan en las capas que exportes.
              </p>
              <h3>Teclado</h3>
              <div className="shortcuts">
                {[
                  ['← →', 'Cambiar de paso'],
                  ['B · E · H', 'Lápiz, goma y mano'],
                  ['G · M', 'Cuadrícula y espejo'],
                  ['F · 0', 'Enfoque y encaje'],
                  ['⌘ / Ctrl + Z', 'Deshacer'],
                ].map(([key, title]) => (
                  <p key={key}>
                    <kbd>{key}</kbd>
                    {title}
                  </p>
                ))}
              </div>
              <h3>Instalar en iPad o iPhone</h3>
              <p>
                En Safari, pulsa Compartir y elige Añadir a pantalla de inicio. Abre la app una vez con
                conexión y espera a que se guarde la copia local.
              </p>
              <span className="offline">
                {ready ? 'Disponible sin conexión' : 'La copia sin conexión aún no está lista'}
              </span>
            </>
          )}
          {dialog === 'tip' && (
            <>
              <h3>{steps[step].title}</h3>
              <p>{steps[step].tip}</p>
            </>
          )}
          {dialog === 'clear' && (
            <>
              <p>Se eliminarán todos los trazos de esta foto. Esta acción no se puede deshacer.</p>
              <button
                className="primary wide"
                onClick={() => {
                  clear()
                  setDialog(undefined)
                }}
              >
                Borrar todos los trazos
              </button>
            </>
          )}
          {busy && (
            <div role="status" className="busy-inline">
              <LoaderCircle />
              {busy}
            </div>
          )}
          {failure && (
            <p className="warning" role="alert">
              {failure}
            </p>
          )}
        </Dialog>
      )}
    </main>
  )
}
export default App
