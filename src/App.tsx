import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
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
  RotateCcw,
  Trash2,
  Upload,
  WandSparkles,
  X,
} from 'lucide-react'
import { useStableActions, type DialogName } from './actions'
import { coinsText, createBilling } from './billing'
import { context2d } from './canvas'
import { Coin } from './Coin'
import { IconButton, Inspector, Steps } from './Controls'
import { Dialog } from './Dialog'
import { EnginePanel } from './EnginePanel'
import {
  engineNames,
  makeDrawing,
  readOptions,
  type Drawing,
  type Options,
  type Origin,
} from './engines'
import { onboardingSeen, rememberOnboarding } from './onboarding'
import { ShopDialog } from './ShopDialog'
import { Stage } from './Stage'
import { useWallet } from './useWallet'
import { Welcome } from './Welcome'
import { defaults } from './geometry'
import { guideCount, steps } from './lessons'
import { isNativeApp, registerOffline } from './offline'
import { createAutosave, createStore, withTimeout, type SaveStatus } from './persistence'
import { emptySession, hasWork, reduce, restore, snapshotOf, type Session } from './session'
import {
  assemble,
  canvasOf,
  locateFace,
  openPhoto,
  studiesFor,
  type Mode,
  type Project,
  type Tool,
} from './studio'
import { guide, layerPng, layersZip, saveBlob } from './export'

const modes = [
  ['Foto', Photo],
  ['Guías', Layers],
  ['Lápiz', Pencil],
] as const
const titles: Record<DialogName, string> = {
  photo: 'Nueva foto',
  export: 'Exportar',
  help: 'Ayuda y atajos',
  clear: 'Borrar práctica',
  tip: 'Consejo del paso',
  engine: 'Motor de dibujo',
  discard: 'Empezar de nuevo',
}
type Notice = {
  text: string
  /** Los errores se quedan hasta cerrarlos o resolverlos. */
  error?: boolean
  action?: { label: string; run: () => void }
}

const store = createStore()
const billing = createBilling()
const savedWork = () => withTimeout(store.load(), 3000).catch(() => undefined)

