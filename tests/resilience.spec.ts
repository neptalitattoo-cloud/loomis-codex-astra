import type { Page } from '@playwright/test'
import { button, canvas, drag, expect, open, sample, settle, test, upload } from './helpers'

// Con el service worker activo, las rutas simuladas no ven las peticiones.
test.use({ serviceWorkers: 'block' })

/** Retiene las peticiones que coincidan hasta llamar a la función devuelta. */
async function hold(page: Page, pattern: string) {
  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  await page.route(pattern, async (route) => {
    await gate
    await route.continue()
  })
  return release
}

test('una demo lenta no reemplaza la foto elegida mientras cargaba', async ({ page }) => {
  const release = await hold(page, '**/retrato.jpg')
  await page.goto('./')
  await upload(page)
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  release()
  await page.waitForTimeout(800)
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected')
  await expect(canvas(page)).toHaveAttribute('width', '700')
  await expect(page.getByText('Rostro detectado')).toBeVisible()
})

test('un detector que no carga no se confunde con una foto sin rostro', async ({ page }) => {
  await open(page)
  await page.route('**/vision/**', (route) => route.abort())
  await upload(page)
  const failure = page.getByText('No se pudo iniciar el detector de rostros. Tu foto es válida')
  await expect(failure).toBeVisible({ timeout: 30000 })
  await expect(canvas(page)).toHaveAttribute('data-detection', 'manual')
  await expect(page.getByText('No se detectó un rostro')).toHaveCount(0)
  await button(page, 'Reintentar').click()
  await expect(failure).toBeVisible({ timeout: 30000 })
  await page.unroute('**/vision/**')
  await button(page, 'Reintentar').click()
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  await expect(page.getByText('Rostro detectado')).toBeVisible()
})

test('el rostro se busca en un worker, sin cargar el modelo en la página', async ({ page }) => {
  await open(page)
  const webgl = await page.evaluate(
    () => /Chrome/.test(navigator.userAgent) && !!new OffscreenCanvas(1, 1).getContext('webgl2'),
  )
  test.skip(
    !webgl,
    'Sin WebGL en los workers, como en el WebKit de pruebas, el análisis va en la página',
  )
  const workers: string[] = []
  const requests: string[] = []
  page.on('worker', (worker) => workers.push(worker.url()))
  page.on('request', (request) => requests.push(request.url()))
  await upload(page)
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  expect(workers.some((url) => url.includes('/vision.worker'))).toBe(true)
  // La página solo descarga su propia copia de MediaPipe si el worker falla.
  expect(requests.some((url) => url.includes('/vision_bundle'))).toBe(false)
})

test('si falla el dibujo, lo explica y permite reintentar', async ({ page }) => {
  await page.route('**/assets/pencil*', (route) => route.abort())
  await page.goto('./')
  await button(page, 'Lápiz').click()
  await expect(page.getByText('No se pudo preparar el dibujo.')).toBeVisible()
  await expect(page.getByText('Preparando el dibujo…')).toHaveCount(0)
  await button(page, 'Exportar').click()
  await expect(page.getByRole('dialog')).toContainText('sin él no se pueden exportar las capas')
  await page.unroute('**/assets/pencil*')
  await page.getByRole('dialog').getByRole('button', { name: 'Reintentar dibujo' }).click()
  await expect(button(page, 'Descargar capas para Procreate')).toBeEnabled()
  await button(page, 'Cerrar').click()
  await expect(page.getByText('No se pudo preparar el dibujo.')).toHaveCount(0)
  expect((await sample(page)).black).toBeGreaterThan(1000)
})

test('insistir con Escape durante un análisis no bloquea los diálogos', async ({ page }) => {
  await open(page)
  const release = await hold(page, '**/vision/**')
  await upload(page)
  await expect(page.getByText('Analizando el rostro…')).toBeVisible()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Analizando el rostro…')).toBeVisible()
  release()
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  // Los atajos y los diálogos siguen respondiendo.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('h1')).toHaveText('Ejes del rostro')
  await button(page, 'Exportar').click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('un error al pintar muestra una salida y conserva los trazos', async ({ page }) => {
  await open(page)
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  const ink = await sample(page, true)
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await button(page, 'Siguiente').click()
  await expect(page.getByRole('alert')).toContainText('El taller se ha detenido')
  await button(page, 'Volver a cargar').click()
  await settle(page)
  expect(await sample(page, true)).toEqual(ink)

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await button(page, 'Siguiente').click()
  await button(page, 'Borrar el trabajo guardado y empezar de nuevo').click()
  await settle(page)
  expect((await sample(page, true)).opaque).toBe(0)
})
