/**
 * Proxy de IA y monedas para la app de las tiendas.
 *
 * ESQUELETO SIN DESPLEGAR. Valida las peticiones y responde sin llamar a ningún servicio,
 * sin cobrar y sin guardar nada. Fija el contrato que usará la app y sus defensas.
 * La arquitectura completa está en docs/proxy-backend.md.
 */

export interface Env {
  /** Orígenes exactos, separados por comas. Sin valor, ningún navegador puede usarlo. */
  ALLOWED_ORIGINS?: string
  /** Valor exacto de la cabecera Authorization que enviará RevenueCat. */
  REVENUECAT_WEBHOOK_AUTH?: string
}

/** Monedas por dibujo. Debe coincidir con src/billing/catalog.ts. */
export const costs: Record<string, number> = { '2K': 1, '4K': 2 }

// La app reduce la foto a 1700 px y la envía en JPEG: ocupa entre 0,3 y 1,5 MB.
export const maxBody = 4 * 1024 * 1024
const maxEvent = 64 * 1024
const maxNotes = 300

/** Error previsto. Su mensaje puede verlo la persona; nunca incluye datos de la petición. */
class Refusal extends Error {
  readonly status: number
  readonly code: string
  readonly headers: Record<string, string>

  constructor(status: number, code: string, message: string, headers: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.code = code
    this.headers = headers
  }
}

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}

/**
 * Lista exacta: ni comodines, ni sufijos, ni devolver el origen que llegue. CORS solo
 * protege a los navegadores; quien identifica a la persona es la sesión.
 */
function crossOrigin(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin')
  if (origin === null) return {}
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((entry) => entry.trim())
  if (!origin || !allowed.includes(origin))
    throw new Refusal(403, 'origen_no_permitido', 'Este origen no puede usar el servicio.', {
      Vary: 'Origin',
    })
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Expose-Headers': 'Retry-After',
    Vary: 'Origin',
  }
}

/** Compara resúmenes de longitud fija para que el tiempo no revele cuánto se acertó. */
async function sameSecret(received: string, expected: string) {
  const digest = async (text: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  const [a, b] = await Promise.all([digest(received), digest(expected)])
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i]
  return difference === 0
}

/** Lee por partes y corta en cuanto se supera el límite, aunque Content-Length mienta. */
async function readJson(request: Request, limit: number): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? ''))
    throw new Refusal(415, 'formato_no_valido', 'Envía la petición en JSON.')
  const tooLarge = new Refusal(413, 'demasiado_grande', 'La foto es demasiado grande.')
  if (Number(request.headers.get('Content-Length')) > limit) throw tooLarge
  const reader = request.body?.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let total = 0
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > limit) {
      await reader.cancel().catch(() => {})
      throw tooLarge
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    const body: unknown = JSON.parse(text + decoder.decode())
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>
  } catch {
    // Se rechaza igual que un JSON que no sea un objeto.
  }
  throw new Refusal(400, 'peticion_no_valida', 'La petición no es un JSON válido.')
}

/**
 * Producción: verificar aquí el JWT corto que emite `POST /v1/session` tras comprobar la
 * app con App Attest o Play Integrity, y devolver su `sub`. El identificador anónimo de
 * RevenueCat no es secreto y nunca basta por sí solo.
 */
function requireSession(request: Request) {
  if (!/^Bearer [\w.~+/-]{16,4096}=*$/.test(request.headers.get('Authorization') ?? ''))
    throw new Refusal(401, 'sin_sesion', 'Vuelve a abrir la app para iniciar sesión.', {
      'WWW-Authenticate': 'Bearer',
    })
}

/** Comprueba la firma del archivo, no solo el tipo que declara la petición. */
function isPhoto(data: unknown): data is string {
  if (typeof data !== 'string' || data.length % 4 || !/^[A-Za-z0-9+/]{16,}={0,2}$/.test(data))
    return false
  const signature = atob(data.slice(0, 16))
  return (
    signature.startsWith('\xff\xd8\xff') ||
    signature.startsWith('\x89PNG\r\n\x1a\n') ||
    (signature.startsWith('RIFF') && signature.slice(8) === 'WEBP')
  )
}

type Handler = (request: Request, env: Env) => Promise<Response> | Response

const health: Handler = () => json(200, { ok: true, service: 'loomis-proxy', stub: true })

/** Producción: saldo y últimos movimientos del Durable Object de esa persona. */
const wallet: Handler = (request) => {
  requireSession(request)
  return json(200, { balance: 0, ledger: [], costs, stub: true })
}