function App() {
  const [session, dispatch] = useReducer(reduce, emptySession)
  const { project, step, mode, opacity, adjust, grid, mirror, strokes, engine, studyFailed } = session
  const [tool, setTool] = useState<Tool>('hand')
  const [size, setSize] = useState(2)
  const [fit, setFit] = useState(0)
  const [focus, setFocus] = useState(false)
  const [showSteps, setShowSteps] = useState(false)
  const [expanded, setExpanded] = useState(false)
  /** Panel del móvil: cada actividad recuerda si se plegó. Al practicar, lo que importa es el papel. */
  const [folded, setFolded] = useState({ lesson: false, practice: true, adjust: false })
  const [dragging, setDragging] = useState(false)
  const [dialog, setDialog] = useState<DialogName>()
  /** La tienda puede abrirse encima de otro diálogo, que conserva su estado. */
  const [shop, setShop] = useState(false)
  const [welcome, setWelcome] = useState(() => !onboardingSeen())
  /** Motivo por el que no se puede cerrar el motor mientras genera. */
  const [generating, setGenerating] = useState<string>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<Notice>()
  const [ready, setReady] = useState(false)
  const [saving, setSaving] = useState<SaveStatus>()
  const [exportLayer, setExportLayer] = useState('final')
  const [failure, setFailure] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const nav = useRef<HTMLElement>(null)
  const stepsOpener = useRef<HTMLElement | null>(null)
  /** Carga en curso. Al empezar otra, la anterior se cancela y no puede aplicar nada. */
  const loading = useRef<AbortController | null>(null)
  const [preferences] = useState(() => new Map<Origin, Options>())
  const wallet = useWallet(billing)
  const [autosave] = useState(() =>
    createAutosave<Session>(async (state) => {
      const snapshot = await snapshotOf(state)
      if (snapshot) await store.save(snapshot)
    }, setSaving),
  )
  const drawing = mode === 'Lápiz' || (mode === 'Guías' && step >= guideCount)
  const manual = tool === 'align' || tool === 'sphere' || tool === 'pins'
  const activity = manual ? 'adjust' : tool === 'hand' ? 'lesson' : 'practice'
  const compact = tool === 'pins' || folded[activity]

  const say = (text: string, action?: Notice['action']) => setNotice({ text, action })
  const warn = (text: string, action?: Notice['action']) => setNotice({ text, action, error: true })
  /** Información de fondo. No tapa un aviso que la persona aún no ha leído. */
  const hint = (text: string) => setNotice((current) => current ?? { text })

  /** Calcula los cuatro estudios locales. Un fallo queda visible y se puede reintentar. */
  async function prepare({ source, isolated = false }: Project, signal: AbortSignal) {
    try {
      const studies = await studiesFor(source, isolated, signal)
      dispatch({ type: 'studies', source, studies, isolated })
    } catch {
      if (signal.aborted) return
      if (isolated) return prepare({ source } as Project, signal)
      dispatch({ type: 'studyFailed', source })
    }
  }

  /** Abre una foto o la demo. Con `recover`, intenta antes el trabajo guardado. */
  async function load(upload?: File, recover = false) {
    loading.current?.abort()
    const controller = new AbortController()
    const { signal } = controller
    loading.current = controller
    setFailure('')
    setBusy(upload ? 'Analizando el rostro…' : '')
    setNotice(undefined)
    try {
      const snapshot = recover ? await savedWork() : undefined
      signal.throwIfAborted()
      const restored =
        snapshot &&
        (await restore(snapshot, signal).catch(() => {
          signal.throwIfAborted()
          warn('No se pudo recuperar el último trabajo. Se abrió la foto de demostración.')
          return undefined
        }))
      const current = restored?.project ?? (await openPhoto(upload, signal))
      signal.throwIfAborted()
      dispatch({ type: 'open', project: current, saved: restored?.saved })
      setTool('hand')
      setExpanded(false)
      if (!recover) {
        setDialog(undefined)
        setFocus(false)
      }
      if (current.detectorFailed) detectorNotice(current.source)
      else if (!restored && !current.automatic)
        say('No se detectó un rostro. Usa Ajustar guías para colocar la plantilla.')
      else if (upload) say('Rostro detectado · 478 puntos')
      const sketch = restored?.saved.sketch
      // El panel del motor se abrirá en la calidad del dibujo recuperado, que ya está pagado.
      if (sketch?.settings.provider === 'coins')
        preferences.set('coins', { ...readOptions('coins'), model: sketch.settings.model })
      if (restored && hasWork({ ...emptySession, ...restored.saved, project: current }))
        say('Recuperado tu último trabajo', {
          label: 'Empezar de nuevo',
          run: () => openDialog('discard'),
        })
      void prepare(current, signal)
      if (sketch)
        makeDrawing(current, sketch.settings, '', signal, () => {})
          .then((drawing) => dispatch({ type: 'drawing', source: current.source, drawing }))
          .catch(() => {
            if (signal.aborted) return
            dispatch({ type: 'local' })
            warn('No se pudo recuperar el dibujo externo. Se usa el grafito local.')
          })
    } catch (e) {
      if (signal.aborted) return
      setFailure(
        e instanceof Error && e.message.startsWith('La imagen')
          ? e.message
          : 'No se pudo abrir la imagen. Prueba con una foto JPG, PNG o WebP.',
      )
      setDialog('photo')
    } finally {
      if (!signal.aborted) setBusy('')
    }
  }

  function detectorNotice(source: HTMLCanvasElement) {
    warn(
      'No se pudo iniciar el detector de rostros. Tu foto es válida: revisa la conexión y reintenta, o coloca las guías a mano.',
      { label: 'Reintentar', run: () => void retryDetection(source) },
    )
  }
  async function retryDetection(source: HTMLCanvasElement) {
    const signal = loading.current?.signal
    setNotice(undefined)
    setBusy('Analizando el rostro…')
    const face = await locateFace(source)
    if (signal?.aborted) return
    setBusy('')
    if (face.detectorFailed) return detectorNotice(source)
    dispatch({ type: 'face', source, face })
    if (face.automatic) say('Rostro detectado · 478 puntos')
    else say('No se detectó un rostro. Usa Ajustar guías para colocar la plantilla.')
  }

  const start = useRef(load)
  useEffect(() => {
    void start.current(undefined, true)
    return () => loading.current?.abort()
  }, [])
  // La copia sin conexión pesa varios megabytes. Espera a que el retrato y su
  // dibujo estén listos para no competir con la primera carga.
  const settled = !!project && (!!project.studies || studyFailed)
  const registered = useRef(false)
  useEffect(() => {
    if (!settled || registered.current) return
    registered.current = true
    registerOffline((status) => {
      if (status === 'ready') setReady(true)
      else if (status === 'updated') hint('Hay una versión nueva. Cierra y abre el taller para usarla.')
      else hint('No se pudo guardar la copia sin conexión. Se intentará en la próxima visita.')
    })
  }, [settled])

  useEffect(() => {
    if (project) autosave.schedule(session)
  }, [autosave, project, session])
  useEffect(() => {
    // En iPad, el sistema puede cerrar una pestaña oculta sin avisar.
    const flush = () => void autosave.flush()
    const hidden = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      flush()
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [autosave])
  const unsaved = !!saving && saving !== 'saved'
  const atRisk = unsaved && hasWork(session)
  useEffect(() => {
    if (!atRisk) return
    warn(
      'Este navegador no puede guardar tu trabajo, por falta de espacio o por ser una ventana privada. Exporta antes de cerrar.',
    )
    const leaving = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [atRisk])

  useEffect(() => {
    if (!notice || notice.error) return
    const id = setTimeout(() => setNotice(undefined), notice.action ? 9000 : 5500)
    return () => clearTimeout(id)
  }, [notice])

  // El recorrido es un panel fijo en escritorio y un menú superpuesto en móvil.
  useLayoutEffect(() => {
    if (!showSteps) return
    stepsOpener.current = document.activeElement as HTMLElement | null
    nav.current?.querySelector<HTMLElement>('[aria-current]')?.focus()
    return () => {
      const opener = stepsOpener.current
      const target = opener?.isConnected ? opener : document.querySelector('.steps-toggle')
      if (target instanceof HTMLElement) target.focus()
    }
  }, [showSteps])

  function chooseStep(i: number) {
    dispatch({ type: 'set', patch: { step: i, mode: 'Guías' } })
    setShowSteps(false)
    setExpanded(false)
    if (manual) setTool('hand')
  }
  function changeTool(t: Tool) {
    setTool(t)
    if (t === 'align' || t === 'sphere' || t === 'pins') {
      const patch: Partial<Session> = {
        mode: 'Guías',
        opacity: { ...opacity, guide: opacity.guide || 100 },
      }
      if (step >= guideCount) patch.step = 0
      if (t === 'sphere' && step > 0) patch.history = true
      dispatch({ type: 'set', patch })
      setExpanded(true)
    } else {
      if (t !== 'hand' && mode === 'Foto') dispatch({ type: 'set', patch: { mode: 'Guías' } })
      if (t !== 'hand' && !opacity.ink)
        dispatch({ type: 'set', patch: { opacity: { ...opacity, ink: 100 } } })
      setExpanded(false)
    }
  }
  function switchMode(m: Mode) {
    dispatch({ type: 'set', patch: { mode: m } })
    setExpanded(false)
    if (manual || m === 'Foto') setTool('hand')
  }
  function openDialog(name: DialogName) {
    setFailure('')
    setShowSteps(false)
    setDialog(name)
    setExportLayer('final')
  }
  function resetAdjust() {
    if (adjust === defaults) return
    dispatch({ type: 'set', patch: { adjust: defaults } })
    say('Ajustes restablecidos', {
      label: 'Recuperar ajustes',
      run: () => {
        dispatch({ type: 'set', patch: { adjust } })
        setNotice(undefined)
      },
    })
  }
  async function isolatePhoto() {
    if (!project || busy || !session.local) return
    const { source } = project
    const isolated = !project.isolated
    const signal = loading.current?.signal
    setBusy('Preparando el dibujo…')
    try {
      const studies = await studiesFor(source, isolated, signal)
      dispatch({ type: 'studies', source, studies, isolated })
      if (engine !== 'local')
        say('El cambio de fondo se aplicó al grafito local. El dibujo de ' + name + ' no cambia.')
      else say(isolated ? 'Fondo blanco aplicado al dibujo' : 'Fondo original restaurado')
    } catch {
      if (signal?.aborted) return
      warn('No se pudo separar el sujeto del fondo. Se conserva el dibujo original.')
    } finally {
      if (!signal?.aborted) setBusy('')
    }
  }
  function retryStudies() {
    if (!project || !loading.current) return
    dispatch({ type: 'set', patch: { studyFailed: false } })
    void prepare(project, loading.current.signal)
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
        context2d(canvas).putImageData(project.studies.final, 0, 0)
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
      dispatch({ type: 'drawing', source: project.source, drawing })
      const { provider } = drawing.sketch.settings
      const origin = provider === 'coins' ? 'Dibujo de prueba' : 'Dibujo de ' + engineNames[provider]
      say(origin + ' aplicado a los estudios 07–10')
    } else if (engine !== 'local') {
      dispatch({ type: 'local' })
      say('Grafito local restaurado')
    }
    setDialog(undefined)
    dispatch({ type: 'set', patch: { step: steps.length - 1, mode: 'Lápiz' } })
    setExpanded(false)
    if (manual) setTool('hand')
  }
  /** Borra el trabajo guardado en este navegador y vuelve a la demostración. */
  async function discard() {
    setDialog(undefined)
    loading.current?.abort()
    await autosave.cancel()
    await store.clear().catch(() => {})
    await load()
    say('Proyecto borrado de este dispositivo')
  }
  const name = engineNames[engine]
  const actions = useStableActions({
    set: (patch) => dispatch({ type: 'set', patch }),
    selectStep: chooseStep,
    changeTool,
    setSize,
    addStroke: (stroke) => dispatch({ type: 'stroke', stroke }),
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    resetAdjust,
    retryStudies,
    isolate: () => void isolatePhoto(),
    open: openDialog,
    showSteps: setShowSteps,
    toggleControls: () => {
      if (manual) changeTool('hand')
      setExpanded(!expanded)
    },
    toggleFold: () => setFolded({ ...folded, [activity]: !compact }),
    setDragging,
    toggleFocus: () => setFocus(!focus),
  })
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || dialog || shop || welcome || busy) return
      if (['INPUT', 'SELECT'].includes((e.target as Element)?.tagName)) return
      const key = e.key.toLowerCase()
      if (e.key === 'Escape') {
        setShowSteps(false)
        setFocus(false)
        changeTool('hand')
      } else if (e.key === 'ArrowRight' && step < steps.length - 1) chooseStep(step + 1)
      else if (e.key === 'ArrowLeft' && step > 0) chooseStep(step - 1)
      else if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault()
        // Solo mientras los trazos están a la vista.
        if (mode !== 'Foto' && !manual) dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (key === 'b') changeTool('pen')
        if (key === 'e') changeTool('eraser')
        if (key === 'h') changeTool('hand')
        if (key === 'g') dispatch({ type: 'set', patch: { grid: !grid } })
        if (key === 'm') dispatch({ type: 'set', patch: { mirror: !mirror } })
        if (key === 'f') setFocus(!focus)
        if (key === '0') setFit(fit + 1)
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  })
  return (
    <main
      className={[
        'app',
        focus && 'focus',
        expanded && 'expanded',
        compact && 'folded',
        dragging && 'dragging',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Anuncia el paso sin depender del panel, que se recrea al avanzar. */}
      <p className="sr-only" role="status">
        {`Paso ${step + 1} de ${steps.length}: ${steps[step].title}`}
      </p>
      <header inert={showSteps}>
        <div className="brand-group">
          <IconButton
            label="Ver pasos"
            className="mobile-only steps-toggle"
            aria-expanded={showSteps}
            aria-controls="recorrido"
            onClick={() => setShowSteps(true)}
          >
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
            className="secondary wallet"
            aria-label={
              (wallet.balance === undefined ? 'Monedero' : `Monedero: ${coinsText(wallet.balance)}`) +
              '. Abrir la tienda'
            }
            title="Monedero y tienda de monedas"
            onClick={() => setShop(true)}
          >
            <Coin />
            <span>{(wallet.balance ?? 0) > 999 ? '999+' : (wallet.balance ?? '–')}</span>
          </button>
          <button
            className={'secondary engine-trigger' + (engine !== 'local' ? ' external' : '')}
            aria-label="Motor de dibujo"
            title={'Motor de dibujo · ' + name}
            onClick={() => openDialog('engine')}
            disabled={!project}
          >
            <WandSparkles />
            <span>Motor</span>
          </button>
          <button
            className="secondary photo-trigger"
            aria-label="Nueva foto"
            title="Nueva foto"
            onClick={() => openDialog('photo')}
          >
            <ImagePlus />
            <span>Nueva foto</span>
          </button>
          <button
            className="primary export-trigger"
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
      <nav id="recorrido" ref={nav} aria-label="Recorrido" className={showSteps ? 'visible' : ''}>
        <Steps step={step} studies={project?.studies} actions={actions} />
      </nav>
      <Stage {...{ session, tool, size, focus, fit, actions }} covered={showSteps} />
      <aside className={manual ? 'manual' : ''} inert={showSteps}>
        <Inspector {...{ session, tool, expanded, folded: compact, drawing, actions }} />
      </aside>
      <div className={'toast' + (notice ? ' visible' : '') + (notice?.error ? ' error' : '')}>
        <p role="status">{notice?.text}</p>
        {notice?.action && (
          <button className="toast-action" onClick={notice.action.run}>
            {notice.action.label}
          </button>
        )}
        {notice && (
          <IconButton label="Cerrar aviso" onClick={() => setNotice(undefined)}>
            <X />
          </IconButton>
        )}
      </div>
      {busy && !dialog && (
        <div className="busy" role="status">
          <LoaderCircle />
          {busy}
        </div>
      )}
      {dialog && (
        <Dialog
          key={dialog}
          close={() => setDialog(undefined)}
          locked={generating}
          title={titles[dialog] + (dialog === 'tip' ? ' ' + (step + 1) : '')}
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
              <button className="demo-link" disabled={!!busy} onClick={() => void load()}>
                <img src={import.meta.env.BASE_URL + 'retrato.jpg'} alt="" />
                Usar foto de demostración
              </button>
              {strokes.length > 0 && (
                <p className="warning">
                  Al cambiar de foto se borrarán tus trazos. Expórtalos antes si quieres conservarlos.
                </p>
              )}
              <p className="small-text">
                {unsaved
                  ? 'El guardado automático no está disponible en este navegador. Exporta antes de cerrar.'
                  : 'La foto, los trazos y los ajustes se guardan solos en este navegador hasta que abras otra foto o los borres.'}
              </p>
              {hasWork(session) && (
                <button className="secondary wide" onClick={() => openDialog('discard')}>
                  <Trash2 />
                  Borrar este proyecto y empezar de nuevo
                </button>
              )}
            </>
          )}
          {dialog === 'export' && project && (
            <>
              <p>
                {project.source.width} × {project.source.height} px · Tamaño de trabajo
              </p>
              {!project.studies &&
                (studyFailed ? (
                  <div className="warning" role="alert">
                    <p>No se pudo preparar el dibujo, y sin él no se pueden exportar las capas.</p>
                    <button className="secondary" onClick={retryStudies}>
                      <RotateCcw />
                      Reintentar dibujo
                    </button>
                  </div>
                ) : (
                  <p role="status">Preparando el dibujo. La descarga se activará en unos segundos.</p>
                ))}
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
              preferences={preferences}
              billing={billing}
              balance={wallet.balance}
              openShop={() => setShop(true)}
              apply={applyEngine}
              onBusy={setGenerating}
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
                Pencil, con presión e inclinación. Al usar el Apple Pencil se ignora la palma y los dedos
                dejan de pintar: mueve y amplía con dos dedos. Recarga para volver a dibujar con el dedo.
              </p>
              <p>
                Tu trabajo se guarda solo en este navegador y se recupera al volver. Expórtalo si quieres
                conservarlo: Safari puede borrar los datos de una web que no visitas en siete días.
              </p>
              <p>
                El modo local es siempre gratis. Las monedas solo sirven para los acabados con IA, que
                son opcionales y para mayores de 18 años.
              </p>
              <button
                className="secondary wide"
                onClick={() => {
                  setDialog(undefined)
                  setWelcome(true)
                }}
              >
                Ver la bienvenida
              </button>
              <h3>Ajustes de precisión</h3>
              <p>
                En los seis primeros pasos, abre Ajustar guías. Conjunto mueve todas las guías y Esfera
                permite afinar el cráneo. Desde el segundo paso, elige Puntos y arrastra los marcadores
                blancos. Con teclado, llega a cada marcador con Tab y muévelo con las flechas; con Mayús
                avanza más. Los cambios se guardan en las capas que exportes.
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
              {!isNativeApp() && (
                <>
                  <h3>Instalar en iPad o iPhone</h3>
                  <p>
                    En Safari, pulsa Compartir y elige Añadir a pantalla de inicio. Abre la app una vez
                    con conexión y espera a que se guarde la copia local.
                  </p>
                  <span className="offline">
                    {ready ? 'Disponible sin conexión' : 'La copia sin conexión aún no está lista'}
                  </span>
                </>
              )}
            </>
          )}
          {dialog === 'tip' && (
            <>
              <h3>{steps[step].title}</h3>
              <p>{steps[step].tip}</p>
            </>
          )}
          {dialog === 'discard' && (
            <>
              <p>
                Se borrarán de este dispositivo la foto, los trazos, los ajustes y el dibujo externo.
                Esta acción no se puede deshacer.
              </p>
              <button className="primary wide" onClick={() => void discard()}>
                Borrar y empezar de nuevo
              </button>
            </>
          )}
          {dialog === 'clear' && (
            <>
              <p>Se eliminarán todos los trazos de esta foto. Esta acción no se puede deshacer.</p>
              <button
                className="primary wide"
                onClick={() => {
                  dispatch({ type: 'clear' })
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
      {shop && <ShopDialog billing={billing} wallet={wallet} close={() => setShop(false)} />}
      {welcome && (
        <Welcome
          close={(end) => {
            rememberOnboarding(end)
            setWelcome(false)
          }}
        />
      )}
    </main>
  )
}
export default App
