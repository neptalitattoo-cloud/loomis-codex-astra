import type { Point } from './detection'
import type { ExternalSettings } from './external'
import type { Adjustment } from './geometry'
import type { Mode, Opacity, Stroke } from './studio'

// Una sola sesión por navegador, en IndexedDB. La foto se guarda una vez y los
// trazos, uno a uno: añadir un trazo no reescribe el resto.
// Los binarios van como ArrayBuffer: WebKit no admite Blob en ventanas privadas.

export type Binary = { type: string; bytes: ArrayBuffer }
export type SavedPhoto =
  { demo: true } | { demo: false; image: Binary; points: Point[]; automatic: boolean }
export type SavedSketch = { settings: ExternalSettings; image: Binary }
export type SavedView = {
  step: number
  mode: Mode
  opacity: Opacity
  adjust: Adjustment
  history: boolean
  grid: boolean
  mirror: boolean
  isolated: boolean
}
export type Snapshot = {
  photo: SavedPhoto
  sketch?: SavedSketch
  view: SavedView
  strokes: Stroke[]
}
export interface Store {
  load(): Promise<Snapshot | undefined>
  save(snapshot: Snapshot): Promise<void>
  clear(): Promise<void>
}

type Head = SavedView & { version: number; owner: string; count: number }
const version = 1

function settled<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function createStore(factory: () => IDBFactory = () => indexedDB): Store {
  let connection: Promise<IDBDatabase> | undefined
  // Última versión escrita o leída por esta pestaña, para guardar solo los cambios.
  let last: Snapshot | undefined
  let owner = ''
  const self = Math.random().toString(36).slice(2)

  function open() {
    connection ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory().open('loomis-taller', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('session')
        request.result.createObjectStore('strokes')
      }
      request.onsuccess = () => {
        const db = request.result
        // iPadOS puede cortar la conexión en segundo plano. Se abre otra al guardar.
        db.onclose = () => (connection = undefined)
        db.onversionchange = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Otra pestaña bloquea el guardado.'))
    }).catch((error: unknown) => {
      connection = undefined
      throw error
    })
    return connection
  }

  async function begin(mode: IDBTransactionMode) {
    try {
      return (await open()).transaction(['session', 'strokes'], mode)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'InvalidStateError') throw error
      connection = undefined
      return (await open()).transaction(['session', 'strokes'], mode)
    }
  }

  /** O se escribe todo o no cambia nada: un fallo conserva la copia anterior. */
  async function transact<T>(
    mode: IDBTransactionMode,
    work: (session: IDBObjectStore, strokes: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const tx = await begin(mode)
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('No se pudo completar el guardado.'))
    })
    finished.catch(() => {})
    try {
      const result = await work(tx.objectStore('session'), tx.objectStore('strokes'))
      await finished
      return result
    } catch (error) {
      try {
        tx.abort()
      } catch {
        // Ya había terminado.
      }
      throw error
    }
  }

  return {
    async load() {
      const [head, photo, sketch, strokes] = await transact('readonly', (session, strokes) =>
        Promise.all([
          settled<Head | undefined>(session.get('view')),
          settled<SavedPhoto | undefined>(session.get('photo')),
          settled<SavedSketch | undefined>(session.get('sketch')),
          settled<Stroke[]>(strokes.getAll()),
        ]),
      )
      if (!head || !photo || head.version !== version || head.count !== strokes.length) return
      const { step, mode, opacity, adjust, history, grid, mirror, isolated } = head
      const view = { step, mode, opacity, adjust, history, grid, mirror, isolated }
      owner = head.owner
      last = { photo, sketch, view, strokes }
      return last
    },

    async save(next) {
      await transact('readwrite', async (session, strokes) => {
        const head = await settled<Head | undefined>(session.get('view'))
        // Si otra pestaña guardó después, se reescribe todo para no mezclar dibujos.
        const previous = last && head?.owner === owner ? last : undefined
        if (previous?.photo !== next.photo) session.put(next.photo, 'photo')
        if (!previous || previous.sketch !== next.sketch) {
          if (next.sketch) session.put(next.sketch, 'sketch')
          else session.delete('sketch')
        }
        const before = previous?.strokes ?? []
        let same = 0
        while (same < before.length && before[same] === next.strokes[same]) same++
        if (!previous || same < before.length) strokes.delete(IDBKeyRange.lowerBound(same))
        for (let i = same; i < next.strokes.length; i++) strokes.put(next.strokes[i], i)
        const record: Head = { ...next.view, version, owner: self, count: next.strokes.length }
        session.put(record, 'view')
      })
      last = next
      owner = self
    },

    async clear() {
      await transact('readwrite', async (session, strokes) => {
        session.clear()
        strokes.clear()
      })
      last = undefined
    },
  }
}

/** Algunos navegadores dejan la apertura en espera. El taller no debe quedarse esperando. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('El almacenamiento no responde.')), ms)
  })
  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

export type SaveStatus = 'saved' | 'full' | 'unavailable'

/** Agrupa los cambios seguidos y guarda siempre el último estado, sin solapar escrituras. */
export function createAutosave<T>(
  write: (state: T) => Promise<void>,
  onStatus: (status: SaveStatus) => void,
  delay = 400,
) {
  let pending: { state: T } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined

  async function drain() {
    while (pending) {
      const { state } = pending
      pending = undefined
      try {
        await write(state)
        onStatus('saved')
      } catch (error) {
        const full = error instanceof DOMException && error.name === 'QuotaExceededError'
        onStatus(full ? 'full' : 'unavailable')
      }
    }
  }
  function flush(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    running ??= drain().finally(() => {
      running = undefined
    })
    return running
  }
  return {
    schedule(state: T) {
      pending = { state }
      timer ??= setTimeout(() => void flush(), delay)
    },
    flush,
    /** Olvida lo pendiente y espera a la escritura en curso. Se usa antes de borrar. */
    async cancel() {
      clearTimeout(timer)
      timer = undefined
      pending = undefined
      await running
    },
  }
}
