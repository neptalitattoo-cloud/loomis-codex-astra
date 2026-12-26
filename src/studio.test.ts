import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { detectFace } from './detection'
import { demoPoints } from './geometry'
import { locateFace, openPhoto, paintStroke, studiesFor, type InkPoint } from './studio'

vi.mock('./detection', () => ({ detectFace: vi.fn() }))
const fallback = vi.hoisted(() => ({ renderPencil: vi.fn() }))
vi.mock('./pencil', () => fallback)

const pixels = { width: 2, height: 2 } as ImageData
const context = {
  fillRect: vi.fn(),
  drawImage: vi.fn(),
  getImageData: vi.fn(() => pixels),
  imageSmoothingQuality: 'low',
}
const canvas = (width = 100, height = 80) =>
  ({ width, height, getContext: () => context }) as unknown as HTMLCanvasElement
const size = { naturalWidth: 3400, naturalHeight: 1700 }

beforeEach(() => {
  Object.assign(size, { naturalWidth: 3400, naturalHeight: 1700 })
  vi.stubGlobal('document', { createElement: () => canvas() })
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      naturalWidth = size.naturalWidth
      naturalHeight = size.naturalHeight
      decode = async () => {}
    },
  )
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  context.getImageData.mockReturnValue(pixels)
})

describe('abrir una foto', () => {
  it('reduce con alta calidad a 1700 px y entrega los puntos detectados', async () => {
    vi.mocked(detectFace).mockResolvedValue(demoPoints)
    const project = await openPhoto(new Blob())
    expect(project.source).toMatchObject({ width: 1700, height: 850 })
    expect(context.imageSmoothingQuality).toBe('high')
    expect(project).toMatchObject({ demo: false, automatic: true, detectorFailed: false })
    expect(project.points).toBe(demoPoints)
  })

  it('distingue una foto sin rostro de un detector que no arranca', async () => {
    vi.mocked(detectFace).mockResolvedValueOnce(null)
    expect(await locateFace(canvas())).toMatchObject({ automatic: false, detectorFailed: false })
    vi.mocked(detectFace).mockRejectedValueOnce(new Error('Sin red'))
    const failed = await locateFace(canvas())
    expect(failed).toMatchObject({ automatic: false, detectorFailed: true })
    // En ambos casos queda la plantilla para trabajar a mano.
    expect(failed.points).toHaveLength(demoPoints.length)
  })

  it('una carga sustituida por otra no entrega su resultado, aunque termine después', async () => {
    const old = new AbortController()
    let finish!: () => void
    vi.mocked(detectFace).mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve(demoPoints))),
    )
    const slow = openPhoto(new Blob(), old.signal)
    await vi.waitFor(() => expect(detectFace).toHaveBeenCalled())
    old.abort()
    vi.mocked(detectFace).mockResolvedValueOnce(null)
    expect(await openPhoto(new Blob(), new AbortController().signal)).toMatchObject({ automatic: false })
    finish()
    await expect(slow).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('rechaza una imagen diminuta y un lienzo sin memoria', async () => {
    size.naturalWidth = 20
    await expect(openPhoto(new Blob())).rejects.toThrow('demasiado pequeña')
    size.naturalWidth = 400
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
    await expect(openPhoto(new Blob())).rejects.toThrow('No hay memoria')
  })
})

describe('calcular los estudios', () => {
  const studies = { final: pixels }
  const terminate = vi.fn()
  function worker(respond: (self: { onmessage: (e: unknown) => void; onerror: () => void }) => void) {
    vi.stubGlobal(
      'Worker',
      class {
        onmessage = () => {}
        onerror = () => {}
        terminate = terminate
        postMessage() {
          queueMicrotask(() => respond(this))
        }
      },
    )
  }

  it('usa el worker y lo cierra al terminar', async () => {
    worker((self) => self.onmessage({ data: studies }))
    expect(await studiesFor(canvas())).toBe(studies)
    expect(terminate).toHaveBeenCalledTimes(1)
    expect(fallback.renderPencil).not.toHaveBeenCalled()
  })

  it('si el worker falla, calcula en la página', async () => {
    worker((self) => self.onerror())
    fallback.renderPencil.mockReturnValue(studies)
    expect(await studiesFor(canvas())).toBe(studies)
    expect(fallback.renderPencil).toHaveBeenCalledWith(pixels)
  })

  it('si también falla la alternativa, el error llega a la interfaz', async () => {
    worker((self) => self.onerror())
    fallback.renderPencil.mockImplementation(() => {
      throw new Error('Sin memoria')
    })
    await expect(studiesFor(canvas())).rejects.toThrow('Sin memoria')
  })

  it('al cambiar de foto detiene el worker y no pasa a la alternativa', async () => {
    worker(() => {})
    const controller = new AbortController()
    const pending = studiesFor(canvas(), false, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(terminate).toHaveBeenCalledTimes(1)
    expect(fallback.renderPencil).not.toHaveBeenCalled()
  })
})

describe('trazo', () => {
  function widths(...points: InkPoint[]) {
    const result: number[] = []
    const ctx = {
      set lineWidth(value: number) {
        result.push(value)
      },
    }
    for (const name of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke'])
      Object.assign(ctx, { [name]: () => {} })
    paintStroke(ctx as unknown as CanvasRenderingContext2D, { points, width: 10, erase: false }, 1)
    return result
  }

  it('la inclinación ensancha al cruzar la mina, y sin ángulo todo sigue igual', () => {
    const [upright] = widths({ x: 0, y: 0, pressure: 0.5 }, { x: 10, y: 0, pressure: 0.5 })
    expect(upright).toBeCloseTo(10)
    const tilted = { pressure: 0.5, tilt: 1 }
    const across = { ...tilted, azimuth: Math.PI / 2 }
    const along = { ...tilted, azimuth: 0 }
    expect(widths({ x: 0, y: 0, ...across }, { x: 10, y: 0, ...across })[0]).toBeCloseTo(60)
    expect(widths({ x: 0, y: 0, ...along }, { x: 10, y: 0, ...along })[0]).toBeCloseTo(10)
  })
})
