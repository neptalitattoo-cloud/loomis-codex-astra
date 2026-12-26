import { externalStudies } from './align'
import {
  defaultTimeout,
  generateSketch,
  validateEndpoint,
  validateSettings,
  type ExternalSettings,
  type Provider,
} from './external'
import { isAvailable, models, replacedNotice } from './models'
import type { PencilStudies } from './pencil'
import type { Project } from './studio'

/** Imagen recibida y ajustes que la produjeron. Permite recuperarla sin otro envío. */
export type Sketch = { settings: ExternalSettings; image: Blob }
export type Drawing = { studies: PencilStudies; sketch: Sketch }
export type Engine = Provider | 'local'
export const engineNames = {
  local: 'Grafito local',
  openai: 'OpenAI',
  gemini: 'Gemini',
  fal: 'fal.ai',
  server: 'Mi computadora',
}

export type Options = {
  secret: string
  remember: boolean
  endpoint: string
  notes: string
  model: string
  /** Espera máxima del puente propio, en milisegundos. */
  timeout: number
  /** Aviso si el modelo guardado ya no existe. */
  replaced?: string
}

const providers = ['openai', 'gemini', 'fal', 'server'] as const
const storageKey = (provider: Provider) => 'loomis:credencial:' + provider

/** localStorage se comparte por dominio: en github.io, con las demás páginas de la cuenta. */
export function isSharedOrigin(hostname: string) {
  return /(^|\.)github\.io$/i.test(hostname)
}

// Solo se recuperan los datos guardados de forma explícita con «Recordar».
// Las indicaciones nunca se leen del almacenamiento persistente.
export function readOptions(provider: Provider): Options {
  const model = provider === 'server' ? '' : models[provider][0].id
  const options: Options = {
    secret: '',
    remember: false,
    endpoint: '',
    notes: '',
    model,
    timeout: defaultTimeout.server,
  }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(provider)) ?? 'null')
    if (typeof saved?.secret !== 'string') return options
    if (provider === 'server') {
      if (typeof saved.endpoint !== 'string') return options
      validateEndpoint(saved.endpoint)
      options.endpoint = saved.endpoint
      if (timeouts.includes(saved.timeout)) options.timeout = saved.timeout
    } else {
      if (!saved.secret) return options
      if (typeof saved.model === 'string' && saved.model !== model) {
        if (isAvailable(provider, saved.model)) options.model = saved.model
        else options.replaced = replacedNotice(saved.model, model)
      }
    }
    options.secret = saved.secret
    options.remember = true
  } catch {
    // Modo privado, almacenamiento bloqueado o datos no válidos.
  }
  return options
}

export const timeouts = [60_000, 180_000, 300_000, 600_000]

/** Lo que se guarda con «Recordar». En el puente basta la URL; el token es aparte. */
function serialize(provider: Provider, { remember, secret, endpoint, model, timeout }: Options) {
  if (!remember) return null
  if (provider === 'server') return JSON.stringify({ secret, endpoint: endpoint.trim(), timeout })
  return secret.trim() ? JSON.stringify({ secret, model }) : null
}

export function changeOptions(provider: Provider, current: Options, patch: Partial<Options>): Options {
  const next = { ...current, ...patch }
  if (patch.model !== undefined) next.replaced = undefined
  // Un token de un puente nunca debe acompañar a una URL distinta.
  if (provider === 'server' && current.endpoint.trim() !== next.endpoint.trim()) {
    next.secret = ''
    next.remember = false
  }
  const record = serialize(provider, next)
  if (record === serialize(provider, current)) return next
  if (record === null) localStorage.removeItem(storageKey(provider))
  else {
    if (provider === 'server') validateEndpoint(next.endpoint)
    localStorage.setItem(storageKey(provider), record)
  }
  return next
}

export function hasSavedCredentials() {
  try {
    return providers.some((provider) => localStorage.getItem(storageKey(provider)) !== null)
  } catch {
    return false
  }
}

/** Borra las claves, tokens y direcciones de todos los proveedores. */
export function forgetCredentials() {
  for (const provider of providers) localStorage.removeItem(storageKey(provider))
}

const instruction = [
  'Edit this reference photograph into a faithful, clean graphite pencil portrait on pure white paper.',
  'Keep the exact framing, aspect ratio, pose, scale, identity, asymmetries and expression.',
  'Preserve the original pixel positions of the eyes, nose, mouth, jaw, hair and shoulders.',
  'Use fine varied pencil contours, restrained hatching, natural tonal masses and clear white highlights.',
  'Remove the background. No crop, extra objects, guides, color, text, signature or border.',
].join(' ')

export function settingsFor(provider: Provider, options: Options): ExternalSettings {
  const notes = options.notes.trim()
  return {
    provider,
    endpoint: provider === 'server' ? options.endpoint.trim() : '',
    model: provider === 'server' ? '' : options.model.trim(),
    prompt: notes ? instruction + '\n' + notes : instruction,
    timeout: provider === 'server' ? options.timeout : undefined,
  }
}

// Cada lienzo de origen es inmutable y representa una foto abierta. Guardamos
// las imágenes comprimidas, nunca cuatro búferes RGBA por cada variante.
const cache = new WeakMap<HTMLCanvasElement, Map<string, Blob>>()
function keyOf({ provider, endpoint, model, prompt }: ExternalSettings) {
  return JSON.stringify([provider, endpoint, model, prompt])
}

export function hasSketch(source: HTMLCanvasElement, settings: ExternalSettings) {
  return !!cache.get(source)?.has(keyOf(settings))
}

/** Recupera un dibujo de una sesión anterior para no volver a pagarlo. */
export function keepSketch(source: HTMLCanvasElement, { settings, image }: Sketch) {
  const sketches = cache.get(source) ?? new Map<string, Blob>()
  const key = keyOf(settings)
  sketches.delete(key)
  sketches.set(key, image)
  if (sketches.size > 6) sketches.delete(sketches.keys().next().value!)
  cache.set(source, sketches)
}

// El lienzo ya está reducido y sin metadatos: la ubicación y la cámara del
// archivo original nunca salen del dispositivo. El JPEG pesa unas cinco veces menos.
function encodePhoto(source: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    source.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('No se pudo preparar la foto. Prueba con una imagen más pequeña.'))
      },
      'image/jpeg',
      0.92,
    )
  })
}

export async function makeDrawing(
  project: Project,
  settings: ExternalSettings,
  secret: string,
  signal: AbortSignal,
  onProcessing: () => void,
): Promise<Drawing> {
  const { source } = project
  const key = keyOf(settings)
  signal.throwIfAborted()
  let image = cache.get(source)?.get(key)
  if (!image) {
    validateSettings(settings, secret)
    const photo = await encodePhoto(source)
    signal.throwIfAborted()
    image = await generateSketch(photo, settings, secret, signal)
  }
  signal.throwIfAborted()
  onProcessing()
  const studies = await externalStudies(project, image, signal)
  signal.throwIfAborted()
  const sketch = { settings, image }
  keepSketch(source, sketch)
  return { studies, sketch }
}
