import { analyse } from './offload'

const failure = 'No se pudo separar el retrato del fondo.'

/** Pinta una copia de la referencia sobre papel. La máscara mide lo mismo que la foto. */
export function applyMask(pixels: ImageData, mask: Float32Array): ImageData {
  const { data, width, height } = pixels
  if (!mask.length || mask.length !== width * height) throw new Error(failure)
  let subject = 0
  let background = 0
  for (let i = 0; i < mask.length; i++) {
    if (!Number.isFinite(mask[i])) throw new Error(failure)
    if (mask[i] >= 0.7) subject++
    if (mask[i] <= 0.3) background++
  }
  if (subject < mask.length * 0.015 || background < mask.length * 0.001) throw new Error(failure)

  for (let i = 0, j = 0; i < mask.length; i++, j += 4) {
    // Al suavizar el paso de 0 a 1 conservamos semitonos en los bordes
    // del pelo y evitamos que el lápiz trace una línea de recorte artificial.
    const t = Math.max(0, Math.min(1, (mask[i] - 0.2) / 0.6))
    const alpha = t * t * (3 - 2 * t) * (data[j + 3] / 255)
    data[j] = 255 - alpha * (255 - data[j])
    data[j + 1] = 255 - alpha * (255 - data[j + 1])
    data[j + 2] = 255 - alpha * (255 - data[j + 2])
    data[j + 3] = 255
  }
  return pixels
}

/** El original se conserva en su lienzo, para poder deshacer el recorte. */
export async function isolate(source: HTMLCanvasElement): Promise<ImageData> {
  const context = source.getContext('2d')
  if (!context || !source.width || !source.height) throw new Error(failure)
  const mask = await analyse('person', source)
  if (!mask) throw new Error(failure)
  return applyMask(context.getImageData(0, 0, source.width, source.height), mask)
}
