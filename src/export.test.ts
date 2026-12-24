import { strFromU8, unzipSync } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { guide, layerPng, layersZip, saveBlob, type Layer } from './export'

function layer(name: string, kind: Layer['kind'] = 'opaque'): Layer {
  const canvas = {
    width: 3,
    height: 1,
    toBlob: (callback: BlobCallback, mime: string) => callback(new Blob([name], { type: mime })),
  } as HTMLCanvasElement
  return { name, kind, canvas }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('PNG para Procreate', () => {
  it.each(['opaque', 'transparent'] as const)('conserva intacta la capa %s', async (kind) => {
    const png = await layerPng(layer('Original', kind))
    expect(png.type).toBe('image/png')
    expect(await png.text()).toBe('Original')
  })

  it('convierte el grafito en negro transparente por franjas sin modificar el original', async () => {
    const input = layer('Línea', 'graphite')
    input.canvas.height = 257
    const pixels = [0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255]
    const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(pixels) }))
    const putImageData = vi.fn()
    const output = layer('Salida').canvas
    Object.assign(input.canvas, { getContext: () => ({ getImageData }) })
    Object.assign(output, { getContext: () => ({ putImageData }) })
    vi.stubGlobal('document', { createElement: () => output })

    expect(await (await layerPng(input)).text()).toBe('Salida')
    expect(getImageData.mock.calls).toEqual([
      [0, 0, 3, 256],
      [0, 256, 3, 1],
    ])
    expect(putImageData).toHaveBeenCalledTimes(2)
    expect(putImageData).toHaveBeenLastCalledWith(
      {
        data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 127, 0, 0, 0, 0]),
      },
      0,
      256,
    )
    expect(input.canvas.height).toBe(257)
    expect(output.width).toBe(0)
    expect(output.height).toBe(0)
  })

  it('avisa cuando el navegador no puede codificar el PNG', async () => {
    const input = layer('Vacía')
    input.canvas.toBlob = (callback) => callback(null)
    await expect(layerPng(input)).rejects.toThrow('PNG')
    input.canvas.width = 0
    await expect(layerPng(input)).rejects.toThrow('tamaño')
  })
})

describe('Archivo de capas', () => {
  it('mantiene el orden, identifica duplicados y evita crear rutas con los nombres', async () => {
    const inputs = [layer('Papel'), layer('../Línea / lápiz'), layer('Línea / lápiz'), layer('...')]
    const zip = await layersZip(inputs)
    expect(zip.type).toBe('application/zip')
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
    const names = ['01-papel.png', '02-linea-lapiz.png', '03-linea-lapiz.png', '04-capa.png']
    expect(Object.keys(files)).toEqual([...names, 'GUIA.txt'])
    expect(names.map((name) => strFromU8(files[name]))).toEqual(inputs.map((input) => input.name))
    const instructions = strFromU8(files['GUIA.txt'])
    expect(instructions).toContain(guide)
    expect(instructions).toContain('3 × 1 px')
    expect(instructions).toContain(names.join('\n'))
  })

  it('rechaza archivos vacíos o con capas de dimensiones distintas', async () => {
    await expect(layersZip([])).rejects.toThrow('No hay capas')
    const other = layer('Capa')
    other.canvas.height++
    await expect(layersZip([layer('Papel'), other])).rejects.toThrow('dimensiones')
  })

  it('inicia la descarga local y libera el enlace y su URL', () => {
    vi.useFakeTimers()
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    const append = vi.fn()
    vi.stubGlobal('document', { createElement: () => link, body: { append } })
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    saveBlob(new Blob(['archivo']), 'capas.zip')
    expect(append).toHaveBeenCalledWith(link)
    expect(link.download).toBe('capas.zip')
    expect(link.href).toMatch(/^blob:/)
    expect(link.click).toHaveBeenCalledOnce()
    expect(link.remove).toHaveBeenCalledOnce()
    expect(revoke).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith(link.href)
  })
})
