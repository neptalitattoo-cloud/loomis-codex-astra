import { test, expect, type Page } from '@playwright/test'
import { steps } from '../src/lessons'
import sharp from 'sharp'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}
async function controls(page: Page) {
  const panel = button(page, 'Controles de capas')
  if (await panel.isVisible()) await panel.tap()
}
async function menu(page: Page) {
  const open = button(page, 'Ver pasos')
  if (await open.isVisible()) await open.tap()
}
async function drag(page: Page, dx = 30, dy = 20) {
  const box = (await page.locator('.paper').boundingBox())!
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.52
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 9 })
  await page.mouse.up()
}
function sample(page: Page, ink = false) {
  return page
    .locator(ink ? 'canvas[aria-label="Práctica"]' : 'canvas[data-detection]')
    .evaluate((canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let orange = 0,
        black = 0,
        opaque = 0,
        hash = 1
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] - data[i + 1] > 45 && data[i] > 180) orange++
        if (data[i + 3]) opaque++
        if (data[i] < 120 && data[i + 3] > 100) black++
        hash = (Math.imul(hash, 31) + data[i + 2]) | 0
      }
      return { orange, black, opaque, hash }
    })
}
async function ready(page: Page) {
  await page.locator('.thumb canvas').first().waitFor({ state: 'attached' })
  await page.evaluate(() => document.fonts.ready)
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await ready(page)
})

