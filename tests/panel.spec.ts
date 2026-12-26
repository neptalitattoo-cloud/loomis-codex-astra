import type { Page } from '@playwright/test'
import { button, controls, expect, menu, open, small, test } from './helpers'

const paper = async (page: Page) => (await page.locator('.paper').boundingBox())!
const panel = async (page: Page) => (await page.locator('aside').boundingBox())!

/** El papel, las herramientas y el panel se reparten el sitio sin taparse. */
async function apart(page: Page) {
  const tools = (await page.locator('.tools').boundingBox())!
  const sheet = await paper(page)
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(tools.y)
  expect(tools.y + tools.height).toBeLessThanOrEqual((await panel(page)).y)
  const { width } = page.viewportSize()!
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
}

test.beforeEach(({ page }) => open(page))

test.describe('móvil', () => {
  test.beforeEach(({ page }) => {
    test.skip(page.viewportSize()!.width > 700, 'El panel inferior solo existe en el móvil')
  })

  test('el panel se pliega a una fila y el papel ocupa el sitio libre', async ({ page }) => {
    const low = page.viewportSize()!.height < 740
    const before = await paper(page)
    // Antes, a 390 × 664 px, el papel medía 259 px de alto.
    expect(before.height).toBeGreaterThan(low ? 280 : 390)
    await apart(page)
    await button(page, 'Plegar panel').click()
    await expect(button(page, 'Desplegar panel')).toHaveAttribute('aria-expanded', 'false')
    expect((await paper(page)).height).toBeGreaterThan(before.height * (low ? 1.4 : 1.08))
    expect((await panel(page)).height).toBeLessThan(80)
    await apart(page)
    expect(await small(page)).toEqual([])
    // Plegado se puede seguir el recorrido.
    await button(page, 'Siguiente').click()
    await expect(page.locator('h1')).toHaveText('Ejes del rostro')
    await expect(page.locator('h1')).toBeVisible()
    await button(page, 'Desplegar panel').click()
    await expect(page.getByText('Curva el eje central')).toBeVisible()
    expect((await paper(page)).height).toBeCloseTo(before.height, 0)
  })

  test('al practicar se pliega solo, y vuelve al terminar', async ({ page }) => {
    const before = await panel(page)
    await button(page, 'Lápiz de práctica').click()
    expect((await panel(page)).height).toBeLessThan(80)
    await apart(page)
    await button(page, 'Terminar práctica').click()
    expect((await panel(page)).height).toBeCloseTo(before.height, 0)
    // Quien prefiera leer la lección mientras dibuja puede desplegarlo, y se recuerda.
    await button(page, 'Lápiz de práctica').click()
    await button(page, 'Desplegar panel').click()
    expect((await panel(page)).height).toBeCloseTo(before.height, 0)
    await button(page, 'Terminar práctica').click()
    await button(page, 'Plegar panel').click()
    await button(page, 'Lápiz de práctica').click()
    expect((await panel(page)).height).toBeCloseTo(before.height, 0)
  })

  test('ajustar guías deja a la vista todos los controles y más foto', async ({ page }) => {
    const { height } = page.viewportSize()!
    await controls(page)
    await button(page, 'Ajustar guías').click()
    await apart(page)
    for (const name of ['Posición horizontal', 'Posición vertical', 'Escala', 'Rotación']) {
      const box = (await page.getByRole('slider', { name }).boundingBox())!
      expect(box.y + box.height, name).toBeLessThanOrEqual(height)
    }
    // Antes de este panel, a 390 × 664 px quedaban unos 220 px de papel.
    const open = (await paper(page)).height
    expect(open).toBeGreaterThan(290)
    await button(page, 'Plegar panel').click()
    await expect(page.getByRole('slider', { name: 'Escala' })).toBeHidden()
    await expect(page.getByText('Arrastra sobre la foto para mover todas las guías.')).toBeVisible()
    expect((await paper(page)).height).toBeGreaterThanOrEqual(Math.max(open, 385))
    await apart(page)
    expect(await small(page)).toEqual([])
    await button(page, 'Listo').click()
    await expect(button(page, 'Lápiz de práctica')).toBeVisible()
  })

  test('al arrastrar un punto, el panel se aparta y la foto no se mueve', async ({ page }) => {
    await menu(page)
    await button(page, '06 Rasgos faciales').click()
    await controls(page)
    await button(page, 'Ajustar guías').click()
    await button(page, 'Puntos').click()
    // Sin deslizadores que mostrar, el panel de Puntos ya nace plegado.
    expect((await panel(page)).height).toBeLessThan(100)
    await apart(page)
    const sheet = await paper(page)
    const pin = page.locator('[data-pin="473"]')
    const before = (await pin.boundingBox())!
    const [x, y] = [before.x + before.width / 2, before.y + before.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 2, y + 1)
    // Un toque sin arrastre no hace parpadear el panel.
    await expect(page.locator('aside')).toHaveCSS('opacity', '1')
    await page.mouse.move(x + 18, y + 9, { steps: 4 })
    await expect(page.locator('aside')).toHaveCSS('opacity', '0')
    await expect
      .poll(async () => (await panel(page)).y)
      .toBeGreaterThanOrEqual(page.viewportSize()!.height)
    expect(await paper(page)).toEqual(sheet)
    await page.mouse.up()
    await expect(page.locator('aside')).toHaveCSS('opacity', '1')
    await apart(page)
    const after = (await pin.boundingBox())!
    expect(after.x - before.x).toBeCloseTo(18, 0)
    expect(after.y - before.y).toBeCloseTo(9, 0)
    await button(page, 'Restablecer ajustes').click()
    await button(page, 'Listo').click()
    await expect(pin).toHaveCount(0)
  })
})

test('en tableta vertical, el papel usa el ancho y el panel queda debajo', async ({ page }) => {
  const { width, height } = page.viewportSize()!
  test.skip(width <= 700 || height < width, 'Solo tableta en vertical')
  const sheet = await paper(page)
  // Con el panel a un lado, el papel medía 395 px.
  expect(sheet.width).toBeGreaterThan(430)
  expect((await panel(page)).y).toBeGreaterThan(sheet.y + sheet.height)
  await button(page, 'Ajustar guías').click()
  const done = (await button(page, 'Listo').boundingBox())!
  expect(done.y + done.height).toBeLessThanOrEqual(height)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
})
