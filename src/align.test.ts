import { afterEach, describe, expect, it, vi } from 'vitest'
import { externalStudies, faceTransform } from './align'
import { detectFace } from './detection'
import { demoPoints } from './geometry'
import { canvasOf, studiesFor, type Project } from './studio'

vi.mock('./detection', () => ({ detectFace: vi.fn() }))
vi.mock('./studio', () => ({ canvasOf: vi.fn(), studiesFor: vi.fn() }))

describe('Registro del dibujo en las coordenadas de las guías', () => {
  it('recupera escala uniforme, rotación y desplazamiento de toda la malla', () => {
    const drawing = demoPoints.map(({ x, y }) => ({
      x: 0.6 * x - 0.2 * y + 100,
      y: 0.2 * x + 0.6 * y - 25,
    }))
    const [a, b, c, d, tx, ty] = faceTransform(drawing, demoPoints)!
    const errors = drawing.map(({ x, y }, i) =>
      Math.hypot(a * x + c * y + tx - demoPoints[i].x, b * x + d * y + ty - demoPoints[i].y),
    )
    expect(Math.max(...errors)).toBeLessThan(1e-6)
  })

  it('descarta caras incompletas, degeneradas, reflejadas o con un cambio extremo de escala', () => {
    for (const mesh of [
      [],
      demoPoints.map(() => ({ x: 0, y: 0 })),
      demoPoints.map(({ x, y }) => ({ x: 1122 - x, y })),
      demoPoints.map(({ x, y }) => ({ x: x * 10, y: y * 10 })),
      demoPoints.map(({ x, y }) => ({ x: y, y: -x })),
    ]) {
      expect(faceTransform(mesh, demoPoints)).toBeNull()
    }
  })
})

function pixels(gray: number): ImageData {
  const data = new Uint8ClampedArray(4 * 8 * 4)
  for (let i = 0; i < data.length; i += 4) data.set([gray, gray, gray, 255], i)
  return { data, width: 4, height: 8, colorSpace: 'srgb' }
}

function setup() {
  const source = { width: 4, height: 8 } as HTMLCanvasElement
  const project: Project = { source, automatic: true, demo: true, points: demoPoints }
  const input = pixels(232)
  input.data.set([95, 98, 97, 255])
  const ctx = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn(),
    getImageData: vi.fn(() => input),
    putImageData: vi.fn(),
  }
  const canvas = { ...source, getContext: () => ctx } as unknown as HTMLCanvasElement
  vi.mocked(canvasOf).mockReturnValue(canvas)
  const studies = { line: pixels(10), values: pixels(20), final: pixels(30), masses: pixels(40) }
  vi.mocked(studiesFor).mockResolvedValue(studies)
  const decode = vi.fn().mockResolvedValue(undefined)
  const remove = vi.fn()
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 480
      naturalHeight = 240
      decode = decode
      removeAttribute = remove
    },
  )
  const controller = new AbortController()
  const run = () => externalStudies(project, new Blob(), controller.signal)
  return { project, input, ctx, canvas, studies, decode, remove, controller, run }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

describe('Estudios externos', () => {
  it('vuelve a pintar el original con la transformación y conserva los tres estudios del worker', async () => {
    const { run, project, ctx, canvas, controller, studies } = setup()
    const original = structuredClone(project)
    vi.mocked(detectFace).mockResolvedValue(demoPoints.map(({ x, y }) => ({ x: x + 20, y: y - 50 })))
    const result = await run()
    expect(canvasOf).toHaveBeenCalledWith(project.source, true)
    expect(ctx.setTransform).toHaveBeenCalledWith(1, 0, -0, 1, expect.closeTo(-20), expect.closeTo(50))
    expect(ctx.drawImage).toHaveBeenCalledTimes(2)
    expect(studiesFor).toHaveBeenCalledWith(canvas, false, controller.signal)
    expect(result.line).toBe(studies.line)
    expect(result.masses).toBe(studies.masses)
    expect(result.values).toBe(studies.values)
    expect(result.final.data.slice(4).every((v) => v === 255)).toBe(true)
    const [r, g, b, alpha] = result.final.data
    expect([r, g, b, alpha]).toEqual([r, r, r, 255])
    expect(r).toBeGreaterThan(70)
    expect(r).toBeLessThan(110)
    expect(project).toEqual(original)
    expect(canvas.width).toBe(0)
    expect(canvas.height).toBe(0)
  })

  it('encaja sin estirar sobre blanco cuando falla el detector del dibujo', async () => {
    const { ctx, run } = setup()
    vi.mocked(detectFace).mockRejectedValue(new Error('Sin detector'))
    await run()
    expect(ctx.drawImage).toHaveBeenCalledExactlyOnceWith(expect.anything(), 0, 3, 4, 2)
    expect(ctx.setTransform).not.toHaveBeenCalled()
  })

  it('respeta la plantilla manual y reduce el color del resultado a grafito', async () => {
    const { project, input, run } = setup()
    project.automatic = false
    for (let i = 0; i < 16; i += 4) input.data.set([192, 68, 13, 255], i)
    const { final } = await run()
    expect(detectFace).not.toHaveBeenCalled()
    expect(final.data[0]).toBeLessThan(50)
    expect(final.data[0]).toEqual(final.data[1])
    expect(final.data[0]).toEqual(final.data[2])
    expect(final.data[3]).toBe(255)
  })

  it('libera el lienzo y la URL de una imagen corrupta', async () => {
    const { run, decode, canvas } = setup()
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    decode.mockRejectedValue(new Error('Imagen no válida'))
    await expect(run()).rejects.toThrow('No se pudo abrir el dibujo')
    expect(studiesFor).not.toHaveBeenCalled()
    expect(canvas.width).toBe(0)
    expect(revoke).toHaveBeenCalledOnce()
  })

  it('descarta una respuesta cancelada durante la detección antes de lanzar el worker', async () => {
    const { run, controller, remove } = setup()
    vi.mocked(detectFace).mockImplementation(async () => {
      controller.abort()
      return null
    })
    await expect(run()).rejects.toMatchObject({ name: 'AbortError' })
    expect(remove).toHaveBeenCalledWith('src')
    expect(studiesFor).not.toHaveBeenCalled()
  })
})
