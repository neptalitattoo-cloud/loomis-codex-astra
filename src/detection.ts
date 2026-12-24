import type { FaceLandmarker } from '@mediapipe/tasks-vision'

export type Point = { x: number; y: number; z?: number }

let pending: Promise<FaceLandmarker> | undefined

async function loadDetector(): Promise<FaceLandmarker> {
  const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
  const root = `${import.meta.env.BASE_URL}vision`
  const wasm = await FilesetResolver.forVisionTasks(root)
  return FaceLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: `${root}/face_landmarker.task`, delegate: 'CPU' },
    runningMode: 'IMAGE',
    numFaces: 1,
    minFaceDetectionConfidence: 0.45,
  })
}

/** Devuelve los 478 puntos sobre la imagen original. El eje z usa la escala del ancho. */
export async function detectFace(image: HTMLCanvasElement): Promise<Point[] | null> {
  const { width, height } = image
  if (!width || !height) return null

  // Varias fotos pueden pedir el detector mientras aún se instala el modelo.
  pending ??= loadDetector().catch((error: unknown) => {
    pending = undefined
    throw error
  })
  const detector = await pending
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
  const crop = document.createElement('canvas')
  crop.width = crop.height = Math.min(768, side)
  const ctx = crop.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(image, x0, y0, side, side, 0, 0, crop.width, crop.height)
  const face = detector.detect(crop).faceLandmarks[0]
  crop.width = crop.height = 0
  return face?.map(({ x, y, z }) => ({ x: x0 + x * side, y: y0 + y * side, z: z * side })) ?? null
}
