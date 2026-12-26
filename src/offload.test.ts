import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Order, Reply } from './vision.worker'

const { findFace, findPerson, release } = vi.hoisted(() => ({
  findFace: vi.fn(),
  findPerson: vi.fn(),
  release: vi.fn(),
}))
vi.mock('./vision', () => ({ findFace, findPerson, release }))

const photo = { width: 1200, height: 800 } as HTMLCanvasElement
const face = [{ x: 1, y: 2, z: 3 }]

/** Worker de mentira: responde lo que diga `answer`, o no responde nada. */
class FakeWorker {
  static all: FakeWorker[] = []
  static answer: (order: Order) => Partial<Reply> | 'error' | undefined = () => ({ result: face })
  onmessage?: (event: { data: Reply }) => void
  onerror?: () => void
  terminate = vi.fn()
  orders: Order[] = []

  constructor() {
    FakeWorker.all.push(this)
  }
  postMessage(order: Order) {
    this.orders.push(order)
    const answer = FakeWorker.answer(order)
    queueMicrotask(() => {
      if (answer === 'error') this.onerror?.()
      else if (answer) this.onmessage?.({ data: { id: order.id, ...answer } })
    })
  }
}

const load = async () => (await import('./offload')).analyse

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.stubEnv('DEV', false)
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('document', { baseURI: 'https://taller.example/loomis/' })
  vi.stubGlobal('createImageBitmap', async () => ({}))
  FakeWorker.all = []
  FakeWorker.answer = () => ({ result: face })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('análisis fuera de la página', () => {
  it('reutiliza un solo worker y le da una dirección absoluta', async () => {
    const analyse = await load()
    expect(await Promise.all([analyse('face', photo), analyse('person', photo)])).toEqual([face, face])
    expect(FakeWorker.all).toHaveLength(1)
    const { orders } = FakeWorker.all[0]
    expect(orders.map(({ task }) => task)).toEqual(['face', 'person'])
    expect(orders[0].root).toMatch(/^https:\/\/taller\.example\/.*vision$/)
    expect(findFace).not.toHaveBeenCalled()
  })

  it('libera el worker tras un minuto sin uso, y el siguiente análisis abre otro', async () => {
    const analyse = await load()
    await analyse('face', photo)
    vi.advanceTimersByTime(50_000)
    await analyse('face', photo)
    vi.advanceTimersByTime(50_000)
    expect(FakeWorker.all[0].terminate).not.toHaveBeenCalled()
    vi.advanceTimersByTime(10_000)
    expect(FakeWorker.all[0].terminate).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)
    await analyse('face', photo)
    expect(FakeWorker.all).toHaveLength(2)
  })

  it('no libera los modelos con un análisis a medias', async () => {
    const analyse = await load()
    await analyse('face', photo)
    FakeWorker.answer = () => undefined
    void analyse('face', photo)
    await vi.advanceTimersByTimeAsync(300_000)
    expect(FakeWorker.all[0].terminate).not.toHaveBeenCalled()
  })

  it('si el navegador no puede usar el worker, sigue en la página y no insiste', async () => {
    for (const failure of ['error', { failed: true }] as const) {
      vi.resetModules()
      FakeWorker.all = []
      FakeWorker.answer = () => failure
      findFace.mockResolvedValue(face)
      const analyse = await load()
      expect(await analyse('face', photo)).toEqual(face)
      expect(await analyse('face', photo)).toEqual(face)
      expect(FakeWorker.all).toHaveLength(1)
      expect(FakeWorker.all[0].terminate).toHaveBeenCalled()
    }
  })

  it('un fallo de red no descarta el worker: el reintento vuelve a usarlo', async () => {
    FakeWorker.answer = () => ({ failed: true })
    findFace.mockRejectedValue(new Error('Sin red'))
    const analyse = await load()
    await expect(analyse('face', photo)).rejects.toThrow('Sin red')
    FakeWorker.answer = () => ({ result: face })
    expect(await analyse('face', photo)).toEqual(face)
    expect(FakeWorker.all).toHaveLength(2)
  })

  it('una foto sin rostro es un resultado, no un fallo', async () => {
    FakeWorker.answer = () => ({ result: null })
    const analyse = await load()
    expect(await analyse('face', photo)).toBeNull()
    expect(findFace).not.toHaveBeenCalled()
  })
})
