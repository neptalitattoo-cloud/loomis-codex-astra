import { useLayoutEffect, useRef, useState } from 'react'
import {
  Aperture,
  Check,
  ChevronDown,
  CircleCheck,
  Laptop,
  LoaderCircle,
  PencilLine,
  ShieldCheck,
  Sparkle,
  WandSparkles,
  Zap,
} from 'lucide-react'
import {
  changeOptions,
  engineNames,
  hasSketch,
  makeDrawing,
  readOptions,
  settingsFor,
  type Drawing,
  type Engine,
  type Options,
} from './engines'
import type { Provider } from './external'
import type { Project } from './studio'

const providers = [
  ['openai', 'OpenAI', Aperture],
  ['gemini', 'Google Gemini', Sparkle],
  ['fal', 'fal.ai', Zap],
  ['server', 'Mi computadora', Laptop],
] as const

interface Props {
  project: Project
  active: Engine
  preferences: Map<Provider, Options>
  apply: (drawing?: Drawing) => void
}

export function EnginePanel({ project, active, preferences, apply }: Props) {
  const [selected, setSelected] = useState(active)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const request = useRef<AbortController | null>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const local = selected === 'local'
  const server = selected === 'server'
  const [options, setOptions] = useState(() =>
    local ? undefined : (preferences.get(selected) ?? readOptions(selected)),
  )
  const settings = !local && options && settingsFor(selected, options)
  const cached = settings && hasSketch(project.source, settings)
  const tokenLabel = server ? 'Token Bearer (opcional)' : 'Clave API'

  // Cerrar el diálogo, incluso con Escape o tocando fuera, equivale a cancelar.
  useLayoutEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    if (error || progress) feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [error, progress])

  function select(engine: Engine) {
    setError('')
    setSelected(engine)
    setOptions(engine === 'local' ? undefined : (preferences.get(engine) ?? readOptions(engine)))
  }

  function edit(patch: Partial<Options>) {
    if (local || !options) return
    try {
      const next = changeOptions(selected, options, patch)
      preferences.set(selected, next)
      setOptions(next)
      setError('')
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof DOMException)
          ? e.message
          : 'El navegador bloqueó el cambio. Revisa los permisos de almacenamiento de este sitio.',
      )
    }
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setProgress('')
    setError('Generación cancelada. Si el servidor ya recibió la foto, podría completar el trabajo.')
  }

  async function generate() {
    if (!settings || !options || request.current) return
    const controller = new AbortController()
    request.current = controller
    setError('')
    setProgress(cached ? 'Recuperando el dibujo…' : 'Generando dibujo… Hasta 90 s.')
    try {
      const drawing = await makeDrawing(project, settings, options.secret, controller.signal, () =>
        setProgress('Alineando el retrato y preparando las capas…'),
      )
      if (!controller.signal.aborted) apply(drawing)
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error && !(e instanceof DOMException)
            ? e.message
            : 'No se pudo preparar el dibujo. Revisa la imagen y vuelve a intentarlo.',
        )
    } finally {
      if (request.current === controller) {
        request.current = null
        setProgress('')
      }
    }
  }

  return (
    <div className="engine-panel">
      <fieldset disabled={!!progress}>
        <button
          aria-label="Grafito local"
          aria-pressed={local}
          className="engine-choice local-choice"
          onClick={() => select('local')}
        >
          <PencilLine />
          <span>
            Grafito local
            <small>Sin conexión · Sin clave</small>
          </span>
          {local && <CircleCheck />}
        </button>
        <h3>Difusión IA</h3>
        <div className="engine-grid">
          {providers.map(([id, name, Icon]) => (
            <button
              key={id}
              className="engine-choice"
              aria-pressed={selected === id}
              onClick={() => select(id)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        {local ? (
          <p className="engine-note">
            Con grafito local, la foto se queda en este dispositivo. Cambiar de motor solo afecta a los
            estudios 07–10. Tus guías y trazos se conservan.
          </p>
        ) : (
          options && (
            <div className="engine-config">
              {server ? (
                <>
                  <label className="engine-field">
                    URL del servidor
                    <input
                      type="url"
                      autoCapitalize="none"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="https://mi-mac.red.ts.net/sketch"
                      value={options.endpoint}
                      onChange={(e) => edit({ endpoint: e.target.value })}
                    />
                  </label>
                  <details>
                    <summary>Conectar mi MacBook Air</summary>
                    <p>
                      Inicia el puente y copia la URL completa con /sketch. Si el taller usa HTTPS, el
                      puente también debe usar HTTPS. Con Tailscale, ambos dispositivos deben estar en la
                      misma red de Tailscale.
                    </p>
                    <p>
                      Si falla la conexión, comprueba el certificado y que el puente permita el origen de
                      esta web, OPTIONS, POST y las cabeceras Content-Type y Authorization en CORS.
                    </p>
                  </details>
                </>
              ) : selected === 'openai' ? (
                <>
                  <label className="engine-field">
                    Modelo de OpenAI
                    <span className="select-wrap">
                      <select
                        value={options.model}
                        onChange={(e) => edit({ model: e.target.value as Options['model'] })}
                      >
                        <option value="gpt-image-2.6-flare">gpt-image-2.6-flare</option>
                        <option value="gpt-image-1">gpt-image-1 · Retirado</option>
                      </select>
                      <ChevronDown />
                    </span>
                  </label>
                  {options.model === 'gpt-image-1' && (
                    <p className="warning">
                      OpenAI retiró este modelo. Para generar, elige gpt-image-2.6-flare.
                    </p>
                  )}
                </>
              ) : (
                <div className="engine-model">
                  Modelo
                  <span>
                    {selected === 'gemini' ? 'gemini-2.5-flash-image' : 'fal-ai/flux-pro/kontext'}
                  </span>
                </div>
              )}
              <label className="engine-field">
                {tokenLabel}
                <input
                  key={selected}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder={
                    server
                      ? 'Solo si el puente lo requiere'
                      : 'Pega tu clave de ' + engineNames[selected]
                  }
                  value={options.secret}
                  onChange={(e) => edit({ secret: e.target.value })}
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={options.remember}
                  onChange={(e) => edit({ remember: e.target.checked })}
                />
                Recordar en este dispositivo
              </label>
              {options.remember && (
                <p className="warning">
                  El navegador guarda la credencial sin cifrar. Desmarca para borrarla.
                </p>
              )}
              <label className="engine-field">
                Indicaciones adicionales
                <input
                  placeholder="Opcional · Por ejemplo, sombras suaves"
                  maxLength={500}
                  autoComplete="off"
                  value={options.notes}
                  onChange={(e) => edit({ notes: e.target.value })}
                />
              </label>
              <p className="engine-note">
                {cached
                  ? 'Este dibujo está en memoria. Puedes volver a usarlo sin enviar la foto ni gastar cuota.'
                  : server
                    ? 'Al generar, enviarás la foto y las indicaciones al servidor indicado. Usa solo un equipo de confianza.'
                    : 'Al generar, enviarás la foto y las indicaciones a ' +
                      engineNames[selected] +
                      '. El servicio puede cobrar por la edición.'}
              </p>
            </div>
          )
        )}
      </fieldset>
      {error && (
        <p ref={feedback} className="warning" role="alert">
          {error}
        </p>
      )}
      {progress ? (
        <div className="engine-busy">
          <p ref={feedback} role="status" className="busy-inline">
            <LoaderCircle />
            {progress}
          </p>
          <button className="secondary" onClick={cancel}>
            Cancelar
          </button>
        </div>
      ) : local ? (
        <button className="primary wide" disabled={!project.studies} onClick={() => apply()}>
          {active === 'local' ? <PencilLine /> : <Check />}
          {active === 'local' ? 'Ver acabado a lápiz' : 'Usar grafito local'}
        </button>
      ) : (
        <button className="primary wide" onClick={generate}>
          {cached ? <ShieldCheck /> : <WandSparkles />}
          {cached ? 'Usar dibujo guardado' : 'Generar dibujo'}
        </button>
      )}
    </div>
  )
}
