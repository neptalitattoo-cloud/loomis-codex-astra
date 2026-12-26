import { expect, test as base, type Page } from '@playwright/test'
import sharp from 'sharp'

// La bienvenida solo aparece en la primera visita. Las pruebas la dan por vista en esta
// pestaña, igual que hace la app si localStorage está lleno, y no dejan rastro en él.
// Para probarla: test.use({ welcome: true }).
export const test = base.extend<{ welcome: boolean; seen: void; policy: void }>({
  welcome: [false, { option: true }],
  seen: [
    async ({ context, welcome }, use) => {
      if (!welcome)
        await context.addInitScript(() => {
          try {
            sessionStorage.setItem('loomis.onboarding.v1', 'saltado')
          } catch {
            // Las páginas en blanco no tienen almacenamiento.
          }
        })
      await use()
    },
    { auto: true },
  ],
  // Ninguna prueba puede incumplir la política de contenido de la versión compilada.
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
/** Botones, campos y deslizadores visibles que no responden en 44 × 44 px. */
export function small(page: Page) {
  return page.evaluate(() => {
    const scope = document.querySelector('dialog[open]') ?? document.body
    const failures: string[] = []
    for (const element of scope.querySelectorAll('button, select, summary, input, label.check')) {
      if (!(element instanceof HTMLElement) || element.closest('[inert]')) continue
      if (element.matches('[type=checkbox], .pin, .scrim, :disabled')) continue
      element.scrollIntoView({ block: 'center' })
      const { x, y, width, height } = element.getBoundingClientRect()
      if (!width || !height) continue
      const [cx, cy] = [x + width / 2, y + height / 2]
      // Prueba los cuatro extremos de un cuadrado de 44 px centrado en el control.
      const misses = [
        [-21, 0],
        [21, 0],
        [0, -21],
        [0, 21],
      ].filter(([dx, dy]) => {
        const [px, py] = [cx + dx, cy + dy]
        if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) return false
        const hit = document.elementFromPoint(px, py)
        return !hit || !(element.contains(hit) || hit.contains(element.closest('label')))
      })
      if (misses.length)
        failures.push(
          `${element.getAttribute('aria-label') ?? element.textContent} ${width | 0}×${height | 0} ${JSON.stringify(misses)}`,
        )
    }
    return failures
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
