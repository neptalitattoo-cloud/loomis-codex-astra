import { describe, expect, it } from 'vitest'
import { applyMask } from './isolate'

function sample(width: number): ImageData {
  const data = new Uint8ClampedArray(width * 4)
  for (let x = 0; x < width; x++) data.set([23, 71, 107, 255], x * 4)
  return { data, width, height: 1, colorSpace: 'srgb' }
}

describe('Separación del fondo', () => {
  it('conserva los colores del sujeto y atenúa el borde sobre un blanco opaco', () => {
    const mask = Float32Array.of(0, 0.1, 0.5, 0.9, 1)
    const result = applyMask(sample(mask.length), mask)
    expect([...result.data]).toEqual([
      255, 255, 255, 255, 255, 255, 255, 255, 139, 163, 181, 255, 23, 71, 107, 255, 23, 71, 107, 255,
    ])
  })

  it('respeta la transparencia del original incluso en zonas clasificadas como persona', () => {
    const image = sample(3)
    image.data[7] = 0
    image.data[11] = 128
    const { data } = applyMask(image, Float32Array.of(0, 1, 1))
    expect([...data.slice(4, 8)]).toEqual([255, 255, 255, 255])
    expect([...data.slice(8)]).toEqual([139, 163, 181, 255])
  })

  it.each([
    { kind: 'sin sujeto', data: [0, 0, 0] },
    { kind: 'sin fondo', data: [1, 1, 1] },
    { kind: 'ambigua', data: [0.4, 0.6, 0.5] },
    { kind: 'corrupta', data: [0, NaN, 1] },
    { kind: 'de otra resolución', data: [0, 1] },
  ])('rechaza una máscara $kind sin modificar la foto', ({ data }) => {
    const image = sample(3)
    const original = image.data.slice()
    expect(() => applyMask(image, Float32Array.from(data))).toThrow('separar')
    expect(image.data).toEqual(original)
  })
})
