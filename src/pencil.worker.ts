import { renderPencil } from './pencil'

self.onmessage = ({ data }: MessageEvent<ImageData>) => {
  const studies = renderPencil(data)
  self.postMessage(studies, { transfer: Object.values(studies).map((s) => s.data.buffer) })
}
