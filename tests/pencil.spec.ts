import type { Page } from '@playwright/test'
import { button, expect, open, sample, test } from './helpers'

type Extra = { altitudeAngle?: number; azimuthAngle?: number; buttons?: number; pressure?: number }
type Contact = { id: number; type: 'pen' | 'touch'; x: number; y: number } & Extra

// Los motores no permiten simular un Apple Pencil y una palma a la vez. Se envían los
// mismos eventos de puntero que genera Safari en el iPad.
function pointer(page: Page, event: 'down' | 'move' | 'up' | 'cancel', contact: Contact) {
  return page.locator('.viewport').evaluate(
    (element, [event, { id, type, x, y, ...rest }]) => {
      element.dispatchEvent(
        new PointerEvent('pointer' + event, {
          pointerId: id,
          pointerType: type,
          clientX: x,
          clientY: y,
          button: event === 'move' ? -1 : 0,
          buttons: event === 'down' || event === 'move' ? 1 : 0,
          pressure: event === 'up' || event === 'cancel' ? 0 : 0.6,
          bubbles: true,
          cancelable: true,
          ...rest,
        }),
      )
    },
    [event, contact] as const,
  )
}
async function center(page: Page) {
  const { x, y, width, height } = (await page.locator('.paper').boundingBox())!
  return { x: x + width / 2, y: y + height / 2, width }
}
async function stroke(page: Page, id: number, x: number, y: number, rest: Extra = {}) {
  const pen = (dx: number): Contact => ({ id, type: 'pen', x: x + dx, y, ...rest })
  await pointer(page, 'down', pen(0))
  for (const dx of [15, 30, 45, 60]) await pointer(page, 'move', pen(dx))
  await pointer(page, 'up', pen(60))
}
const undone = (page: Page) => expect(button(page, 'Deshacer')).toBeDisabled()

test.beforeEach(async ({ page }) => {
  await open(page)
  await button(page, 'Lápiz de práctica').click()
})

test('la palma apoyada antes que el lápiz no amplía, no pinta y no interrumpe el trazo', async ({
  page,
}) => {
  const { x, y, width } = await center(page)
  const palm: Contact = { id: 10, type: 'touch', x: x + 40, y: y + 60 }
  // Llega primero la palma. Aún no se ha visto un lápiz: podría ser un dedo que dibuja.
  await pointer(page, 'down', palm)
  await pointer(page, 'move', { ...palm, x: palm.x + 8 })
  expect((await sample(page, true)).opaque).toBeGreaterThan(0)

  // El lápiz toma el control: se borra la marca y no empieza un pellizco.
  await pointer(page, 'down', { id: 20, type: 'pen', x, y })
  await pointer(page, 'move', { ...palm, x: palm.x + 90, y: palm.y + 40 })
  await pointer(page, 'move', { id: 20, type: 'pen', x: x + 50, y })
  // El sistema suele cancelar el contacto de la palma a mitad del trazo.
  await pointer(page, 'cancel', palm)
  await pointer(page, 'move', { id: 20, type: 'pen', x: x + 70, y })
  await pointer(page, 'up', { id: 20, type: 'pen', x: x + 70, y })
  const withPalm = await sample(page, true)
  expect(withPalm.black).toBeGreaterThan(30)
  expect((await center(page)).width).toBeCloseTo(width, 1)

  // Un único trazo, el del lápiz.
  await button(page, 'Deshacer').click()
  await undone(page)
  expect((await sample(page, true)).opaque).toBe(0)
})

test('con el lápiz en uso o recién levantado, dos contactos no hacen zoom', async ({ page }) => {
  const { x, y, width } = await center(page)
  const touch = (id: number, dx: number): Contact => ({ id, type: 'touch', x: x + dx, y: y + 50 })
  await stroke(page, 20, x, y)
  const ink = await sample(page, true)
  await pointer(page, 'down', touch(1, -20))
  await pointer(page, 'down', touch(2, 20))
  await pointer(page, 'move', touch(2, 120))
  await pointer(page, 'up', touch(1, -20))
  await pointer(page, 'up', touch(2, 120))
  expect((await center(page)).width).toBeCloseTo(width, 1)
  expect(await sample(page, true)).toEqual(ink)

  // Pasado un segundo, dos dedos vuelven a ampliar, pero uno solo no pinta.
  await page.waitForTimeout(1100)
  await pointer(page, 'down', touch(3, 0))
  await pointer(page, 'move', touch(3, 40))
  await pointer(page, 'up', touch(3, 40))
  expect(await sample(page, true)).toEqual(ink)
  await pointer(page, 'down', touch(4, -20))
  await pointer(page, 'down', touch(5, 20))
  await pointer(page, 'move', touch(5, 60))
  await pointer(page, 'up', touch(4, -20))
  await pointer(page, 'up', touch(5, 60))
  await expect.poll(async () => (await center(page)).width).toBeGreaterThan(width * 1.5)
})

test('acercar el lápiz sin tocar ya protege de la palma', async ({ page }) => {
  const { x, y } = await center(page)
  await pointer(page, 'move', { id: 20, type: 'pen', x, y, buttons: 0, pressure: 0 })
  await pointer(page, 'down', { id: 1, type: 'touch', x: x + 30, y: y + 60 })
  await pointer(page, 'move', { id: 1, type: 'touch', x: x + 60, y: y + 60 })
  await pointer(page, 'up', { id: 1, type: 'touch', x: x + 60, y: y + 60 })
  expect((await sample(page, true)).opaque).toBe(0)
  await undone(page)
})

test('inclinar el lápiz sombrea con el costado de la mina', async ({ page }) => {
  const { x, y } = await center(page)
  const supported = await page.evaluate(
    () =>
      new PointerEvent('pointerdown', { altitudeAngle: 0.5 } as PointerEventInit).altitudeAngle === 0.5,
  )
  test.skip(!supported, 'Este motor no informa del ángulo del lápiz')
  const ink = async (altitudeAngle: number, azimuthAngle: number) => {
    await stroke(page, 20, x - 30, y, { altitudeAngle, azimuthAngle })
    const { opaque } = await sample(page, true)
    await button(page, 'Deshacer').click()
    return opaque
  }
  const upright = await ink(Math.PI / 2, 0)
  // El trazo es horizontal: apoyado hacia abajo lo cruza, apoyado a la derecha lo sigue.
  expect(await ink(0.4, Math.PI / 2)).toBeGreaterThan(upright * 2)
  expect(await ink(0.4, 0)).toBeLessThan(upright * 1.4)
})

test('soltar un trazo no repinta los anteriores, y el resultado es idéntico', async ({ page }) => {
  const { x, y } = await center(page)
  await page.evaluate(() => {
    const counts = { clear: 0 }
    Object.assign(window, { counts })
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      counts.clear++
      return clear.apply(this, args)
    }
  })
  const cleared = () =>
    page.evaluate(() => (window as unknown as { counts: { clear: number } }).counts.clear)
  for (let i = 0; i < 4; i++) await stroke(page, 20, x - 40 + i * 6, y + i * 7)
  expect(await cleared()).toBe(0)
  const live = await sample(page, true)
  // Deshacer sí repinta. Rehacer añade el último trazo encima, sin borrar.
  await button(page, 'Deshacer').click()
  expect(await cleared()).toBe(1)
  await button(page, 'Rehacer').click()
  expect(await cleared()).toBe(1)
  expect(await sample(page, true)).toEqual(live)
})
