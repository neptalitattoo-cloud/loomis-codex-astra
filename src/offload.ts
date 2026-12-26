import { findFace, findPerson, release } from './vision'
import type { Order, Reply, Task } from './vision.worker'

// Cada análisis ocupa el procesador durante décimas de segundo. En un worker, el lienzo
// y los botones siguen respondiendo mientras tanto.

/** Sin análisis nuevos durante este tiempo, se liberan los modelos y su memoria. */
const idle = 60_000
const root = `${import.meta.env.BASE_URL}vision`

type Results = {
  face: Awaited<ReturnType<typeof findFace>>
  person: Awaited<ReturnType<typeof findPerson>>
}
const local = { face: findFace, person: findPerson }

// En desarrollo, Vite sirve los workers como módulos y MediaPipe necesita uno clásico.
let usable = !import.meta.env.DEV && typeof Worker === 'function'
let worker: Worker | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let last = 0
const waiting = new Map<number, (reply: Reply) => void>()

function stop() {
  worker?.terminate()
  worker = undefined
  for (const [id, settle] of waiting) settle({ id, failed: true })
  waiting.clear()
}

function start() {
  // Clásico y no de tipo «module»: MediaPipe carga su WebAssembly con importScripts.
  const created = new Worker(new URL('./vision.worker.ts', import.meta.url))
  created.onmessage = ({ data }: MessageEvent<Reply>) => {
    waiting.get(data.id)?.(data)
    waiting.delete(data.id)
  }
  created.onerror = stop
  return created
}

async function request(task: Task, canvas: HTMLCanvasElement) {
  const image = await createImageBitmap(canvas)
  worker ??= start()
  const id = ++last
  const reply = new Promise<Reply>((resolve) => waiting.set(id, resolve))
  // El worker no comparte la dirección base de la página.
  const order: Order = { id, task, image, root: new URL(root, document.baseURI).href }
  worker.postMessage(order, [image])
  const { result, failed } = await reply
  if (failed) throw new Error('El análisis no terminó en el worker.')
  return result
}

/** Analiza la foto en el worker. Si no puede, repite el análisis en la página. */
export async function analyse<T extends Task>(task: T, canvas: HTMLCanvasElement): Promise<Results[T]> {
  clearTimeout(timer)
  try {
    if (usable)
      try {
        return (await request(task, canvas)) as Results[T]
      } catch {
        stop()
        const result = (await local[task](canvas, root)) as Results[T]
        // La página sí puede: no es un fallo de red. Safari 16, por ejemplo, no ofrece
        // WebGL dentro de los workers. No se vuelve a intentar en esta visita.
        usable = false
        return result
      }
    return (await local[task](canvas, root)) as Results[T]
  } finally {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (waiting.size) return
      stop()
      release()
    }, idle)
  }
}
