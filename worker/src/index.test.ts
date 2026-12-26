import { describe, expect, it } from 'vitest'
import { costs as shopCosts } from '../../src/billing/catalog'
import worker, { costs, maxBody, type Env } from './index'

const app = 'capacitor://localhost'
const env: Env = {
  ALLOWED_ORIGINS: `${app}, https://localhost`,
  REVENUECAT_WEBHOOK_AUTH: 'secreto-del-webhook',
}
const session = { Authorization: 'Bearer sesion-de-prueba-0001' }
const jpeg = btoa('\xff\xd8\xff\xe0' + 'x'.repeat(20))

type Init = { method?: string; headers?: Record<string, string>; body?: unknown; env?: Env }

async function call(path: string, { method = 'GET', headers = {}, body, env: own = env }: Init = {}) {
  const request = new Request('https://proxy.example' + path, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await worker.fetch(request, own)
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null }
}
const generate = (body: unknown, headers: Record<string, string> = {}) =>
  call('/v1/generate', {
    method: 'POST',
    headers: { ...session, 'Idempotency-Key': 'a1b2c3d4e5f6a7b8', ...headers },
    body,
  })

describe('Rutas y CORS', () => {
  it('responde al estado sin exponer nada', async () => {
    const { status, body, headers } = await call('/health')
    expect(status).toBe(200)
    expect(body).toEqual({ ok: true, service: 'loomis-proxy', stub: true })
    expect(headers.get('Cache-Control')).toBe('no-store')
  })

  it('rechaza rutas y métodos que no existen', async () => {
    expect((await call('/v1/admin')).status).toBe(404)
    const mistyped = await call('/v1/wallets', { headers: { Origin: app } })
    expect([mistyped.status, mistyped.headers.get('Access-Control-Allow-Origin')]).toEqual([404, app])
    // Los nombres heredados de Object no son rutas.
    expect((await call('/constructor')).status).toBe(404)
    const wrong = await call('/v1/wallet', { method: 'DELETE', headers: session })
    expect(wrong.status).toBe(405)
    expect(wrong.headers.get('Allow')).toBe('GET')
  })

  it('solo admite los orígenes exactos de la lista', async () => {
    const allowed = await call('/health', { headers: { Origin: app } })
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(app)
    expect(allowed.headers.get('Vary')).toBe('Origin')
    for (const Origin of ['https://malo.example', 'https://localhost.malo.example', 'null', '*', '']) {
      const { status, headers } = await call('/health', { headers: { Origin } })
      expect(status, Origin).toBe(403)
      expect(headers.get('Access-Control-Allow-Origin'), Origin).toBeNull()
    }
    const closed = await call('/health', { headers: { Origin: app }, env: {} })
    expect(closed.status).toBe(403)
  })

  it('responde a la consulta previa del navegador y también incluye CORS en los errores', async () => {
    const headers = { Origin: app }
    const preflight = await call('/v1/generate', { method: 'OPTIONS', headers })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Methods')).toBe('POST')
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('Idempotency-Key')
    // Sin esto, la app vería un fallo de red en lugar del motivo.
    const refused = await call('/v1/wallet', { headers })
    expect(refused.status).toBe(401)
    expect(refused.headers.get('Access-Control-Allow-Origin')).toBe(app)
  })
})

describe('Monedero y dibujo', () => {
  it('usa los mismos costes que la tienda de la app', () => {
    expect(costs).toEqual(shopCosts)
  })

  it('exige sesión y nunca inventa saldo', async () => {
    for (const Authorization of ['', 'Bearer corto', 'Basic abcdefghijklmnopqrst'])
      expect((await call('/v1/wallet', { headers: { Authorization } })).status).toBe(401)
    const { status, body } = await call('/v1/wallet', { headers: session })
    expect(status).toBe(200)
    expect(body).toMatchObject({ balance: 0, stub: true })
  })

  it('una petición correcta no genera, no cobra y lo dice', async () => {
    const { status, body } = await generate({ imageBase64: jpeg, quality: '4K', notes: 'Trazo suave' })
    expect(status).toBe(501)
    expect(body).toMatchObject({
      error: { code: 'sin_proveedor' },
      requestId: 'a1b2c3d4e5f6a7b8',
      cost: 2,
      charged: false,
    })
  })

  it('rechaza peticiones incompletas antes de gastar nada', async () => {
    const good = { imageBase64: jpeg, quality: '2K' }
    const cases: [unknown, Record<string, string>, number, string][] = [
      [good, { Authorization: '' }, 401, 'sin_sesion'],
      [good, { 'Idempotency-Key': '' }, 400, 'falta_idempotencia'],
      [good, { 'Idempotency-Key': 'con espacios y largo' }, 400, 'falta_idempotencia'],
      [good, { 'Content-Type': 'text/plain' }, 415, 'formato_no_valido'],
      ['{', {}, 400, 'peticion_no_valida'],
      [[good], {}, 400, 'peticion_no_valida'],
      [{ ...good, quality: '8K' }, {}, 400, 'peticion_no_valida'],
      [{ ...good, quality: 'toString' }, {}, 400, 'peticion_no_valida'],
      [{ ...good, notes: 'x'.repeat(301) }, {}, 400, 'peticion_no_valida'],
      [{ ...good, imageBase64: btoa('<svg onload=alert(1)>') }, {}, 400, 'foto_no_valida'],
      [{ ...good, imageBase64: undefined }, {}, 400, 'foto_no_valida'],
    ]
    for (const [body, headers, status, code] of cases) {
      const result = await generate(body, headers)
      expect([result.status, result.body.error.code], JSON.stringify(headers)).toEqual([status, code])
    }
  })

  it('corta una foto enorme aunque Content-Length mienta', async () => {
    const huge = { imageBase64: 'A'.repeat(maxBody), quality: '2K' }
    expect((await generate(huge)).status).toBe(413)
    const lying = await generate(huge, { 'Content-Length': '10' })
    expect(lying.status).toBe(413)
  })
})

describe('Webhook de RevenueCat', () => {
  const path = '/v1/webhooks/revenuecat'
  const event = { event: { id: 'evt_1', type: 'NON_RENEWING_PURCHASE', product_id: 'sketch_8' } }
  const send = (init: Init) => call(path, { method: 'POST', body: event, ...init })

  it('acepta solo la credencial exacta', async () => {
    const good = { Authorization: 'secreto-del-webhook' }
    expect((await send({ headers: good })).body).toEqual({ received: true, applied: false, stub: true })
    for (const Authorization of ['', 'secreto', 'Bearer secreto-del-webhook'])
      expect((await send({ headers: { Authorization } })).status).toBe(401)
    expect((await send({ headers: good, body: { event: { type: 'TEST' } } })).status).toBe(400)
  })

  it('sin configurar rechaza todo, y nunca atiende a navegadores', async () => {
    expect((await send({ env: { ALLOWED_ORIGINS: app } })).status).toBe(503)
    const browser = await send({ headers: { Authorization: 'secreto-del-webhook', Origin: app } })
    expect(browser.status).toBe(403)
    expect((await call(path, { method: 'OPTIONS', headers: { Origin: app } })).status).toBe(403)
  })
})
