import { findFace, findPerson } from './vision'

export type Task = 'face' | 'person'
export type Order = { id: number; task: Task; image: ImageBitmap; root: string }
export type Reply = { id: number; result?: unknown; failed?: boolean }

const tasks = { face: findFace, person: findPerson }

/**
 * MediaPipe recibe la foto a través de WebGL, también al calcular en la CPU. Safari 16 y
 * otros no lo ofrecen en los workers: mejor saberlo antes de cargar 11 MB en vano.
 */
function capable() {
  if (typeof OffscreenCanvas !== 'function') return false
  return (['webgl2', 'webgl'] as const).some((kind) => new OffscreenCanvas(1, 1).getContext(kind))
}
const ready = capable()

self.onmessage = async ({ data }: MessageEvent<Order>) => {
  const { id, task, image, root } = data
  const reply: Reply = { id }
  try {
    if (ready) reply.result = await tasks[task](image, root)
    else reply.failed = true
  } catch {
    reply.failed = true
  } finally {
    image.close()
  }
  const { result } = reply
  self.postMessage(reply, { transfer: result instanceof Float32Array ? [result.buffer] : [] })
}
