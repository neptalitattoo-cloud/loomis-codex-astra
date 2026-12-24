export type Provider = 'openai' | 'gemini' | 'fal' | 'server'
export type ExternalSettings = {
  provider: Provider
  model?: 'gpt-image-1' | 'gpt-image-2.6-flare'
  endpoint: string
  prompt: string
}

const endpoints = {
  openai: 'https://api.openai.com/v1/images/edits',
  gemini:
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
  fal: 'https://fal.run/fal-ai/flux-pro/kontext',
}

class SketchError extends Error {}

export function validateSettings({ provider, endpoint }: ExternalSettings, secret: string) {
  if (provider !== 'server' && !secret.trim())
    throw new SketchError('Introduce la clave API del proveedor.')
  if (/[^!-~]/.test(secret.trim()))
    throw new SketchError('Revisa la clave API o el token. Evita espacios y saltos de línea.')
  if (provider !== 'server') return

  const invalid =
    'Indica la URL completa del servidor, por ejemplo https://mi-mac.ejemplo.ts.net/sketch.'
  const address = endpoint.trim()
  if (!/^https?:\/\/[^/]/i.test(address) || /[\s\\]/.test(address)) throw new SketchError(invalid)
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw new SketchError(invalid)
  }
  if (!url.pathname.endsWith('/sketch') || url.username || url.password || /[?#]/.test(address))
    throw new SketchError('Usa una URL que termine en /sketch, sin credenciales ni parámetros.')
  if (globalThis.location?.protocol === 'https:' && url.protocol !== 'https:')
    throw new SketchError(
      'Este taller usa HTTPS. Conecta el servidor también por HTTPS, por ejemplo con Tailscale Serve.',
    )
}

async function base64(photo: Blob) {
  const bytes = new Uint8Array(await photo.arrayBuffer())
  // Múltiplo de tres para que solo el último bloque tenga relleno Base64.
  const length = 3 * 8192
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += length)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + length))))
  return parts.join('')
}

async function request(
  photo: Blob,
  { provider, prompt, model = 'gpt-image-1' }: ExternalSettings,
  key: string,
) {
  const headers = new Headers()
  if (provider === 'openai') {
    headers.set('Authorization', 'Bearer ' + key)
    const body = new FormData()
    body.set('model', model)
    body.set('image', photo, 'retrato.png')
    body.set('prompt', prompt)
    if (model === 'gpt-image-1') body.set('input_fidelity', 'high')
    return { headers, body }
  }
  headers.set('Content-Type', 'application/json')
  const data = await base64(photo)
  const mimeType = photo.type
  let body: string
  if (provider === 'gemini') {
    headers.set('x-goog-api-key', key)
    body = JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType, data } }] }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'] },
    })
  } else if (provider === 'fal') {
    headers.set('Authorization', 'Key ' + key)
    body = JSON.stringify({
      prompt,
      image_url: `data:${mimeType};base64,${data}`,
      sync_mode: true,
      output_format: 'png',
    })
  } else {
    if (key) headers.set('Authorization', 'Bearer ' + key)
    body = JSON.stringify({ imageBase64: data, mimeType, prompt })
  }
  return { headers, body }
}

// No se propaga el texto del servidor. Puede incluir datos privados de la solicitud.
function checkStatus({ ok, status }: Response, provider: Provider) {
  if (ok) return
  const prefix = `Error ${status}. `
  if (status === 401 || status === 403)
    throw new SketchError(prefix + 'Revisa la clave API o el token y los permisos de acceso.')
  if (status === 429)
    throw new SketchError(
      prefix + 'Se alcanzó el límite de uso. Revisa tu cuota o espera antes de repetir.',
    )
  if (status === 404)
    throw new SketchError(
      prefix +
        (provider === 'server'
          ? 'Comprueba la ruta /sketch de tu servidor.'
          : 'Modelo no disponible. Revisa tu acceso o elige otro modelo o proveedor.'),
    )
  if (status === 400 || status === 422)
    throw new SketchError(
      prefix + 'El proveedor rechazó la petición. Revisa la clave, la imagen y el modelo.',
    )
  throw new SketchError(prefix + 'No se pudo obtener el dibujo. Comprueba el servicio antes de repetir.')
}

const invalidImage = 'No se recibió una imagen válida. El servicio debe devolver un PNG, JPEG o WebP.'

