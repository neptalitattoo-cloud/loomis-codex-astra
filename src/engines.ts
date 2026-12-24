import { externalStudies } from './align'
import { generateSketch, validateSettings, type ExternalSettings, type Provider } from './external'
import type { PencilStudies } from './pencil'
import type { Project } from './studio'

export type Drawing = { provider: Provider; studies: PencilStudies }
export type Engine = Provider | 'local'
export const engineNames = {
  local: 'Grafito local',
  openai: 'OpenAI',
  gemini: 'Gemini',
  fal: 'fal.ai',
  server: 'Mi equipo',
}

export type Options = {
  secret: string
  remember: boolean
  endpoint: string
  notes: string
  model?: ExternalSettings['model']
}

const storageKey = (provider: Provider) => 'loomis:credencial:' + provider

// Solo se recuperan las credenciales guardadas de forma explícita. El motor
// activo y las indicaciones nunca se leen del almacenamiento persistente.
export function readOptions(provider: Provider): Options {
  const options: Options = { secret: '', remember: false, endpoint: '', notes: '' }
  if (provider === 'openai') options.model = 'gpt-image-2.6-flare'
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(provider)) ?? 'null')
    if (typeof saved?.secret !== 'string' || !saved.secret) return options
    if (provider === 'server') {
      if (typeof saved.endpoint !== 'string') return options
      validateSettings({ provider, endpoint: saved.endpoint, prompt: '' }, saved.secret)
      options.endpoint = saved.endpoint
    }
    options.secret = saved.secret
    options.remember = true
  } catch {
    // Modo privado, almacenamiento bloqueado o datos no válidos.
  }
  return options
}

export function changeOptions(provider: Provider, current: Options, patch: Partial<Options>) {
  const next = { ...current, ...patch }
  // Un token de un puente nunca debe acompañar a una URL distinta.
  if (provider === 'server' && current.endpoint.trim() !== next.endpoint.trim()) {
    next.secret = ''
    next.remember = false
  }
  if (current.remember === next.remember && (!next.remember || current.secret === next.secret))
    return next

  const key = storageKey(provider)
  if (next.remember && next.secret) {
    const endpoint = provider === 'server' ? next.endpoint.trim() : undefined
    if (endpoint !== undefined) validateSettings({ provider, endpoint, prompt: '' }, next.secret)
    localStorage.setItem(key, JSON.stringify({ secret: next.secret, endpoint }))
  } else localStorage.removeItem(key)
  return next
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
    model: provider === 'openai' ? options.model : undefined,
    prompt: notes ? instruction + '\n' + notes : instruction,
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

function encodePhoto(source: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    source.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('No se pudo preparar la foto. Prueba con una imagen más pequeña.'))
    }, 'image/png')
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
  const sketches = cache.get(source) ?? new Map<string, Blob>()
  signal.throwIfAborted()
  let image = sketches.get(key)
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
  sketches.delete(key)
  sketches.set(key, image)
  if (sketches.size > 6) sketches.delete(sketches.keys().next().value!)
  cache.set(source, sketches)
  return { provider: settings.provider, studies }
}
