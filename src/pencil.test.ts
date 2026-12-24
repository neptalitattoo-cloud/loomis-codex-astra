import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { renderPencil } from './pencil'

// El motor sólo usa el constructor y el búfer RGBA de ImageData. Los E2E
// ejercitan además el objeto nativo al transferir los estudios desde el worker.
beforeAll(() => {
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray
      constructor(
        readonly width: number,
        readonly height: number,
      ) {
        this.data = new Uint8ClampedArray(width * height * 4)
      }
    },
  )
})
afterAll(() => vi.unstubAllGlobals())

function strip(width: number, height: number, luminance: (x: number, y: number) => number) {
  const image = new ImageData(width, height)
  for (let i = 0; i < width * height; i++) {
    const tone = luminance(i % width, Math.floor(i / width))
    image.data.set([tone, tone, tone, 255], i * 4)
  }
  return image
}

function tones(image: ImageData) {
  return image.data.filter((_, i) => i % 4 === 0)
}

describe('Estudios de grafito', () => {
  it('mantiene el papel blanco y opaco incluso cuando el original tiene transparencia', () => {
    const image = strip(40, 35, (x) => (x < 20 ? 0 : 255))
    for (let i = 0; i < image.data.length; i += 4) image.data[i + 3] = image.data[i]
    for (const result of Object.values(renderPencil(image))) {
      expect(result.data.every((v: number) => v === 255)).toBe(true)
    }
  })

  it('devuelve cuatro superficies independientes del mismo tamaño sin alterar la referencia', () => {
    const image = strip(101, 55, (x, y) => x + y)
    image.data[10] = 220
    const before = image.data.slice()
    const { line, final, values, masses } = renderPencil(image)
    const surfaces = [line, final, values, masses]
    expect(image.data).toEqual(before)
    expect(new Set(surfaces.map((s) => s.data.buffer)).size).toBe(4)
    for (const surface of surfaces) {
      expect([surface.width, surface.height]).toEqual([101, 55])
      expect(
        surface.data.every((v, i, data) => (i % 4 === 3 ? v === 255 : v === data[i - (i % 4)])),
      ).toBe(true)
    }
  })

  it('separa cinco valores y simplifica las masas sin invertir el orden de luz a sombra', () => {
    const study = renderPencil(strip(256, 24, (x) => x))
    expect([...new Set(tones(study.values))]).toEqual([34, 86, 145, 202, 255])
    expect([...new Set(tones(study.masses))]).toEqual([78, 166, 223, 255])
  })

  it('conserva la posición de un borde y deja limpias las zonas de tono plano', () => {
    const { line } = renderPencil(strip(100, 25, (x) => (x < 48 ? 16 : 254)))
    const row = tones(line).slice(1200, 1300)
    const darkest = Math.min(...row)
    expect(darkest).toBeLessThan(95)
    expect(Math.abs(row.indexOf(darkest) - 48)).toBeLessThanOrEqual(2)
    expect(row.slice(0, 33).every((t) => t === 255)).toBe(true)
    expect(row.slice(63).every((t) => t === 255)).toBe(true)
  })

  it('crea trazos reproducibles de grafito en medios tonos', () => {
    const input = strip(85, 67, () => 132)
    const sketch = tones(renderPencil(input).final)
    expect(sketch).toEqual(tones(renderPencil(input).final))
    expect(new Set(sketch).size).toBeGreaterThan(32)
    expect(Math.min(...sketch)).toBeGreaterThan(50)
  })

  it.each([
    [1, 1],
    [1, 25],
    [19, 1],
    [4, 2],
  ])('maneja fotos diminutas de %i × %i sin bordes espurios', (w, h) => {
    const { line, final } = renderPencil(strip(w, h, () => 20))
    expect(tones(line).every((t) => t === 255)).toBe(true)
    expect(tones(final).every((t) => t < 115)).toBe(true)
  })
})
