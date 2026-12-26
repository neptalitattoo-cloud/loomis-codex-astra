import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { opacityDefault, type Stroke } from './studio'
import { defaults } from './geometry'
import { createAutosave, createStore, withTimeout, type SaveStatus, type Snapshot } from './persistence'

/* IndexedDB mínimo en memoria: transacciones atómicas, peticiones asíncronas y fallos. */
type Data = Record<string, Map<IDBValidKey, unknown>>
type Handler = (() => void) | null
type FakeRequest = { result?: unknown; onsuccess: Handler; onupgradeneeded?: Handler }

function fakeDisk() {
  const data: Data = {}
  const disk = { data, writes: [] as string[], full: false, disconnected: false, opened: 0 }
  function transaction() {
    if (disk.disconnected) {
      disk.disconnected = false
      throw new DOMException('Conexión perdida', 'InvalidStateError')
    }
    const draft = Object.fromEntries(Object.entries(data).map(([name, map]) => [name, new Map(map)]))
    const tx = {
      error: null as DOMException | null,
      oncomplete: null as Handler,
      onabort: null as Handler,
      abort() {
        if (finished) throw new DOMException('Terminada', 'InvalidStateError')
        finished = true
        queueMicrotask(() => tx.onabort?.())
      },
      objectStore(name: string) {
        const map = draft[name]
        const write = (label: string, work: () => void) =>
          request(() => {
            if (disk.full) {
              tx.error = new DOMException('Sin espacio', 'QuotaExceededError')
              return tx.abort()
            }
            disk.writes.push(name + ':' + label)
            work()
          })
        return {
          get: (key: IDBValidKey) => request(() => map.get(key)),
          getAll: () =>
            request(() => [...map].sort(([a], [b]) => Number(a) - Number(b)).map(([, value]) => value)),
          put: (value: unknown, key: IDBValidKey) =>
            write(String(key), () => map.set(key, structuredClone(value))),
          clear: () => write('vaciar', () => map.clear()),
          delete: (key: IDBValidKey | { lower: number }) =>
            write(
              typeof key === 'object' ? 'desde-' + (key as { lower: number }).lower : 'quitar-' + key,
              () => {
                if (typeof key !== 'object') map.delete(key)
                else
                  for (const k of [...map.keys()])
                    if (Number(k) >= (key as { lower: number }).lower) map.delete(k)
              },
            ),
        }
      },
    }
    let finished = false
    let pending = 0
    function request(work: () => unknown) {
      const result: FakeRequest = { onsuccess: null }
      pending++
      setTimeout(() => {
        if (finished) return
        result.result = work()
        if (!finished) result.onsuccess?.()
        pending--
        setTimeout(() => {
          if (finished || pending) return
          finished = true
          Object.assign(data, draft)
          tx.oncomplete?.()
        })
      })
      return result
    }
    return tx
  }
  const db = {
    createObjectStore: (name: string) => (data[name] = new Map()),
    transaction,
    close: vi.fn(),
  }
  const factory = {
    open() {
      const request: FakeRequest = { onsuccess: null, onupgradeneeded: null, result: db }
      disk.opened++
      queueMicrotask(() => {
        if (!data.session) request.onupgradeneeded?.()
        request.onsuccess?.()
      })
      return request
    },
  }
  return { ...disk, disk, factory: () => factory as unknown as IDBFactory }
}

const stroke = (x: number): Stroke => ({ width: 2, erase: false, points: [{ x, y: 0, pressure: 0.5 }] })
const photo = {
  demo: false as const,
  image: { type: 'image/png', bytes: new ArrayBuffer(8) },
  points: [{ x: 1, y: 2 }],
  automatic: true,
}
const view = {
  step: 3,
  mode: 'Guías' as const,
  opacity: opacityDefault,
  adjust: defaults,
  history: true,
  grid: false,
  mirror: true,
  isolated: false,
}
const base: Snapshot = { photo, view, strokes: [stroke(1), stroke(2)] }
/** Escrituras de la última operación, sin contar el registro de estado. */
function written(disk: { writes: string[] }) {
  return disk.writes.splice(0).filter((entry) => entry !== 'session:view')
}

