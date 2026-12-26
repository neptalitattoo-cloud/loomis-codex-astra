import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { button, expect, open, sample, settle, small, test } from './helpers'

// Como en external.spec.ts: con el service worker activo, las rutas simuladas no
// interceptan las peticiones.
test.use({ serviceWorkers: 'block' })

const wallet = (page: Page) => page.getByRole('button', { name: /^Monedero/ })
const shop = (page: Page) => page.getByRole('dialog', { name: 'Tienda de monedas' })
const engine = (page: Page) => page.getByRole('dialog', { name: 'Motor de dibujo' })
const balance = (page: Page, coins: string) =>
  expect(wallet(page)).toHaveAccessibleName(`Monedero: ${coins}. Abrir la tienda`)
const pack = (page: Page, name: string) =>
  shop(page).getByRole('button', { name: new RegExp('^Comprar ' + name) })
const close = (page: Page) => page.getByRole('dialog').last().getByRole('button', { name: 'Cerrar' })

async function buy(page: Page, name = 'Boceto') {
  await wallet(page).click()
  await pack(page, name).click()
  await expect(shop(page).getByRole('status').first()).toContainText('No se ha cobrado nada')
  await close(page).click()
}
async function withCoins(page: Page) {
  await button(page, 'Motor de dibujo').click()
  await button(page, 'IA con monedas').click()
}
/** Peticiones que saldrían del sitio. Ninguna función con monedas puede hacerlas en la web. */
function outgoing(page: Page) {
  const urls: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET' || !/^(http:\/\/127\.0\.0\.1:4173|blob:|data:)/.test(request.url()))
      urls.push(request.url())
  })
  return urls
}

test('el monedero empieza a cero y una compra de prueba suma monedas sin cobrar', async ({
  page,
}, info) => {
  const urls = outgoing(page)
  await open(page)
  await balance(page, '0 monedas')
  const box = (await wallet(page).boundingBox())!
  if (info.project.use.hasTouch) {
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
  await wallet(page).click()
  await expect(shop(page)).toContainText('Modo sandbox (web): compras simuladas sin cobro real.')
  await expect(shop(page)).toContainText('Modo local: siempre gratis')
  await expect(shop(page)).toContainText('IA 2K: 1 moneda · IA 4K: 2 monedas')
  await expect(shop(page)).toContainText('0 monedas incluidas al instalar')
  await expect(page.getByTestId('saldo')).toHaveText('0 monedas')
  for (const [name, text] of [
    // El precio lleva un espacio de no separación.
    ['Boceto', /8 monedas.*0,37\s€\/moneda.*2,99\s€/],
    ['Estudio', /25 monedas.*0,28\s€\/moneda.*6,99\s€/],
    ['Taller', /60 monedas.*0,23\s€\/moneda.*13,99\s€/],
    ['Maestro', /150 monedas.*0,19\s€\/moneda.*27,99\s€/],
  ] as const)
    await expect(pack(page, name)).toContainText(text)
  await expect(pack(page, 'Estudio')).toContainText('Recomendado')
  expect(await shop(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  if (info.project.use.hasTouch) expect(await small(page)).toEqual([])

  await pack(page, 'Boceto').click()
  await expect(page.getByText('Compra simulada: 8 monedas más. No se ha cobrado nada.')).toBeVisible()
  await expect(page.getByTestId('saldo')).toHaveText('8 monedas')
  await shop(page).getByText('Movimientos recientes').click()
  await expect(shop(page).getByRole('listitem').filter({ hasText: 'Paquete Boceto' })).toContainText(
    '+8',
  )
  await close(page).click()
  await expect(shop(page)).toHaveCount(0)
  await expect(wallet(page)).toBeFocused()
  await balance(page, '8 monedas')

  await page.reload()
  await settle(page)
  await balance(page, '8 monedas')
  await wallet(page).click()
  await button(page, 'Restaurar compras').click()
  await expect(shop(page)).toContainText('No hay compras que restaurar. Las monedas son consumibles')
  await expect(page.getByTestId('saldo')).toHaveText('8 monedas')
  await shop(page).getByText('Movimientos recientes').click()
  await button(page, 'Reiniciar saldo de prueba').click()
  await expect(page.getByTestId('saldo')).toHaveText('0 monedas')
  await expect(shop(page)).toContainText('Aún no hay movimientos.')
  await page.keyboard.press('Escape')
  await balance(page, '0 monedas')
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(urls).toEqual([])
})

test('el modo local dibuja, avanza y exporta sin monedas ni movimientos', async ({ page }) => {
  await open(page)
  await button(page, 'Motor de dibujo').click()
  await expect(engine(page)).toContainText('nunca gastas monedas')
  await button(page, 'Ver acabado a lápiz').click()
  await expect(page.locator('h1')).toHaveText('Acabado a lápiz')
  expect((await sample(page)).black).toBeGreaterThan(1000)
  await button(page, 'Exportar').click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page, 'Descargar capas para Procreate').click(),
  ])
  expect(file.suggestedFilename()).toBe('Loomis-Procreate.zip')
  await close(page).click()
  await balance(page, '0 monedas')
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
})

