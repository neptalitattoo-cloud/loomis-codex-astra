import { externalStudies } from './align'
import { qualities } from './billing/catalog'
import { context2d } from './canvas'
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
import { canvasOf, studiesFor, type Project } from './studio'

/** Quién dibuja con IA: un servicio con clave o equipo propios, o la IA que se paga con monedas. */
export type Origin = Provider | 'coins'
export type SketchSettings = Omit<ExternalSettings, 'provider'> & { provider: Origin }
/** Imagen recibida y ajustes que la produjeron. Permite recuperarla sin otro envío. */
export type Sketch = { settings: SketchSettings; image: Blob }
export type Drawing = { studies: PencilStudies; sketch: Sketch }
export type Engine = Origin | 'local'
export const engineNames = {
  local: 'Grafito local',
  coins: 'IA con monedas',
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
  /** Con monedas, la calidad del dibujo. */
  model: string
  /** Espera máxima del puente propio, en milisegundos. */
  timeout: number
  /** Aviso si el modelo guardado ya no existe. */
  replaced?: string
}

const providers = ['openai', 'gemini', 'fal', 'server'] as const
const storageKey = (provider: Origin) => 'loomis:credencial:' + provider

/** localStorage se comparte por dominio: en github.io, con las demás páginas de la cuenta. */
export function isSharedOrigin(hostname: string) {
  return /(^|\.)github\.io$/i.test(hostname)
}

// Solo se recuperan los datos guardados de forma explícita con «Recordar».
// Las indicaciones nunca se leen del almacenamiento persistente.
export function readOptions(provider: Origin): Options {
  const model = provider === 'coins' ? qualities[0] : provider === 'server' ? '' : models[provider][0].id
  const options: Options = {
    secret: '',
    remember: false,
    endpoint: '',
    notes: '',
    model,
    timeout: defaultTimeout.server,
  }
  if (provider === 'coins') return options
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
function serialize(provider: Origin, { remember, secret, endpoint, model, timeout }: Options) {
  if (!remember) return null
  if (provider === 'server') return JSON.stringify({ secret, endpoint: endpoint.trim(), timeout })
  return secret.trim() ? JSON.stringify({ secret, model }) : null
}

export function changeOptions(provider: Origin, current: Options, patch: Partial<Options>): Options {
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

export function settingsFor(provider: Origin, options: Options): SketchSettings {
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
function keyOf({ provider, endpoint, model, prompt }: SketchSettings) {
  return JSON.stringify([provider, endpoint, model, prompt])
}

export function hasSketch(source: HTMLCanvasElement, settings: SketchSettings) {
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

/**
 * La versión web no tiene servidor de IA. Con monedas, la respuesta se simula con el
 * grafito del dispositivo y la foto no se envía. En las tiendas ocupará su lugar
 * `POST /v1/generate`, con el `requestId` de la reserva (ver docs/proxy-backend.md).
 */
async function simulateSketch(source: HTMLCanvasElement, signal: AbortSignal) {
  const { final } = await studiesFor(source, false, signal)
  const canvas = canvasOf(source)
  try {
    context2d(canvas).putImageData(final, 0, 0)
    return await encodePhoto(canvas)
  } finally {
    canvas.width = canvas.height = 0
  }
}

export async function makeDrawing(
  project: Project,
  settings: SketchSettings,
  secret: string,
  signal: AbortSignal,
  onProcessing: () => void,
): Promise<Drawing> {
  const { source } = project
  const key = keyOf(settings)
  signal.throwIfAborted()
  const { provider } = settings
  let image = cache.get(source)?.get(key)
  if (!image) {
    if (provider === 'coins') image = await simulateSketch(source, signal)
    else {
      const external = { ...settings, provider }
      validateSettings(external, secret)
      const photo = await encodePhoto(source)
      signal.throwIfAborted()
      image = await generateSketch(photo, external, secret, signal)
    }
  }
  signal.throwIfAborted()
  onProcessing()
  const studies = await externalStudies(project, image, signal)
  signal.throwIfAborted()
  const sketch = { settings, image }
  keepSketch(source, sketch)
  return { studies, sketch }
}
