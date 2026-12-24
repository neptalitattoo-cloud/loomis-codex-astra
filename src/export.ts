import { strToU8, Zip, ZipPassThrough } from 'fflate'

export type Layer = {
  prepare?: () => void
  name: string
  canvas: HTMLCanvasElement
  kind: 'opaque' | 'graphite' | 'transparent'
}

export const guide = `1. En Archivos, toca el ZIP para descomprimirlo. Abre la carpeta que aparece junto al archivo.

2. En la galería de Procreate, toca Importar y elige el primer PNG (01). El lienzo tendrá el tamaño exacto de las capas.

3. En el lienzo, ve a Acciones (llave inglesa) → Añadir → Insertar un archivo. Elige el siguiente PNG y confirma sin moverlo ni cambiar su tamaño. Repite en orden numérico, de abajo arriba.

4. En Capas, baja la opacidad de la foto para calcar las guías. Crea una capa encima para practicar. Para ver el retrato sobre papel blanco, oculta la foto y las guías. Activa solo un acabado a la vez para evitar que se sumen las sombras.`

function encodePng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('No se pudo crear el PNG. Prueba con una foto más pequeña.'))
    }, 'image/png')
  })
}

export async function layerPng({ canvas, kind, prepare }: Layer): Promise<Blob> {
  prepare?.()
  const { width, height } = canvas
  if (!width || !height) throw new Error('La capa no tiene un tamaño válido.')
  if (kind !== 'graphite') return encodePng(canvas)

  const scratch = document.createElement('canvas')
  scratch.width = width
  scratch.height = height
  try {
    const source = canvas.getContext('2d')
    const target = scratch.getContext('2d')
    if (!source || !target) throw new Error('No hay memoria para preparar la capa de grafito.')

    // Negro sobre transparencia reproduce cada gris al superponerlo al papel.
    // Leemos en franjas para limitar la memoria adicional en el iPad.
    for (let y = 0; y < height; y += 256) {
      const strip = source.getImageData(0, y, width, Math.min(256, height - y))
      const pixels = strip.data
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i + 3] = ((255 - pixels[i]) * pixels[i + 3]) / 255
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 0
      }
      target.putImageData(strip, 0, y)
    }
    return await encodePng(scratch)
  } finally {
    scratch.width = scratch.height = 0
  }
}

function fileName(name: string, index: number, digits: number): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-|-$/g, '')
  return `${String(index + 1).padStart(digits, '0')}-${slug || 'capa'}.png`
}

export async function layersZip(layers: Layer[]): Promise<Blob> {
  if (!layers.length) throw new Error('No hay capas para exportar.')
  const { width, height } = layers[0].canvas
  if (layers.some(({ canvas }) => canvas.width !== width || canvas.height !== height)) {
    throw new Error('Todas las capas deben tener las mismas dimensiones.')
  }

  // Los PNG ya están comprimidos. ZipPassThrough emite cada entrada de
  // manera síncrona y el navegador puede almacenar los fragmentos como blobs.
  const chunks: Blob[] = []
  const archive = new Zip((error, chunk) => {
    if (error) throw error
    chunks.push(new Blob([chunk]))
  })
  const add = (name: string, data: Uint8Array) => {
    const file = new ZipPassThrough(name)
    archive.add(file)
    file.push(data, true)
  }

  const digits = Math.max(2, String(layers.length).length)
  const names = layers.map(({ name }, i) => fileName(name, i, digits))
  for (const [i, layer] of layers.entries()) {
    const png = await layerPng(layer)
    add(names[i], new Uint8Array(await png.arrayBuffer()))
  }
  const info = `Procreate · ${width} × ${height} px\n\n${guide}\n\nOrden de las capas\n`
  add('GUIA.txt', strToU8(info + names.join('\n') + '\n'))
  archive.end()
  return new Blob(chunks, { type: 'application/zip' })
}

export function saveBlob(blob: Blob, filename: string): void {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Safari necesita tiempo para entregar el archivo al gestor de descargas.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}