test('sin saldo ofrece la tienda, y al volver el dibujo está a un toque', async ({ page }) => {
  await open(page)
  await withCoins(page)
  await expect(engine(page)).toContainText('Tienes 0 monedas')
  await expect(engine(page)).toContainText('se simulan en tu dispositivo. Tu foto no se envía')
  await expect(page.getByRole('button', { name: /^Generar dibujo/ })).toHaveCount(0)
  await button(page, 'Conseguir monedas').click()
  await expect(shop(page)).toBeVisible()
  await pack(page, 'Boceto').click()
  await expect(page.getByTestId('saldo')).toHaveText('8 monedas')
  await page.keyboard.press('Escape')
  await expect(shop(page)).toHaveCount(0)
  // El motor sigue abierto donde estaba, y el foco vuelve al botón que ahora genera.
  await expect(button(page, 'IA con monedas')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Generar dibujo · 1 moneda')).toBeFocused()
  await button(page, '4K 2 monedas').click()
  await expect(button(page, 'Generar dibujo · 2 monedas')).toBeVisible()
})

test('un dibujo cuesta 1 moneda en 2K y 2 en 4K, y repetirlo es gratis', async ({ page }) => {
  const urls = outgoing(page)
  await open(page)
  await buy(page)
  await button(page, 'Lápiz').click()
  const local = await sample(page)
  await withCoins(page)
  await button(page, 'Generar dibujo · 1 moneda').click()
  await expect(engine(page)).toHaveCount(0, { timeout: 30000 })
  await expect(page.locator('h1')).toHaveText('Acabado a lápiz')
  await balance(page, '7 monedas')
  const drawing = await sample(page)
  expect(drawing.hash).not.toBe(local.hash)

  await button(page, 'Motor de dibujo').click()
  await expect(engine(page)).toContainText('sin gastar monedas')
  await button(page, '4K 2 monedas').click()
  await button(page, 'Generar dibujo · 2 monedas').click()
  await expect(engine(page)).toHaveCount(0, { timeout: 30000 })
  await balance(page, '5 monedas')

  // Volver al grafito local y recuperar el dibujo pagado no cuesta nada.
  await button(page, 'Motor de dibujo').click()
  await button(page, 'Grafito local').click()
  await button(page, 'Usar grafito local').click()
  expect(await sample(page)).toEqual(local)
  await withCoins(page)
  await button(page, '2K 1 moneda').click()
  await button(page, 'Usar dibujo guardado').click()
  await expect(engine(page)).toHaveCount(0, { timeout: 30000 })
  expect((await sample(page)).hash).toBe(drawing.hash)
  await balance(page, '5 monedas')

  await wallet(page).click()
  await shop(page).getByText('Movimientos recientes').click()
  const rows = shop(page).locator('.shop-history li')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText(/Dibujo IA 4K.*−2/)
  await expect(rows.nth(1)).toContainText(/Dibujo IA 2K.*−1/)
  await close(page).click()

  // El dibujo y el saldo siguen ahí al volver, sin pagar otra vez.
  await page.waitForTimeout(900)
  await page.reload()
  await settle(page)
  await expect(page.locator('.engine-trigger')).toHaveClass(/external/)
  await button(page, 'Motor de dibujo').click()
  await expect(button(page, '2K 1 moneda')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Usar dibujo guardado')).toBeVisible()
  await balance(page, '5 monedas')
  expect(urls).toEqual([])
})

test('si la generación falla o se cancela, las monedas vuelven', async ({ page }) => {
  await open(page)
  await buy(page)
  await page.route('**/assets/pencil*', (route) => route.abort())
  await withCoins(page)
  await button(page, 'Generar dibujo · 1 moneda').click()
  await expect(engine(page).getByRole('alert')).toHaveText(
    'No se pudo preparar el dibujo. Revisa la imagen y vuelve a intentarlo. Tus monedas han vuelto al saldo.',
  )
  await expect(engine(page)).toContainText('Tienes 8 monedas')

  let release!: () => void
  const gate = new Promise<void>((resolve) => (release = resolve))
  await page.unroute('**/assets/pencil*')
  await page.route('**/assets/pencil*', async (route) => {
    await gate
    await route.abort()
  })
  try {
    await button(page, 'Generar dibujo · 1 moneda').click()
    await expect(engine(page)).toContainText('Simulando la respuesta de la IA')
    await expect(engine(page)).toContainText('Tienes 7 monedas')
    await close(page).click()
    await expect(engine(page)).toContainText('tus monedas volverán al saldo')
    await button(page, 'Cancelar').click()
    await expect(engine(page).getByRole('alert')).toHaveText(
      'Generación cancelada. Tus monedas han vuelto al saldo.',
    )
    await expect(engine(page)).toContainText('Tienes 8 monedas')
  } finally {
    release()
  }
  await close(page).click()
  await wallet(page).click()
  await shop(page).getByText('Movimientos recientes').click()
  await expect(shop(page).getByRole('listitem').filter({ hasText: 'Reembolso' })).toHaveCount(2)
  await expect(page.getByTestId('saldo')).toHaveText('8 monedas')
})

test('la clave propia sigue funcionando y no toca el monedero', async ({ page }) => {
  const image = (await readFile('public/retrato.jpg')).toString('base64')
  await page.route('https://**/*', async (route) => {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*, authorization',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    await route.fulfill({ json: { data: [{ b64_json: image }] }, headers })
  })
  await open(page)
  await buy(page)
  await button(page, 'Motor de dibujo').click()
  await button(page, 'OpenAI').click()
  await expect(engine(page)).not.toContainText('Tienes 8 monedas')
  await page.getByLabel('Clave API', { exact: true }).fill('clave-de-prueba')
  await button(page, 'Generar dibujo').click()
  await expect(engine(page)).toHaveCount(0, { timeout: 30000 })
  await expect(page.locator('h1')).toHaveText('Acabado a lápiz')
  await balance(page, '8 monedas')
})

test('en la app de las tiendas no hay claves propias ni monedas de prueba', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { Capacitor: { isNativePlatform: () => true } })
  })
  await open(page)
  await button(page, 'Motor de dibujo').click()
  await expect(button(page, 'Grafito local')).toBeVisible()
  await expect(button(page, 'OpenAI')).toHaveCount(0)
  await expect(button(page, 'Mi computadora')).toHaveCount(0)
  await button(page, 'IA con monedas').click()
  await expect(engine(page)).not.toContainText('sandbox')
  await button(page, 'Conseguir monedas').click()
  await expect(shop(page)).toContainText('aún no está disponible en esta versión')
  await expect(shop(page).getByRole('button', { name: /^Comprar/ })).toHaveCount(0)
  await expect(button(page, 'Reiniciar saldo de prueba')).toHaveCount(0)
})

test('dos pestañas muestran el mismo saldo', async ({ page, context }) => {
  await open(page)
  const other = await context.newPage()
  await open(other)
  await buy(other, 'Estudio')
  await balance(page, '25 monedas')
})