/**
 * Producción. El Durable Object de cada persona atiende sus operaciones de una en una:
 *
 *  1. `reserve(requestId, coste, resumen del cuerpo)`:
 *     - Sin registro previo: comprueba el saldo, reserva y continúa.
 *     - `reservada`: 409 `en_curso`. No se llama dos veces al proveedor.
 *     - `confirmada` o `devuelta`: 409 `solicitud_cerrada`. Hace falta otro requestId.
 *     - Mismo requestId con otro cuerpo: 422 `solicitud_distinta`.
 *  2. Llamada a Gemini con el prompt del servidor. El cliente solo aporta indicaciones.
 *  3. Entrega completa: `confirm(requestId)`. Error, bloqueo, espera agotada o corte de la
 *     conexión: `refund(requestId)`. Una alarma devuelve las reservas de más de 5 minutos.
 */
const generate: Handler = async (request) => {
  requireSession(request)
  const requestId = request.headers.get('Idempotency-Key') ?? ''
  if (!/^[\w-]{16,64}$/.test(requestId))
    throw new Refusal(400, 'falta_idempotencia', 'Falta el identificador único de la solicitud.')
  const { imageBase64, quality, notes = '' } = await readJson(request, maxBody)
  const cost = typeof quality === 'string' && Object.hasOwn(costs, quality) ? costs[quality] : 0
  if (!cost) throw new Refusal(400, 'peticion_no_valida', 'La calidad debe ser 2K o 4K.')
  if (typeof notes !== 'string' || notes.length > maxNotes)
    throw new Refusal(400, 'peticion_no_valida', `Las indicaciones admiten ${maxNotes} caracteres.`)
  if (!isPhoto(imageBase64))
    throw new Refusal(400, 'foto_no_valida', 'La foto debe ser JPEG, PNG o WebP.')
  // Un 501 no se puede confundir con un dibujo ni con un cobro.
  return json(501, {
    error: {
      code: 'sin_proveedor',
      message: 'El servicio de IA aún no está disponible. No se han gastado monedas.',
    },
    requestId,
    cost,
    charged: false,
    stub: true,
  })
}

/**
 * Producción: aplicar cada `event.id` una sola vez y confirmar la compra con la API de
 * RevenueCat antes de abonar. Un reembolso resta monedas, sin bajar de cero.
 */
const revenueCat: Handler = async (request, env) => {
  // Sin secreto configurado se rechaza todo: cualquiera podría regalarse monedas.
  if (!env.REVENUECAT_WEBHOOK_AUTH)
    throw new Refusal(503, 'sin_configurar', 'El webhook no está configurado.')
  if (!(await sameSecret(request.headers.get('Authorization') ?? '', env.REVENUECAT_WEBHOOK_AUTH)))
    throw new Refusal(401, 'no_autorizado', 'Credencial no válida.')
  const { event } = await readJson(request, maxEvent)
  const { id, type } = (event ?? {}) as Record<string, unknown>
  if (typeof id !== 'string' || !id || typeof type !== 'string' || !type)
    throw new Refusal(400, 'peticion_no_valida', 'Falta el evento.')
  return json(200, { received: true, applied: false, stub: true })
}

/** El webhook llega de servidor a servidor. Un navegador no tiene motivo para llamarlo. */
const routes: Record<string, { method: string; handle: Handler; browser: boolean }> = {
  '/health': { method: 'GET', handle: health, browser: true },
  '/v1/wallet': { method: 'GET', handle: wallet, browser: true },
  '/v1/generate': { method: 'POST', handle: generate, browser: true },
  '/v1/webhooks/revenuecat': { method: 'POST', handle: revenueCat, browser: false },
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    let cors: Record<string, string> = {}
    try {
      const { pathname } = new URL(request.url)
      const route = Object.hasOwn(routes, pathname) ? routes[pathname] : undefined
      if (route && !route.browser && request.headers.has('Origin'))
        throw new Refusal(403, 'origen_no_permitido', 'Esta ruta no admite navegadores.')
      cors = crossOrigin(request, env)
      if (!route) throw new Refusal(404, 'no_encontrado', 'Esa ruta no existe.')
      if (request.method === 'OPTIONS' && route.browser)
        return new Response(null, {
          status: 204,
          headers: {
            ...cors,
            'Access-Control-Allow-Methods': route.method,
            'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
            'Access-Control-Max-Age': '600',
          },
        })
      if (request.method !== route.method)
        throw new Refusal(405, 'metodo_no_permitido', 'Método no permitido.', { Allow: route.method })
      const response = await route.handle(request, env)
      for (const [name, value] of Object.entries(cors)) response.headers.set(name, value)
      return response
    } catch (error) {
      if (error instanceof Refusal)
        return json(
          error.status,
          { error: { code: error.code, message: error.message } },
          { ...cors, ...error.headers },
        )
      // Nunca se devuelve ni se registra el detalle: podría contener parte de la foto.
      const message = 'Algo falló en el servidor. No se han gastado monedas.'
      return json(500, { error: { code: 'error_interno', message } }, cors)
    }
  },
}
