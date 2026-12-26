import { expect, test as base, type Page } from '@playwright/test'
import sharp from 'sharp'

// Ninguna prueba puede incumplir la política de contenido de la versión compilada.
export const test = base.extend<{ policy: void }>({
  policy: [
    async ({ page }, use, info) => {
      const violations: string[] = []
      // Para hacer una captura en WebKit, Playwright inserta un <style> propio.
      let capturing = false
      const screenshot = page.screenshot.bind(page)
      page.screenshot = async (options) => {
        capturing = true
        try {
          return await screenshot(options)
        } finally {
          capturing = false
        }
      }
      page.on('console', (message) => {
        const text = message.text()
        if (!/content[- ]security[- ]policy/i.test(text)) return
        if (!capturing || !text.includes('style-src')) violations.push(text)
      })
      await use()
      if (!info.title.startsWith('la política de contenido')) expect(violations).toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const canvas = (page: Page) => page.locator('canvas[data-detection]')

export async function open(page: Page) {
  await page.goto('./')
  await settle(page)
}
/** Espera a que la foto y sus cuatro estudios estén listos. */
export async function settle(page: Page) {
  await page.locator('.thumb canvas').first().waitFor({ state: 'attached' })
  await page.evaluate(() => document.fonts.ready)
}
export async function controls(page: Page) {
  const panel = button(page, 'Controles de capas')
  if (await panel.isVisible()) await panel.tap()
}
export async function menu(page: Page) {
  const toggle = button(page, 'Ver pasos')
  if (await toggle.isVisible()) await toggle.tap()
}
export async function drag(page: Page, dx = 30, dy = 20) {
  const box = (await page.locator('.paper').boundingBox())!
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.52
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 9 })
  await page.mouse.up()
}
export function sample(page: Page, ink = false) {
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
/** El retrato de la demo como archivo propio, para que pase por el detector. */
export async function upload(page: Page, width = 700) {
  const buffer = await sharp('public/retrato.jpg').resize(width).png().toBuffer()
  await button(page, 'Nueva foto').click()
  await page
    .getByTestId('photo')
    .setInputFiles({ name: 'mi-retrato.png', mimeType: 'image/png', buffer })
}
