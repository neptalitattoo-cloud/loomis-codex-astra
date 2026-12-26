import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { button, canvas, controls, drag, expect, open, sample, settle, test, upload } from './helpers'

const recovered = (page: Page) => page.getByText('Recuperado tu último trabajo')
/** Más que el margen de 400 ms con el que se agrupan los cambios. */
const saved = (page: Page) => page.waitForTimeout(900)

test('al recargar recupera la foto, el paso, los ajustes, las opacidades y los trazos', async ({
  page,
}) => {
  await open(page)
  await upload(page)
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected', { timeout: 30000 })
  await settle(page)
  await button(page, 'Siguiente').click()
  await controls(page)
  await page.getByRole('slider', { name: 'Fotografía' }).press('Home')
  await button(page, 'Ajustar guías').click()
  await page.getByRole('slider', { name: 'Escala' }).press('ArrowRight')
  await button(page, 'Listo').click()
  await button(page, 'Modo espejo').click()
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  await drag(page, -40, 30)
  await button(page, 'Deshacer').click()
  await drag(page, 10, -40)
  const guides = await sample(page)
  const ink = await sample(page, true)
  expect(ink.black).toBeGreaterThan(30)
  await saved(page)

  await page.reload()
  await settle(page)
  await expect(recovered(page)).toBeVisible()
  await expect(canvas(page)).toHaveAttribute('data-detection', 'detected')
  await expect(canvas(page)).toHaveAttribute('width', '700')
  await expect(page.locator('h1')).toHaveText('Ejes del rostro')
  await expect(page.locator('.paper')).toHaveCSS('transform', /matrix\(-1,/)
  expect(await sample(page)).toEqual(guides)
  expect(await sample(page, true)).toEqual(ink)

  // Lo recuperado se puede seguir editando y se vuelve a guardar.
  await button(page, 'Lápiz de práctica').click()
  await button(page, 'Deshacer').click()
  const shorter = await sample(page, true)
  expect(shorter.opaque).toBeLessThan(ink.opaque)
  await saved(page)
  await page.reload()
  await settle(page)
  expect(await sample(page, true)).toEqual(shorter)
})

test('empezar de nuevo borra el trabajo guardado y no reaparece', async ({ page }) => {
  await open(page)
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  await saved(page)
  await page.reload()
  await settle(page)
  await button(page, 'Empezar de nuevo').click()
  await expect(page.getByRole('dialog')).toContainText('no se puede deshacer')
  await button(page, 'Borrar y empezar de nuevo').click()
  await expect(page.getByText('Proyecto borrado')).toBeVisible()
  expect((await sample(page, true)).opaque).toBe(0)
  await saved(page)
  await page.reload()
  await settle(page)
  await expect(recovered(page)).toHaveCount(0)
  expect((await sample(page, true)).opaque).toBe(0)
  // Sin nada propio que perder, el diálogo de foto no ofrece borrarlo.
  await button(page, 'Nueva foto').click()
  await expect(page.getByText('se guardan solos en este navegador')).toBeVisible()
  await expect(button(page, 'Borrar este proyecto y empezar de nuevo')).toHaveCount(0)
})

test('sin almacenamiento, el taller funciona y avisa antes de perder trazos', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Bloqueado', 'SecurityError')
    }
  })
  await open(page)
  await saved(page)
  await expect(page.getByText('no puede guardar tu trabajo')).toHaveCount(0)
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  expect((await sample(page, true)).black).toBeGreaterThan(30)
  await expect(page.getByText('no puede guardar tu trabajo')).toBeVisible()
  // El aviso permanece hasta cerrarlo.
  await page.waitForTimeout(6000)
  await button(page, 'Cerrar aviso').click()
  await expect(page.getByText('no puede guardar tu trabajo')).toHaveCount(0)
})

test('dos pestañas nunca mezclan sus trazos', async ({ page, context }) => {
  await open(page)
  await button(page, 'Lápiz de práctica').click()
  await drag(page)
  await saved(page)
  const other = await context.newPage()
  await open(other)
  await button(other, 'Lápiz de práctica').click()
  await button(other, 'Deshacer').click()
  await drag(other, -50, 10)
  await drag(other, 0, 60)
  await saved(other)
  // La primera pestaña, que no conoce esos trazos, guarda la última.
  await drag(page, 60, -30)
  const last = await sample(page, true)
  await saved(page)
  await other.reload()
  await settle(other)
  expect(await sample(other, true)).toEqual(last)
})

test.describe('dibujo externo', () => {
  test.use({ serviceWorkers: 'block' })

  test('un dibujo de pago se recupera sin volver a enviarlo', async ({ page }) => {
    let calls = 0
    const image = (await readFile('public/retrato.jpg')).toString('base64')
    await page.route('https://**/*', async (route) => {
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*, authorization',
      }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      calls++
      await route.fulfill({ json: { data: [{ b64_json: image }] }, headers })
    })
    await open(page)
    await button(page, 'Motor de dibujo').click()
    await button(page, 'OpenAI').click()
    await page.getByLabel('Clave API', { exact: true }).fill('clave-de-prueba')
    await button(page, 'Generar dibujo').click()
    await expect(page.locator('h1')).toHaveText('Acabado a lápiz', { timeout: 30000 })
    const drawing = await sample(page)
    await saved(page)

    await page.reload()
    await settle(page)
    await expect(page.locator('.engine-trigger')).toHaveClass(/external/)
    await expect.poll(async () => (await sample(page)).hash, { timeout: 30000 }).toBe(drawing.hash)
    expect(calls).toBe(1)
    // La clave no se guarda con el proyecto, y el dibujo sigue disponible sin ella.
    await button(page, 'Motor de dibujo').click()
    await expect(page.getByLabel('Clave API', { exact: true })).toHaveValue('')
    await expect(button(page, 'Usar dibujo guardado')).toBeVisible()
    await button(page, 'Grafito local').click()
    await button(page, 'Usar grafito local').click()
    expect((await sample(page)).hash).not.toBe(drawing.hash)
  })
})
