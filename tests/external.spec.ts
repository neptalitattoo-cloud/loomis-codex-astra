import { readFile } from 'node:fs/promises'
import { expect, test, type Page, type Request, type Route } from '@playwright/test'
import { unzipSync } from 'fflate'
import sharp from 'sharp'

// El papel tiene una ligera dominante de color y un tamaño distinto al del lienzo.
// Permite detectar una respuesta pegada encima de la foto sin convertirla a grafito.
const sketch = sharp(
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300">
    <rect width="240" height="300" fill="#fffdf7"/>
    <path d="M22 273Q24 207 97 202L153 202Q210 217 217 273" fill="#98836c"/>
    <ellipse cx="120" cy="128" rx="72" ry="99" fill="#decbb5" stroke="#382618" stroke-width="4"/>
    <path d="M48 154Q14 15 121 18Q215 16 195 136L171 85L100 61L51 110Z" fill="#392f23"/>
    <path d="M142 84Q194 104 175 164Q161 204 128 224Z" fill="#b09a80"/>
    <path d="M72 117Q92 101 109 118M136 117Q151 104 169 118M121 126L111 160H129M97 183Q123 191 147 181"
          fill="none" stroke="#35261e" stroke-width="4"/>
  </svg>`),
)
  .png()
  .toBuffer()

const server = 'https://macbook-air.tailnet.test/sketch'
const endpoints = {
  OpenAI: 'https://api.openai.com/v1/images/edits',
  'Google Gemini':
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
  'fal.ai': 'https://fal.run/fal-ai/flux-pro/kontext',
  'Mi computadora': server,
}
type Provider = keyof typeof endpoints

// WebKit/WPE de esta máquina no tiene TLS y, con la página controlada por el
// service worker, las rutas simuladas no interceptan las peticiones HTTPS.
// Estas pruebas solo simulan proveedores y no comprueban el modo sin conexión.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Motor de dibujo' })
const secret = (page: Page) => page.getByLabel('Clave API', { exact: true })
const remember = (page: Page) => page.getByRole('checkbox', { name: 'Recordar en este dispositivo' })
const stored = (page: Page) => page.evaluate(() => JSON.stringify(localStorage))

async function open(page: Page) {
  await button(page, 'Motor de dibujo').click()
  await expect(dialog(page)).toBeVisible()
}

async function start(page: Page, respond: (route: Route, request: Request) => Promise<void>) {
  const calls: Request[] = []
  // El servidor de prueba usa HTTP. Todos los destinos externos quedan simulados,
  // incluso si cambia la ruta de un proveedor o se intenta hacer una llamada extra.
  await page.route('https://**/*', async (route, request) => {
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-goog-api-key',
        },
      })
      return
    }
    calls.push(request)
    await respond(route, request)
  })
  await page.goto('./')
  await page.locator('.thumb canvas').first().waitFor({ state: 'attached' })
  await page.evaluate(() => document.fonts.ready)
  return calls
}

async function shot(page: Page, project: string, name: string) {
  const box = (await dialog(page).boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
  expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.screenshot({
    path: `.work/motor-${project}-${name}.png`,
    scale: 'css',
    animations: 'disabled',
  })
}

async function sample(page: Page) {
  return page.locator('canvas[data-detection]').evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    let hash = 0,
      color = 0,
      paper = 0,
      dark = 0
    for (let i = 0; i < rgba.length; i += 4 * 101) {
      hash = (Math.imul(hash, 31) + rgba[i]) | 0
      if (rgba[i] !== rgba[i + 1] || rgba[i] !== rgba[i + 2]) color++
      if (rgba[i] === 255) paper++
      if (rgba[i] < 128) dark++
    }
    return { width, height, hash, color, paper, dark }
  })
}

async function step(page: Page, name: string) {
  const menu = button(page, 'Ver pasos')
  if (await menu.isVisible()) await menu.click()
  await button(page, name).click()
  await expect(page.locator('h1')).toHaveText(name.slice(3))
}

async function checkZip(page: Page, width: number, height: number) {
  await button(page, 'Exportar').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Descargar capas para Procreate').click(),
  ])
  const entries = unzipSync(await readFile(await file.path()))
  const png = Object.keys(entries).filter((name) => name.endsWith('.png'))
  expect(png).toHaveLength(12)
  for (const [i, name] of png.entries()) {
    const image = sharp(entries[name])
    expect(await image.metadata()).toMatchObject({ format: 'png', width, height })
    if (i < 8) continue
    const data = await image.ensureAlpha().raw().toBuffer()
    let clear = 0,
      visible = 0,
      color = 0
    for (let j = 0; j < data.length; j += 4) {
      if (data[j + 3] === 0) clear++
      if (data[j + 3] > 64) visible++
      if (data[j] || data[j + 1] || data[j + 2]) color++
    }
    expect(clear, name).toBeGreaterThan(100)
    expect(visible, name).toBeGreaterThan(100)
    expect(color, name).toBe(0)
  }
  await button(page, 'Cerrar').click()
}

for (const provider of Object.keys(endpoints) as Provider[]) {
  test(`${provider} · envío manual, cuatro estudios y reutilización del dibujo`, async ({
    page,
  }, info) => {
    const bytes = await sketch
    const data = bytes.toString('base64')
    const calls = await start(page, async (route, request) => {
      const headers = { 'Access-Control-Allow-Origin': '*' }
      if (request.url() !== endpoints[provider]) return route.abort()
      if (provider === 'Mi computadora')
        return route.fulfill({ contentType: 'image/png', body: bytes, headers })
      const json = {
        OpenAI: { data: [{ b64_json: data }] },
        'Google Gemini': {
          candidates: [
            {
              content: { parts: [{ text: 'Listo' }, { inline_data: { mime_type: 'image/png', data } }] },
            },
          ],
        },
        'fal.ai': { images: [{ url: 'data:image/png;base64,' + data }] },
      }[provider]
      await route.fulfill({ json, headers })
    })

    const guide = await sample(page)
    await button(page, 'Lápiz').click()
    const local = await sample(page)
    await button(page, 'Guías').click()
    await open(page)
    await expect(button(page, 'Grafito local')).toHaveAttribute('aria-pressed', 'true')
    if (provider === 'Google Gemini') await shot(page, info.project.name, 'local')
    await button(page, provider).click()
    await expect(button(page, provider)).toHaveAttribute('aria-pressed', 'true')
    await expect(remember(page)).not.toBeChecked()
    const key = 'ejemplo-privado'
    if (provider === 'Mi computadora') {
      await page.getByLabel('URL del servidor', { exact: true }).fill(server)
      await shot(page, info.project.name, 'server')
      await page.getByLabel('Token Bearer (opcional)', { exact: true }).fill(key)
    } else {
      if (provider === 'Google Gemini') await shot(page, info.project.name, 'gemini')
      await secret(page).fill(key)
    }
    if (provider === 'OpenAI') await page.getByLabel('Modelo de OpenAI').selectOption('gpt-image-1')
    await page.getByLabel('Indicaciones adicionales', { exact: true }).fill('Trazo suave')
    expect(await stored(page)).not.toContain(key)
    expect(calls).toHaveLength(0)
    await button(page, 'Generar dibujo').click()
    await expect(dialog(page)).toHaveCount(0, { timeout: 30000 })
    await expect(page.locator('h1')).toHaveText('Acabado a lápiz')
    expect(calls).toHaveLength(1)
    const [request] = calls
    expect(request.url()).toBe(endpoints[provider])
    expect(request.method()).toBe('POST')
    if (provider === 'OpenAI') {
      expect(request.headers()['content-type']).toContain('multipart/form-data')
      expect(request.postDataBuffer()?.includes(Buffer.from('gpt-image-1'))).toBe(true)
    }
    if (provider === 'Google Gemini') {
      expect(request.headers()['x-goog-api-key']).toBe(key)
      expect(request.postDataJSON().generationConfig.responseModalities).toEqual(['IMAGE', 'TEXT'])
    } else {
      expect(request.headers().authorization).toBe((provider === 'fal.ai' ? 'Key ' : 'Bearer ') + key)
    }
    if (provider === 'Mi computadora') {
      const { mimeType, imageBase64, prompt } = request.postDataJSON()
      expect(mimeType).toBe('image/png')
      expect(imageBase64).toMatch(/^iVBOR/)
      expect(prompt).toContain('Trazo suave')
    }

    const final = await sample(page)
    expect(final).toMatchObject({ width: guide.width, height: guide.height, color: 0 })
    expect(final.paper).toBeGreaterThan(100)
    expect(final.dark).toBeGreaterThan(100)
    expect(final.hash).not.toBe(local.hash)
    await step(page, '01 Esfera craneal')
    expect(await sample(page)).toEqual(guide)
    await step(page, '07 Silueta y masas')
    const studies = new Set([(await sample(page)).hash])
    for (let i = 0; i < 3; i++) {
      await button(page, 'Siguiente').click()
      studies.add((await sample(page)).hash)
    }
    expect(studies.size).toBe(4)
    expect(await sample(page)).toEqual(final)
    if (provider === 'Mi computadora') await checkZip(page, guide.width, guide.height)

    await open(page)
    await button(page, 'Grafito local').click()
    await button(page, 'Usar grafito local').click()
    expect(await sample(page)).toEqual(local)
    await open(page)
    await button(page, provider).click()
    if (provider === 'OpenAI') {
      const model = page.getByLabel('Modelo de OpenAI')
      await model.selectOption('gpt-image-2.6-flare')
      await expect(button(page, 'Generar dibujo')).toBeVisible()
      await model.selectOption('gpt-image-1')
    }
    await button(page, 'Usar dibujo guardado').click()
    await expect(dialog(page)).toHaveCount(0, { timeout: 30000 })
    expect(await sample(page)).toEqual(final)
    expect(calls).toHaveLength(1)
    expect(await stored(page)).not.toContain(key)
    if (provider === 'Mi computadora') {
      await button(page, 'Nueva foto').click()
      await page.getByTestId('photo').setInputFiles({
        name: 'otra-referencia.png',
        mimeType: 'image/png',
        buffer: bytes,
      })
      await expect(page.locator('canvas[data-detection]')).toHaveAttribute('width', '240', {
        timeout: 30000,
      })
      await open(page)
      await expect(button(page, 'Grafito local')).toHaveAttribute('aria-pressed', 'true')
      await button(page, provider).click()
      await expect(button(page, 'Generar dibujo')).toBeVisible()
      expect(calls).toHaveLength(1)
    }
  })
}

test('recordar es opcional, se limita al proveedor y se puede revocar', async ({ page }) => {
  const calls = await start(page, (route) => route.abort())
  const key = 'solo-con-permiso'
  await open(page)
  await button(page, 'Google Gemini').click()
  await secret(page).fill(key)
  expect(await stored(page)).not.toContain(key)
  await remember(page).check()
  expect(await stored(page)).toContain(key)
  await button(page, 'OpenAI').click()
  await expect(secret(page)).toHaveValue('')
  await expect(remember(page)).not.toBeChecked()
  await page.reload()
  await open(page)
  await expect(button(page, 'Grafito local')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Google Gemini').click()
  await expect(secret(page)).toHaveValue(key)
  await expect(remember(page)).toBeChecked()
  await remember(page).uncheck()
  expect(await stored(page)).not.toContain(key)
  await button(page, 'Mi computadora').click()
  const endpoint = page.getByLabel('URL del servidor', { exact: true })
  const token = page.getByLabel('Token Bearer (opcional)', { exact: true })
  await endpoint.fill(server)
  await token.fill(key)
  await endpoint.fill('https://otro.tailnet.test/sketch')
  await expect(token).toHaveValue('')
  expect(await stored(page)).not.toContain(key)
  expect(calls).toHaveLength(0)
})

test('avisa de una clave rechazada y permite abortar el reintento sin perder el grafito', async ({
  page,
}) => {
  let release!: () => void
  const pause = new Promise<void>((resolve) => {
    release = resolve
  })
  let first = true
  const calls = await start(page, async (route) => {
    if (first) {
      first = false
      return route.fulfill({
        status: 401,
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { error: { message: 'Mensaje del servidor con datos privados' } },
      })
    }
    await pause
    await route.abort()
  })
  await button(page, 'Lápiz').click()
  const local = await sample(page)
  await open(page)
  await button(page, 'Google Gemini').click()
  await secret(page).fill('clave-invalida')
  await button(page, 'Generar dibujo').click()
  await expect(page.getByRole('alert')).toContainText('Revisa la clave API o el token')
  await expect(dialog(page)).not.toContainText('datos privados')
  await secret(page).fill('clave-alternativa')
  try {
    await button(page, 'Generar dibujo').click()
    await expect.poll(() => calls.length).toBe(2)
    await button(page, 'Cancelar').click()
    await expect(button(page, 'Generar dibujo')).toBeEnabled()
  } finally {
    release()
  }
  await button(page, 'Cerrar').click()
  expect(await sample(page)).toEqual(local)
  expect(calls).toHaveLength(2)
})