beforeEach(() => {
  vi.stubGlobal('IDBKeyRange', { lowerBound: (lower: number) => ({ lower }) })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('sesión en IndexedDB', () => {
  it('devuelve lo guardado a una pestaña nueva', async () => {
    const { factory } = fakeDisk()
    expect(await createStore(factory).load()).toBeUndefined()
    await createStore(factory).save(base)
    expect(await createStore(factory).load()).toEqual({ ...base, sketch: undefined })
  })

  it('escribe la foto una vez y solo los trazos que cambian', async () => {
    const { factory, disk } = fakeDisk()
    const store = createStore(factory)
    await store.save(base)
    expect(written(disk)).toEqual([
      'session:photo',
      'session:quitar-sketch',
      'strokes:desde-0',
      'strokes:0',
      'strokes:1',
    ])
    const [first, second] = base.strokes
    await store.save({ ...base, strokes: [first, second, stroke(3)] })
    expect(written(disk)).toEqual(['strokes:2'])
    await store.save({ ...base, strokes: [first, second] })
    expect(written(disk)).toEqual(['strokes:desde-2'])
    await store.save({ ...base, view: { ...view, step: 5 } })
    expect(written(disk)).toEqual([])
    const saved = await createStore(factory).load()
    expect(saved?.strokes).toEqual([first, second])
    expect(saved?.view.step).toBe(5)
  })

  it('una pestaña que retoma la sesión sigue guardando solo los cambios', async () => {
    const { factory, disk } = fakeDisk()
    await createStore(factory).save(base)
    const store = createStore(factory)
    const loaded = (await store.load())!
    written(disk)
    await store.save({ ...loaded, strokes: [...loaded.strokes, stroke(9)] })
    expect(written(disk)).toEqual(['strokes:2'])
  })

  it('si otra pestaña guardó después, lo reescribe entero en vez de mezclar', async () => {
    const { factory } = fakeDisk()
    const one = createStore(factory)
    const two = createStore(factory)
    await one.save(base)
    await two.save({ ...base, photo: { demo: true }, strokes: [stroke(7), stroke(8), stroke(9)] })
    const last = { ...base, strokes: [...base.strokes, stroke(3)] }
    await one.save(last)
    const saved = await createStore(factory).load()
    expect(saved?.strokes).toEqual(last.strokes)
    expect(saved?.photo).toEqual(photo)
  })

  it('sin espacio, falla y conserva la copia anterior completa', async () => {
    const { factory, disk } = fakeDisk()
    const store = createStore(factory)
    await store.save(base)
    disk.full = true
    const next = { ...base, strokes: [stroke(5)] }
    await expect(store.save(next)).rejects.toMatchObject({ name: 'QuotaExceededError' })
    disk.full = false
    expect((await createStore(factory).load())?.strokes).toEqual(base.strokes)
    await store.save(next)
    expect((await createStore(factory).load())?.strokes).toEqual(next.strokes)
  })

  it('reabre la conexión que iPadOS cerró en segundo plano', async () => {
    const { factory, disk } = fakeDisk()
    const store = createStore(factory)
    await store.save(base)
    disk.disconnected = true
    await store.save({ ...base, strokes: [] })
    expect(disk.opened).toBe(2)
    expect((await createStore(factory).load())?.strokes).toEqual([])
  })

  it('ignora datos incompletos o de otra versión', async () => {
    const { factory, data } = fakeDisk()
    await createStore(factory).save(base)
    data.strokes.delete(1)
    expect(await createStore(factory).load()).toBeUndefined()
    data.strokes.set(1, stroke(2))
    const head = data.session.get('view') as object
    data.session.set('view', { ...head, version: 99 })
    expect(await createStore(factory).load()).toBeUndefined()
  })

  it('borra todo y puede volver a empezar', async () => {
    const { factory, data } = fakeDisk()
    const store = createStore(factory)
    await store.save(base)
    await store.clear()
    expect(data.session.size + data.strokes.size).toBe(0)
    await store.save(base)
    expect(await createStore(factory).load()).toMatchObject({ strokes: base.strokes })
  })

  it('informa si el navegador no ofrece IndexedDB, y se puede reintentar', async () => {
    const { factory } = fakeDisk()
    let blocked = true
    const store = createStore(() => {
      if (blocked) throw new DOMException('Bloqueado', 'SecurityError')
      return factory()
    })
    await expect(store.save(base)).rejects.toMatchObject({ name: 'SecurityError' })
    blocked = false
    await store.save(base)
  })
})

describe('guardado automático', () => {
  it('agrupa cambios seguidos y guarda el último', async () => {
    vi.useFakeTimers()
    const write = vi.fn(async () => {})
    const autosave = createAutosave<number>(write, () => {})
    for (let i = 0; i < 5; i++) autosave.schedule(i)
    await vi.advanceTimersByTimeAsync(399)
    expect(write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(write.mock.calls).toEqual([[4]])
  })

  it('guarda durante un arrastre largo, sin esperar a que termine', async () => {
    vi.useFakeTimers()
    const write = vi.fn(async () => {})
    const autosave = createAutosave<number>(write, () => {})
    for (let i = 0; i < 20; i++) {
      autosave.schedule(i)
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(4)
  })

  it('no solapa escrituras y no pierde lo que llega mientras tanto', async () => {
    let finish!: () => void
    const order: string[] = []
    const autosave = createAutosave<string>(
      async (state) => {
        order.push('empieza ' + state)
        if (state === 'a') await new Promise<void>((resolve) => (finish = resolve))
        order.push('termina ' + state)
      },
      () => {},
    )
    autosave.schedule('a')
    const first = autosave.flush()
    autosave.schedule('b')
    void autosave.flush()
    await Promise.resolve()
    finish()
    await first
    expect(order).toEqual(['empieza a', 'termina a', 'empieza b', 'termina b'])
  })

  it('distingue la falta de espacio, no lanza errores y se recupera', async () => {
    const status: SaveStatus[] = []
    const errors = [new DOMException('', 'QuotaExceededError'), new Error('otro')]
    const autosave = createAutosave<number>(
      async () => {
        const error = errors.shift()
        if (error) throw error
      },
      (value) => status.push(value),
    )
    for (let i = 0; i < 3; i++) {
      autosave.schedule(i)
      await autosave.flush()
    }
    expect(status).toEqual(['full', 'unavailable', 'saved'])
  })

  it('al cancelar olvida lo pendiente', async () => {
    vi.useFakeTimers()
    const write = vi.fn(async () => {})
    const autosave = createAutosave<number>(write, () => {})
    autosave.schedule(1)
    await autosave.cancel()
    await vi.advanceTimersByTimeAsync(1000)
    expect(write).not.toHaveBeenCalled()
  })

  it('no espera para siempre a un almacenamiento bloqueado', async () => {
    vi.useFakeTimers()
    const check = expect(withTimeout(new Promise(() => {}), 3000)).rejects.toThrow('no responde')
    await vi.advanceTimersByTimeAsync(3000)
    await check
    expect(await withTimeout(Promise.resolve(1), 3000)).toBe(1)
  })
})
