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
  Trash2,
  WandSparkles,
  Zap,
} from 'lucide-react'
import {
  changeOptions,
  engineNames,
  forgetCredentials,
  hasSavedCredentials,
  hasSketch,
  isSharedOrigin,
  makeDrawing,
  readOptions,
  settingsFor,
  timeouts,
  type Drawing,
  type Engine,
  type Options,
} from './engines'
import type { Provider } from './external'
import { models, retirementNotice } from './models'
import type { Project } from './studio'

const providers = [
  ['openai', 'OpenAI', Aperture],
  ['gemini', 'Google Gemini', Sparkle],
  ['fal', 'fal.ai', Zap],
  ['server', engineNames.server, Laptop],
] as const

interface Props {
  project: Project
  active: Engine
  preferences: Map<Provider, Options>
  apply: (drawing?: Drawing) => void
  /** Avisa de que hay una petición en curso, para que el diálogo no se cierre. */
  onBusy: (busy: boolean) => void
}

export function EnginePanel({ project, active, preferences, apply, onBusy }: Props) {
  const [selected, setSelected] = useState(active)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [saved, setSaved] = useState(hasSavedCredentials)
  const [forgotten, setForgotten] = useState(false)
  const request = useRef<AbortController | null>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const local = selected === 'local'
  const server = selected === 'server'
  const [options, setOptions] = useState(() =>
    local ? undefined : (preferences.get(selected) ?? readOptions(selected)),
  )
  const settings = !local && options && settingsFor(selected, options)
  const cached = settings && hasSketch(project.source, settings)
  const catalogue = local || server ? [] : models[selected]
  const custom = selected === 'gemini' && !catalogue.some(({ id }) => id === options?.model)
  const retirement = local || server || !options ? '' : retirementNotice(selected, options.model)

  // Al desmontar el panel se cancela la petición. Mientras genera, el diálogo solo
  // se cierra con «Cancelar».
  useLayoutEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    if (error || progress) feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [error, progress])

  function select(engine: Engine) {
    setError('')
    setForgotten(false)
    setSelected(engine)
    setOptions(engine === 'local' ? undefined : (preferences.get(engine) ?? readOptions(engine)))
  }

  function fail(e: unknown, fallback: string) {
    setError(e instanceof Error && !(e instanceof DOMException) ? e.message : fallback)
  }

  function edit(patch: Partial<Options>) {
    if (local || !options) return
    try {
      const next = changeOptions(selected, options, patch)
      preferences.set(selected, next)
      setOptions(next)
      setError('')
      setForgotten(false)
    } catch (e) {
      fail(e, 'El navegador bloqueó el cambio. Revisa los permisos de almacenamiento de este sitio.')
    }
    setSaved(hasSavedCredentials())
  }

  function forget() {
    try {
      forgetCredentials()
      // También se olvidan las que estaban en memoria durante esta visita.
      preferences.clear()
      if (!local) setOptions(readOptions(selected))
      setForgotten(true)
      setError('')
    } catch (e) {
      fail(
        e,
        'El navegador no permitió borrar las claves. Borra los datos de este sitio en sus ajustes.',
      )
    }
    setSaved(hasSavedCredentials())
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setProgress('')
    onBusy(false)
    setError('Generación cancelada. Si el servicio ya recibió la foto, podría completarla y cobrarla.')
  }

  async function generate() {
    if (!settings || !options || request.current) return
    const controller = new AbortController()
    request.current = controller
    setError('')
    const wait = server ? options.timeout / 1000 : 90
    setProgress(cached ? 'Recuperando el dibujo…' : `Generando dibujo… Hasta ${wait} s.`)
    onBusy(true)
    try {
      const drawing = await makeDrawing(project, settings, options.secret, controller.signal, () =>
        setProgress('Alineando el retrato y preparando las capas…'),
      )
      if (!controller.signal.aborted) apply(drawing)
    } catch (e) {
      if (!controller.signal.aborted)
        fail(e, 'No se pudo preparar el dibujo. Revisa la imagen y vuelve a intentarlo.')
    } finally {
      if (request.current === controller) {
        request.current = null
        setProgress('')
        onBusy(false)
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
        {local || !options ? (
          <p className="engine-note">
            Con grafito local, la foto se queda en este dispositivo. Cambiar de motor solo afecta a los
            estudios 07–10. Tus guías y trazos se conservan.
          </p>
        ) : (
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
                  <p>Para que solo este taller pueda usarlo, configura el puente así:</p>
                  <ul>
                    <li>Un token largo y aleatorio, y error 401 si falta o no coincide.</li>
                    <li>
                      <code>Access-Control-Allow-Origin: {location.origin}</code>, exacto. Nunca uses{' '}
                      <code>*</code> ni copies el origen que llegue en la petición.
                    </li>
                    <li>
                      OPTIONS y POST, con las cabeceras <code>Content-Type</code> y{' '}
                      <code>Authorization</code>.
                    </li>
                    <li>Un máximo de 10 MB por petición, y error 413 si se supera.</li>
                  </ul>
                </details>
              </>
            ) : catalogue.length > 1 || selected === 'gemini' ? (
              <>
                <label className="engine-field">
                  Modelo de {engineNames[selected]}
                  <span className="select-wrap">
                    <select
                      value={custom ? '' : options.model}
                      onChange={(e) => edit({ model: e.target.value })}
                    >
                      {catalogue.map(({ id }) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                      <option value="">Otro modelo</option>
                    </select>
                    <ChevronDown />
                  </span>
                </label>
                {custom && (
                  <label className="engine-field">
                    Identificador del modelo
                    <input
                      autoCapitalize="none"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="gemini-…"
                      value={options.model}
                      onChange={(e) => edit({ model: e.target.value })}
                    />
                  </label>
                )}
              </>
            ) : (
              <div className="engine-model">
                Modelo
                <span>{options.model}</span>
              </div>
            )}
            {options.replaced && <p className="warning">{options.replaced}</p>}
            {retirement && <p className="warning">{retirement}</p>}
            <label className="engine-field">
              {server ? 'Token Bearer (obligatorio)' : 'Clave API'}
              <input
                key={selected}
                type="password"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                aria-describedby={server ? 'token-ayuda' : undefined}
                placeholder={
                  server
                    ? 'El mismo que configuraste en el puente'
                    : 'Pega tu clave de ' + engineNames[selected]
                }
                value={options.secret}
                onChange={(e) => edit({ secret: e.target.value })}
              />
            </label>
            {server && (
              <p id="token-ayuda" className="engine-hint">
                Sin token, cualquier web que visites podría enviar trabajos a tu equipo.
              </p>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={options.remember}
                onChange={(e) => edit({ remember: e.target.checked })}
              />
              Recordar en este dispositivo
            </label>
            {options.remember && (
              <div className="warning" role="status">
                <p>El navegador la guarda sin cifrar. Desmarca la casilla para borrarla.</p>
                {isSharedOrigin(location.hostname) && (
                  <p>
                    <strong>Este dominio es compartido.</strong> Cualquier otra página publicada en{' '}
                    {location.hostname} puede leerla. Usa una clave restringida y con límite de gasto.
                  </p>
                )}
                <p>
                  En la versión de las tiendas no habrá claves en el dispositivo: la IA pasará por un
                  servidor propio y se pagará con monedas.
                </p>
              </div>
            )}
            {server && (
              <label className="engine-field">
                Espera máxima
                <span className="select-wrap">
                  <select value={options.timeout} onChange={(e) => edit({ timeout: +e.target.value })}>
                    {timeouts.map((ms) => (
                      <option key={ms} value={ms}>
                        {ms / 60_000} min
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </span>
              </label>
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
                ? 'Este dibujo está guardado. Puedes volver a usarlo sin enviar la foto ni gastar cuota.'
                : server
                  ? 'Al generar, enviarás la foto y las indicaciones al servidor indicado. Usa solo un equipo de confianza.'
                  : 'Al generar, enviarás la foto y las indicaciones a ' +
                    engineNames[selected] +
                    '. El servicio puede cobrar por la edición.'}
            </p>
          </div>
        )}
        {saved && (
          <button className="secondary wide forget" onClick={forget}>
            <Trash2 />
            Borrar todas las claves guardadas
          </button>
        )}
      </fieldset>
      <p role="status" className="engine-hint">
        {forgotten && 'Se borraron las claves, los tokens y las direcciones de este dispositivo.'}
      </p>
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
