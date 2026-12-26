import type { Page } from '@playwright/test'
import { button, controls, expect, menu, open, sample, test } from './helpers'

test.beforeEach(({ page }) => open(page))

/** Botones, campos y deslizadores visibles que no responden en 44 × 44 px. */
function small(page: Page) {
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

test('en pantallas táctiles, cada control responde en 44 × 44 px', async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, 'Con ratón se conserva la interfaz compacta')
  expect.soft(await small(page), 'inicio').toEqual([])
  await controls(page)
  expect.soft(await small(page), 'capas').toEqual([])
  await button(page, 'Ajustar guías').click()
  await page.screenshot({ path: info.outputPath('ajustes.png') })
  expect.soft(await small(page), 'ajustes').toEqual([])
  await button(page, 'Listo').click()
  await button(page, 'Lápiz de práctica').click()
  await page.screenshot({ path: info.outputPath('practica.png') })
  expect.soft(await small(page), 'práctica').toEqual([])
  await button(page, 'Motor de dibujo').click()
  await button(page, 'Mi computadora').click()
  await page.screenshot({ path: info.outputPath('motor.png') })
  expect.soft(await small(page), 'motor').toEqual([])
  await button(page, 'Cerrar').click()
  await menu(page)
  await page.screenshot({ path: info.outputPath('recorrido.png') })
  expect.soft(await small(page), 'recorrido').toEqual([])
})

test('las herramientas nunca tapan el papel', async ({ page }) => {
  const paper = (await page.locator('.paper').boundingBox())!
  for (const bar of ['.tools', '.zoom']) {
    const box = await page.locator(bar).boundingBox()
    if (!box) continue
    const apart =
      box.x + box.width <= paper.x ||
      box.x >= paper.x + paper.width ||
      box.y + box.height <= paper.y ||
      box.y >= paper.y + paper.height
    expect(apart, bar).toBe(true)
  }
})

test('las guías se corrigen solo con el teclado', async ({ page }) => {
  await menu(page)
  await button(page, '06 Rasgos faciales').click()
  await controls(page)
  await button(page, 'Ajustar guías').click()
  const original = await sample(page)
  await page.getByRole('slider', { name: 'Posición horizontal' }).press('ArrowRight')
  expect((await sample(page)).hash).not.toBe(original.hash)
  await button(page, 'Restablecer ajustes').click()
  expect(await sample(page)).toEqual(original)
  await button(page, 'Puntos').click()
  const mouth = page.getByRole('button', { name: /^Boca/ })
  const eye = (await page.getByRole('button', { name: /^Ojo derecho/ }).boundingBox())!
  const before = (await mouth.boundingBox())!
  await mouth.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('ArrowDown')
  const after = (await mouth.boundingBox())!
  expect(after.x).toBeGreaterThan(before.x + 3)
  expect(after.y).toBeGreaterThan(before.y)
  expect(await page.getByRole('button', { name: /^Ojo derecho/ }).boundingBox()).toEqual(eye)
  // Enfocar un punto fuera de la vista no desplaza el lienzo.
  await page.locator('.studio').evaluate((studio) => studio.scrollTo(0, 200))
  expect(await page.locator('.studio').evaluate((studio) => studio.scrollTop)).toBe(0)
  // Las flechas movieron el punto, no el paso.
  await expect(page.locator('h1')).toHaveText('Rasgos faciales')
  await button(page, 'Restablecer ajustes').click()
  await button(page, 'Recuperar ajustes').click()
  expect((await mouth.boundingBox())!.x).toBeCloseTo(after.x, 1)
})

test('los diálogos y el recorrido devuelven el foco a donde estaba', async ({ page }) => {
  const trigger = button(page, 'Nueva foto')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()

  const toggle = button(page, 'Ver pasos')
  if (!(await toggle.isVisible())) return
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(button(page, '01 Esfera craneal')).toBeFocused()
  await expect(page.locator('header')).toHaveAttribute('inert', '')
  await page.keyboard.press('Escape')
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
})

test('los avisos y el cambio de paso se anuncian en regiones que no se recrean', async ({ page }) => {
  const step = page.getByRole('status').filter({ hasText: 'Paso 1 de 10' })
  await expect(step).toHaveCount(1)
  const same = await step.elementHandle()
  await button(page, 'Siguiente').click()
  expect(await same!.textContent()).toBe('Paso 2 de 10: Ejes del rostro')
  expect(await same!.evaluate((element) => element.isConnected)).toBe(true)
})

test('la política de contenido bloquea scripts en línea y destinos sin cifrar', async ({
  page,
  browserName,
}) => {
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(policy).toContain("default-src 'none'")
  expect(policy).not.toMatch(/unsafe-inline|'unsafe-eval'|\s\*/)
  const blocked = await page.evaluate(async () => {
    const reports: string[] = []
    // La comprobación automática mira la consola; esta infracción es intencionada.
    document.addEventListener('securitypolicyviolation', (e) => reports.push(e.effectiveDirective))
    const script = document.createElement('script')
    script.textContent = 'window.intruso = true'
    document.head.append(script)
    await fetch('http://example.org/').catch(() => {})
    await new Promise((resolve) => setTimeout(resolve, 100))
    return { reports, ran: 'intruso' in window }
  })
  expect(blocked.ran).toBe(false)
  expect(blocked.reports.join()).toContain('script-src')
  if (browserName === 'chromium') expect(blocked.reports.join()).toContain('connect-src')
})
