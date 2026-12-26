import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision'
import type { Point } from './detection'

// Modelos de MediaPipe. Se ejecutan en el worker de visión y, si el navegador no lo
// permite, en la propia página. `root` es la carpeta con el WebAssembly y los modelos.

export type Picture = HTMLCanvasElement | ImageBitmap

let landmarker: Promise<FaceLandmarker> | undefined
let segmenter: Promise<ImageSegmenter> | undefined

async function loadLandmarker(root: string) {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const wasm = await FilesetResolver.forVisionTasks(root)
  return FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${root}/face_landmarker.task`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 1,
    minFaceDetectionConfidence: 0.45,
  })
}

async function loadSegmenter(root: string) {
  const { FilesetResolver, ImageSegmenter } = await import('@mediapipe/tasks-vision')
  const wasm = await FilesetResolver.forVisionTasks(root)
  return ImageSegmenter.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${root}/selfie_segmenter.tflite`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  })
}

function surface(size: number) {
  if (typeof document === 'undefined') return new OffscreenCanvas(size, size)
  return Object.assign(document.createElement('canvas'), { width: size, height: size })
}

/** Devuelve los 478 puntos sobre la imagen original. El eje z usa la escala del ancho. */
export async function findFace(image: Picture, root: string): Promise<Point[] | null> {
  const { width, height } = image
  // Varias fotos pueden pedir el detector mientras aún se instala el modelo.
  landmarker ??= loadLandmarker(root).catch((error: unknown) => {
    landmarker = undefined
    throw error
  })
  const detector = await landmarker
  const portrait = detector.detect(image).faceLandmarks[0]
  if (portrait) {
    return portrait.map(({ x, y, z }) => ({ x: x * width, y: y * height, z: z * width }))
  }

  // El detector de corto alcance puede pasar por alto una cara pequeña.
  // Amplía la región central y deshaz el recorte al devolver las coordenadas.
  const side = Math.round(Math.min(width, height) * 0.7)
  if (side < 128) return null
  const x0 = (width - side) / 2
  const y0 = (height - side) / 2
  const size = Math.min(768, side)
  const crop = surface(size)
  const ctx = crop.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!ctx) return null
  ctx.drawImage(image, x0, y0, side, side, 0, 0, size, size)
  const face = detector.detect(crop as HTMLCanvasElement).faceLandmarks[0]
  crop.width = crop.height = 0
  return face?.map(({ x, y, z }) => ({ x: x0 + x * side, y: y0 + y * side, z: z * side })) ?? null
}

/** Probabilidad, de 0 a 1, de que cada píxel de la imagen sea la persona. */
export async function findPerson(image: Picture, root: string): Promise<Float32Array | null> {
  segmenter ??= loadSegmenter(root).catch((error: unknown) => {
    segmenter = undefined
    throw error
  })
  const result = (await segmenter).segment(image)
  try {
    const masks = result.confidenceMasks
    // El modelo binario devuelve sólo la probabilidad de «persona». El
    // formato con dos canales coloca «fondo» primero y «persona» después.
    const mask = masks?.[1] ?? masks?.[0]
    if (!mask || mask.width !== image.width || mask.height !== image.height) return null
    return mask.getAsFloat32Array()
  } finally {
    result.close()
  }
}

/** Libera los modelos cargados. El siguiente uso los vuelve a cargar. */
export function release() {
  const loaded = [landmarker, segmenter]
  landmarker = segmenter = undefined
  for (const model of loaded) model?.then((task) => task.close()).catch(() => {})
}
