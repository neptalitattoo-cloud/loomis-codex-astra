import { analyse } from './offload'

export type Point = { x: number; y: number; z?: number }

/** Devuelve los 478 puntos sobre la imagen original. El eje z usa la escala del ancho. */
export async function detectFace(image: HTMLCanvasElement): Promise<Point[] | null> {
  if (!image.width || !image.height) return null
  return analyse('face', image)
}
