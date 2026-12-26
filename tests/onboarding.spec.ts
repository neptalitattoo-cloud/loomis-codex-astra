import type { Page } from '@playwright/test'
import { button, expect, menu, settle, small, test } from './helpers'

test.use({ welcome: true })

const key = 'loomis.onboarding.v1'
const welcome = (page: Page) => page.getByRole('dialog', { name: 'Bienvenida al taller' })
const title = (page: Page) => welcome(page).getByRole('heading')
const inside = (page: Page, name: string) => welcome(page).getByRole('button', { name, exact: true })
const saved = (page: Page) => page.evaluate((key) => localStorage.getItem(key), key)

async function fits(page: Page) {
  const box = (await welcome(page).boundingBox())!
  const { width, height } = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  expect(box.y + box.height).toBeLessThanOrEqual(height)
  // Ni desplazamiento lateral ni texto escondido bajo los botones.
  expect(
    await welcome(page).evaluate((el) => [
      el.scrollWidth <= el.clientWidth,
      el.scrollHeight <= el.clientHeight,
    ]),
  ).toEqual([true, true])
}

test('la bienvenida recorre tres pantallas, no se repite y se puede volver a abrir', async ({
  page,
}) => {
  await page.goto('./')
  await expect(welcome(page)).toBeVisible()
  await expect(title(page)).toHaveText('De tu foto al retrato, paso a paso')
  await expect(welcome(page)).toContainText('gratis, funciona sin conexión')
  await expect(inside(page, 'Atrás')).toHaveCount(0)
  expect(await welcome(page).evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await fits(page)
  const live = await welcome(page).locator('[aria-live]').elementHandle()

  await inside(page, 'Siguiente').click()
  await expect(title(page)).toHaveText('Practica encima con tu lápiz')
  await expect(welcome(page)).toContainText('Apple Pencil')
  await expect(welcome(page)).toContainText('se guarda solo')
  await fits(page)
  // El lector de pantalla anuncia el cambio: la región es la misma y nunca se recrea.
  expect(await live!.evaluate((el) => el.isConnected && el.textContent)).toContain('Apple Pencil')

  await inside(page, 'Atrás').click()
  await expect(title(page)).toHaveText('De tu foto al retrato, paso a paso')
  await expect(inside(page, 'Siguiente')).toBeFocused()
  await inside(page, 'Siguiente').click()
  await inside(page, 'Siguiente').click()
  await expect(title(page)).toHaveText('La IA es opcional')
  await expect(welcome(page)).toContainText('Empiezas con 0')
  await expect(welcome(page)).toContainText('2K: 1 moneda')
  await expect(welcome(page)).toContainText('mayores de 18 años')
  await fits(page)
  expect(await saved(page)).toBeNull()
  await inside(page, 'Empezar a dibujar').click()
  await expect(welcome(page)).toHaveCount(0)
  expect(await saved(page)).toBe('completado')

  await page.reload()
  await settle(page)
  await expect(welcome(page)).toHaveCount(0)
  await menu(page)
  await button(page, 'Ayuda y atajos').click()
  await button(page, 'Ver la bienvenida').click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(title(page)).toHaveText('De tu foto al retrato, paso a paso')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('se puede saltar con el botón o con Escape, y las flechas no cambian de paso', async ({ page }) => {
  await page.goto('./')
  await settle(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(title(page)).toHaveText('La IA es opcional')
  await page.keyboard.press('ArrowLeft')
  await expect(title(page)).toHaveText('Practica encima con tu lápiz')
  await page.keyboard.press('Escape')
  await expect(welcome(page)).toHaveCount(0)
  await expect(page.locator('h1')).toHaveText('Esfera craneal')
  expect(await saved(page)).toBe('saltado')
  await page.reload()
  await settle(page)
  await expect(welcome(page)).toHaveCount(0)

  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await inside(page, 'Saltar').click()
  await expect(welcome(page)).toHaveCount(0)
  expect(await saved(page)).toBe('saltado')
  // El taller responde nada más cerrarla.
  await button(page, 'Siguiente').click()
  await expect(page.locator('h1')).toHaveText('Ejes del rostro')
})

test('en pantallas táctiles, se desliza y sus botones miden al menos 44 px', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'Solo pantallas táctiles')
  await page.goto('./')
  const { width, height } = page.viewportSize()!
  const swipe = async (from: number, to: number) => {
    const contact = { pointerId: 1, pointerType: 'touch', clientY: height / 3, bubbles: true }
    await page
      .locator('.welcome-page')
      .dispatchEvent('pointerdown', { ...contact, clientX: from * width })
    await page.locator('.welcome-page').dispatchEvent('pointerup', { ...contact, clientX: to * width })
  }
  await swipe(0.7, 0.3)
  await expect(title(page)).toHaveText('Practica encima con tu lápiz')
  expect(await small(page)).toEqual([])
  await swipe(0.5, 0.52)
  await expect(title(page)).toHaveText('Practica encima con tu lápiz')
  await swipe(0.3, 0.7)
  await expect(title(page)).toHaveText('De tu foto al retrato, paso a paso')
})
