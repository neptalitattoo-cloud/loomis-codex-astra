import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { detect, create, resolve } = vi.hoisted(() => ({
  detect: vi.fn(),
  create: vi.fn(),
  resolve: vi.fn(),
}))

vi.mock('@mediapipe/tasks-vision', () => ({
  FaceLandmarker: { createFromOptions: create },
  FilesetResolver: { forVisionTasks: resolve },
}))

const photo = { width: 1200, height: 800 } as HTMLCanvasElement
const mesh = { faceLandmarks: [[{ x: 0.25, y: 0.75, z: -0.125 }]] }

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  resolve.mockResolvedValue({})
  create.mockResolvedValue({ detect })
  detect.mockReturnValue(mesh)
})

afterEach(() => vi.unstubAllGlobals())

describe('detección local', () => {
  it('no inicializa el modelo si no hay píxeles', async () => {
    const { detectFace } = await import('./detection')
    expect(await detectFace({ width: 0, height: 800 } as HTMLCanvasElement)).toBeNull()
    expect(create).not.toHaveBeenCalled()
  })

  it('comparte una carga, usa la base de Vite y devuelve coordenadas en píxeles', async () => {
    const { detectFace } = await import('./detection')
    const result = await Promise.all([detectFace(photo), detectFace(photo)])
    const path = `${import.meta.env.BASE_URL}vision`
    expect(resolve).toHaveBeenCalledWith(path)
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        baseOptions: { modelAssetPath: `${path}/face_landmarker.task`, delegate: 'CPU' },
      }),
    )
    expect(result[0]).toEqual([{ x: 300, y: 600, z: -150 }])
    expect(result[1]).toEqual(result[0])
    expect(detect).toHaveBeenCalledTimes(2)
  })

  it('reintenta la carga después de un error temporal', async () => {
    const { detectFace } = await import('./detection')
    create.mockRejectedValueOnce(new Error('Error al leer el modelo'))
    await expect(detectFace(photo)).rejects.toThrow('Error al leer el modelo')
    expect(await detectFace(photo)).toHaveLength(1)
    expect(create).toHaveBeenCalledTimes(2)
  })

  it('convierte el recorte de una cara pequeña al sistema de la foto original', async () => {
    const { detectFace } = await import('./detection')
    const drawImage = vi.fn()
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage }) }) })
    detect.mockReturnValueOnce({ faceLandmarks: [] })
    expect(await detectFace(photo)).toEqual([{ x: 460, y: 540, z: -70 }])
    expect(drawImage).toHaveBeenCalledWith(photo, 320, 120, 560, 560, 0, 0, 560, 560)
  })

  it('devuelve null si tampoco hay cara en la zona central', async () => {
    const { detectFace } = await import('./detection')
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: vi.fn() }) }) })
    detect.mockReturnValue({ faceLandmarks: [] })
    expect(await detectFace(photo)).toBeNull()
    expect(detect).toHaveBeenCalledTimes(2)
  })
})