// El puente puede devolver Base64 sin tipo MIME. Verificamos la firma también
// en las respuestas binarias para impedir que se traten como imágenes otros formatos.
async function raster(blob: Blob) {
  const signature = String.fromCharCode(...new Uint8Array(await blob.slice(0, 12).arrayBuffer()))
  let type: string
  if (signature.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png'
  else if (signature.startsWith('\xff\xd8\xff')) type = 'image/jpeg'
  else if (signature.startsWith('RIFF') && signature.endsWith('WEBP')) type = 'image/webp'
  else throw new SketchError(invalidImage)
  return blob.type === type ? blob : blob.slice(0, blob.size, type)
}

function inlineImage(value: unknown) {
  if (typeof value !== 'string') throw new SketchError(invalidImage)
  const encoded = value.trim().replace(/^data:image\/(png|jpeg|webp);base64,/i, '')
  let raw: string
  try {
    raw = atob(encoded)
  } catch {
    throw new SketchError(invalidImage)
  }
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return raster(new Blob([bytes]))
}

type Part = { inlineData?: { data?: string }; inline_data?: { data?: string } }
type SketchResponse = {
  data?: { b64_json?: string }[]
  candidates?: { content?: { parts?: Part[] } }[]
  images?: { url?: string }[]
  imageBase64?: string
  image?: string
  dataUrl?: string
}

const privacy: RequestInit = {
  cache: 'no-store',
  credentials: 'omit',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
}

async function result(response: Response, provider: Provider, signal: AbortSignal) {
  checkStatus(response, provider)
  if (provider === 'server' && /^image\//i.test(response.headers.get('Content-Type') ?? ''))
    return raster(await response.blob())

  const json: SketchResponse | null = await response.json().catch(() => {
    throw new SketchError(invalidImage)
  })
  if (!json) throw new SketchError(invalidImage)
  if (provider === 'openai') return inlineImage(json.data?.[0]?.b64_json)
  if (provider === 'server') return inlineImage(json.imageBase64 ?? json.image ?? json.dataUrl)
  if (provider === 'gemini') {
    if (Array.isArray(json.candidates)) {
      for (const candidate of json.candidates) {
        const parts = candidate?.content?.parts
        if (!Array.isArray(parts)) continue
        for (const part of parts) {
          const data = part?.inlineData?.data ?? part?.inline_data?.data
          if (data) return inlineImage(data)
        }
      }
    }
    throw new SketchError('Gemini no devolvió una imagen. Comprueba la foto y las indicaciones.')
  }

  const url = json.images?.[0]?.url
  if (typeof url !== 'string') throw new SketchError(invalidImage)
  if (/^data:/i.test(url)) return inlineImage(url)
  if (!/^https:\/\//i.test(url)) throw new SketchError(invalidImage)
  // Una URL de entrega de fal nunca hereda el encabezado Authorization.
  const download = await fetch(url, { ...privacy, signal })
  checkStatus(download, provider)
  return raster(await download.blob())
}

/** Una sola generación manual. El límite abarca también la descarga de fal. */
export async function generateSketch(
  photo: Blob,
  settings: ExternalSettings,
  secret: string,
  signal: AbortSignal,
): Promise<Blob> {
  const cancelled = new DOMException('Generación cancelada.', 'AbortError')
  if (signal.aborted) throw cancelled
  validateSettings(settings, secret)
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 90_000)
  try {
    const { provider, endpoint } = settings
    const url = provider === 'server' ? endpoint.trim() : endpoints[provider]
    const payload = await request(photo, settings, secret.trim())
    controller.signal.throwIfAborted()
    const response = await fetch(url, {
      ...privacy,
      ...payload,
      method: 'POST',
      signal: controller.signal,
    })
    const image = await result(response, provider, controller.signal)
    controller.signal.throwIfAborted()
    return image
  } catch (error) {
    if (signal.aborted) throw cancelled
    if (controller.signal.aborted)
      throw new SketchError(
        'Se agotó el tiempo de espera de 90 s. Comprueba si el servicio terminó antes de repetir.',
      )
    if (error instanceof SketchError) throw error
    throw new SketchError(
      'No se pudo conectar. Comprueba la red, la URL, el certificado HTTPS y los permisos CORS del servidor.',
    )
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
