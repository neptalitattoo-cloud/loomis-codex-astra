import { readFile } from 'node:fs/promises'
import type { Locator } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import sharp from 'sharp'
import { expect, test } from './helpers'

const layers = [
  '01-papel-blanco.png',
  '02-foto-de-referencia.png',
  '03-esfera-craneal.png',
  '04-ejes-del-rostro.png',
  '05-plano-lateral.png',
  '06-mandibula.png',
  '07-tercios-faciales.png',
  '08-rasgos-faciales.png',
  '09-silueta-y-masas.png',
  '10-linea-limpia.png',
  '11-luz-y-sombra.png',
  '12-acabado-a-lapiz.png',
  '13-practica.png',
]

async function download(button: Locator, filename: string) {
  const [file] = await Promise.all([button.page().waitForEvent('download'), button.click()])
  expect(file.suggestedFilename()).toBe(filename)
  return readFile(await file.path())
}

async function decode(bytes: Uint8Array, width: number, height: number) {
  const image = sharp(bytes)
  expect(await image.metadata()).toMatchObject({ format: 'png', width, height })
  return image.ensureAlpha().raw().toBuffer()
}

function coverage(pixels: Buffer) {
  let clear = 0,
    visible = 0,
    opaque = 0
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) clear++
    if (pixels[i] > 64) visible++
    if (pixels[i] === 255) opaque++
  }
  return { clear, visible, opaque }
}

test('descarga el retrato, la práctica y las capas alineadas para Procreate', async ({ page }) => {
  await page.goto('./')
  const ink = page.getByLabel('Práctica', { exact: true })
  await expect(ink).toBeVisible()
  await page.getByRole('button', { name: 'Lápiz de práctica' }).click()
  const box = (await ink.boundingBox())!
  const y = box.y + box.height * 0.5
  await page.mouse.move(box.x + box.width * 0.35, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, y, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeEnabled()

  await page.getByRole('button', { name: 'Exportar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Exportar' })
  const { width, height } = await sharp('public/retrato.jpg').metadata()
  await expect(dialog).toContainText(`${width} × ${height} px`)
  await expect(dialog).toContainText('13 PNG')
  const png = dialog.getByRole('button', { name: 'PNG', exact: true })
  const portrait = await decode(await download(png, 'Loomis-retrato.png'), width, height)
  expect(coverage(portrait).opaque).toBe(width * height)
  await dialog.getByRole('combobox', { name: 'Capa PNG' }).selectOption({ label: 'Mis trazos' })
  const practice = await decode(await download(png, 'Loomis-practica.png'), width, height)
  // El navegador redondea las coordenadas del puntero a píxeles de pantalla.
  const center = 4 * (Math.floor(height / 2) * width + Math.floor(width / 2))
  const tolerance = Math.ceil(height / box.height) + 1
  let centerAlpha = 0
  for (let dy = -tolerance; dy <= tolerance; dy++) {
    centerAlpha = Math.max(centerAlpha, practice[center + dy * 4 * width + 3])
  }
  expect(centerAlpha).toBeGreaterThan(64)

  const zip = dialog.getByRole('button', { name: 'Descargar capas para Procreate' })
  const files = unzipSync(await download(zip, 'Loomis-Procreate.zip'))
  expect(Object.keys(files)).toEqual([...layers, 'GUIA.txt'])
  const guide = strFromU8(files['GUIA.txt'])
  expect(guide).toContain('Insertar un archivo')
  expect(guide).toContain(layers.join('\n'))

  for (const [i, name] of layers.entries()) {
    const data = await decode(files[name], width, height)
    const { visible, clear, opaque } = coverage(data)
    if (i < 2) {
      expect(opaque, name).toBe(width * height)
      expect(
        data.every((channel) => channel === 255),
        name,
      ).toBe(i === 0)
    } else {
      expect(visible, name).toBeGreaterThan(100)
      expect(clear, name).toBeGreaterThan(100)
    }
    if (name === '12-acabado-a-lapiz.png') {
      // La capa de grafito compuesta sobre papel debe reconstruir el PNG individual.
      let error = 0
      for (let j = 0; j < data.length; j += 4) {
        const gray = 255 - data[j + 3]
        error = Math.max(error, data[j], data[j + 1], data[j + 2], Math.abs(gray - portrait[j]))
      }
      expect(error).toBeLessThanOrEqual(1)
    }
    if (name === '13-practica.png') expect(data.equals(practice)).toBe(true)
  }
})