test('interfaz adaptada y recorrido completo con diez dibujos diferentes', async ({ page }, info) => {
  const box = (await page.locator('.paper').boundingBox())!
  const viewport = page.viewportSize()!
  const canvas = page.locator('canvas[data-detection]')
  await expect(canvas).toHaveAttribute('data-detection', 'demo')
  await expect(page.getByRole('heading', { name: 'Esfera craneal' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
  for (const name of [
    'Nueva foto',
    'Exportar',
    'Guías',
    'Siguiente',
    'Modo espejo',
    'Lápiz de práctica',
  ]) {
    const b = (await button(page, name).boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.y).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width).toBeLessThanOrEqual(viewport.width)
    expect(b.y + b.height).toBeLessThanOrEqual(viewport.height)
    expect(
      b.x + b.width <= box.x ||
        b.x >= box.x + box.width ||
        b.y + b.height <= box.y ||
        b.y >= box.y + box.height,
      name,
    ).toBe(true)
  }
  await page.screenshot({ path: info.outputPath('inicio.png'), scale: 'css', animations: 'disabled' })
  const hashes = new Set<number>()
  for (const [i, s] of steps.entries()) {
    if (i > 0) await button(page, 'Siguiente').click()
    await expect(page.locator('h1')).toHaveText(s.title)
    const result = await sample(page)
    hashes.add(result.hash)
    if (i < 6) expect(result.orange).toBeGreaterThan(500)
    else expect(result.orange).toBe(0)
    if (i === 5 || i === 9)
      await page.screenshot({
        path: info.outputPath('paso-' + (i + 1) + '.png'),
        scale: 'css',
        animations: 'disabled',
      })
  }
  expect(hashes.size).toBe(10)
  await button(page, 'Exportar capas').click()
  await expect(page.getByRole('dialog')).toContainText('12 PNG')
  await page.getByText('Cómo importar en Procreate').click()
  await expect(page.getByText(/En Archivos/)).toBeVisible()
  await button(page, 'Cerrar').click()
  await button(page, 'Paso anterior').click()
  await expect(page.locator('h1')).toHaveText('Luz y sombra')
  await menu(page)
  await button(page, '03 Plano lateral').click()
  await expect(page.locator('h1')).toHaveText('Plano lateral')
})

test('vistas, visibilidad, ajuste por arrastre, escala y radio independientes', async ({ page }) => {
  const original = await sample(page)
  await button(page, 'Foto').click()
  const photo = await sample(page)
  expect(photo.orange).toBe(0)
  await button(page, 'Lápiz').click()
  const pencil = await sample(page)
  expect(pencil.orange).toBe(0)
  expect(pencil.hash).not.toEqual(photo.hash)
  await button(page, 'Guías').click()
  await controls(page)
  await button(page, 'Ocultar guías loomis').click()
  expect((await sample(page)).orange).toBe(0)
  await button(page, 'Mostrar guías loomis').click()
  await button(page, 'Ocultar fotografía').click()
  expect((await sample(page)).black).toBe(0)
  await button(page, 'Restablecer opacidades').click()
  expect(await sample(page)).toEqual(original)
  await button(page, 'Ajustar guías').click()
  await drag(page)
  const moved = await sample(page)
  expect(moved.hash).not.toBe(original.hash)
  await page.getByRole('slider', { name: 'Escala' }).press('ArrowRight')
  expect((await sample(page)).hash).not.toBe(moved.hash)
  await page.getByRole('slider', { name: 'Rotación' }).press('ArrowRight')
  await button(page, 'Esfera').click()
  const rotated = await sample(page)
  await page.getByRole('slider', { name: 'Radio' }).press('ArrowLeft')
  expect((await sample(page)).hash).not.toBe(rotated.hash)
  await button(page, 'Restablecer ajustes').click()
  await button(page, 'Listo').click()
  expect(await sample(page)).toEqual(original)
  await button(page, 'Siguiente').click()
  await controls(page)
  const combined = await sample(page)
  await page.getByRole('checkbox', { name: 'Guías anteriores' }).uncheck()
  expect((await sample(page)).orange).toBeLessThan(combined.orange)
})

test('espejo, rejilla, zoom, enfoque, lápiz, goma y recuperación de trazos', async ({ page }) => {
  await button(page, 'Cuadrícula').click()
  await expect(page.locator('.grid-lines')).toBeVisible()
  await button(page, 'Modo espejo').click()
  await expect(page.locator('.paper')).toHaveCSS('transform', /matrix\(-1,/)
  await button(page, 'Modo enfoque').click()
  const box = (await page.locator('.paper').boundingBox())!
  await button(page, 'Acercar').click()
  expect((await page.locator('.paper').boundingBox())!.width).toBeGreaterThan(box.width)
  await drag(page)
  await button(page, 'Encajar en pantalla').click()
  expect((await page.locator('.paper').boundingBox())!.x).toBeCloseTo(box.x, 0)
  await button(page, 'Salir del modo enfoque').click()
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  const withInk = await sample(page, true)
  expect(withInk.black).toBeGreaterThan(30)
  await button(page, 'Deshacer').click()
  expect((await sample(page, true)).opaque).toEqual(0)
  await button(page, 'Rehacer').click()
  expect(await sample(page, true)).toEqual(withInk)
  await button(page, 'Goma de borrar').click()
  await drag(page, 12, 8)
  expect((await sample(page, true)).opaque).toBeLessThan(withInk.opaque)
  await button(page, 'Borrar práctica').click()
  await button(page, 'Borrar todos los trazos').click()
  expect((await sample(page, true)).opaque).toBe(0)
})

test('sin red desde la recarga, detecta una imagen nueva y aísla el fondo', async ({
  page,
  context,
}) => {
  const requests: string[] = []
  context.on('request', (req) => {
    if ((!req.url().startsWith(page.url()) && /^https?:/.test(req.url())) || req.method() !== 'GET')
      requests.push(req.url())
  })
  const paths = await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    const keys = await caches.keys()
    const cache = await caches.open(keys.find((k) => k.startsWith('loomis:'))!)
    return (await cache.keys()).map((x) => x.url)
  })
  for (const asset of [
    'manifest.webmanifest',
    'retrato.jpg',
    'face_landmarker.task',
    'vision_wasm_internal.wasm',
    'vision_wasm_nosimd_internal.wasm',
    'selfie_segmenter.tflite',
  ]) {
    expect(paths.some((path) => path.endsWith(asset))).toBe(true)
  }
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.reload()
  await ready(page)
  await menu(page)
  await button(page, 'Ayuda y atajos').click()
  await expect(page.getByText('Disponible sin conexión')).toBeVisible()
  await button(page, 'Cerrar').click()
  const buffer = await sharp('public/retrato.jpg').resize(700).flop().png().toBuffer()
  await button(page, 'Nueva foto').click()
  await page
    .getByTestId('photo')
    .setInputFiles({ name: 'mi-retrato.png', mimeType: 'image/png', buffer })
  const canvas = page.locator('canvas[data-detection]')
  await expect(canvas).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  await expect(canvas).toHaveAttribute('width', '700')
  await ready(page)
  await button(page, 'Lápiz').click()
  await controls(page)
  await button(page, 'Aislar retrato').click()
  await expect(button(page, 'Restaurar fondo')).toBeVisible({ timeout: 20000 })
  await button(page, 'Restaurar fondo').click()
  await expect(button(page, 'Aislar retrato')).toBeVisible()
  expect(requests).toEqual([])
})

test('archivo inválido, plantilla manual sin rostro y recuperación de la demo', async ({ page }) => {
  await button(page, 'Nueva foto').click()
  const input = page.getByTestId('photo')
  await input.setInputFiles({
    name: 'vacia.png',
    mimeType: 'image/png',
    buffer: Buffer.from('corrupta'),
  })
  await expect(page.getByRole('alert')).toContainText('No se pudo abrir')
  const buffer = await sharp({ create: { width: 420, height: 380, channels: 3, background: '#fff' } })
    .png()
    .toBuffer()
  await input.setInputFiles({ name: 'papel.png', mimeType: 'image/png', buffer })
  await expect(page.locator('canvas[data-detection]')).toHaveAttribute('data-detection', 'manual', {
    timeout: 30000,
  })
  expect((await sample(page)).orange).toBeGreaterThan(100)
  await button(page, 'Nueva foto').click()
  await button(page, 'Usar foto de demostración').click()
  await expect(page.locator('canvas[data-detection]')).toHaveAttribute('data-detection', 'demo')
})

test('corrige una facción con su marcador, sin mover el resto', async ({ page }) => {
  await menu(page)
  await button(page, '06 Rasgos faciales').click()
  const original = await sample(page)
  await controls(page)
  await button(page, 'Ajustar guías').click()
  await button(page, 'Puntos').click()
  const pins = page.locator('.pin')
  await expect(pins).toHaveCount(6)
  const eye = page.locator('[data-pin="473"]')
  const mouth = page.locator('[data-pin="13"]')
  const lastMouth = await mouth.boundingBox()
  const box = (await eye.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 14, box.y + box.height / 2 + 7, { steps: 5 })
  await page.mouse.up()
  expect((await eye.boundingBox())!.x - box.x).toBeCloseTo(14, 0)
  expect(await mouth.boundingBox()).toEqual(lastMouth)
  expect((await sample(page)).hash).not.toEqual(original.hash)
  await button(page, 'Restablecer ajustes').click()
  expect((await sample(page)).hash).toEqual(original.hash)
  await button(page, 'Listo').click()
  await expect(pins).toHaveCount(0)
})

test('el trazo responde al grosor y al dispositivo de entrada', async ({
  page,
  context,
  browserName,
}, info) => {
  await button(page, 'Lápiz de práctica').click()
  const bounds = (await page.locator('.paper').boundingBox())!
  const x = Math.floor(bounds.x + bounds.width / 2)
  const y = Math.floor(bounds.y + bounds.height / 2)
  const thickness = page.getByRole('slider', { name: 'Grosor del lápiz' })
  const touch = info.project.use.hasTouch
  async function dot() {
    if (touch) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    return (await sample(page, true)).opaque
  }
  await thickness.press('Home')
  const thin = await dot()
  expect(thin).toBeGreaterThan(0)
  await button(page, 'Deshacer').click()
  await thickness.press('End')
  expect(await dot()).toBeGreaterThan(thin * 2)
  await button(page, 'Deshacer').click()
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page)
    async function pen(force: number) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        pointerType: 'pen',
        button: 'left',
        buttons: 1,
        clickCount: 1,
        force,
      })
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        pointerType: 'pen',
        button: 'left',
        buttons: 0,
        clickCount: 1,
      })
      return (await sample(page, true)).black
    }
    const light = await pen(0.18)
    expect(light).toBeGreaterThan(0)
    await button(page, 'Deshacer').click()
    expect(await pen(0.93)).toBeGreaterThan(light * 2)
    if (touch) {
      await button(page, 'Deshacer').click()
      const contacts = (gap: number) => [
        { x: x - gap, y, id: 1 },
        { x: x + gap, y, id: 2 },
      ]
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: contacts(40) })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: contacts(70) })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await expect
        .poll(async () => (await page.locator('.paper').boundingBox())!.width)
        .toBeGreaterThan(bounds.width * 1.3)
      expect((await sample(page, true)).opaque).toEqual(0)
    }
  }
})
