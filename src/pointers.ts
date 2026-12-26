/** Tras levantar el lápiz, la mano suele seguir apoyada o recolocarse. */
export const penGrace = 1000

/**
 * El lápiz tiene prioridad absoluta sobre el tacto. Mientras toca o se acerca a la
 * pantalla, y un segundo después, la palma no cuenta. Una vez detectado, los dedos
 * dejan de pintar hasta recargar: solo mueven y amplían con dos contactos.
 */
export class PalmGuard {
  /** Se ha usado un lápiz en esta visita. */
  seen = false
  private contact: number | undefined
  private last = -Infinity

  /** Registra cualquier evento del lápiz, también al sobrevolar sin tocar. */
  pen(now: number) {
    this.seen = true
    this.last = now
  }
  touchdown(id: number, now: number) {
    this.pen(now)
    this.contact = id
  }
  release(id: number, now: number) {
    if (id !== this.contact) return
    this.contact = undefined
    this.last = now
  }
  ignoresTouch(now: number) {
    return this.contact !== undefined || now - this.last < penGrace
  }
}

type Posture = { tilt?: number; azimuth?: number }

/**
 * Inclinación de 0 (punta) a 1 (costado de la mina) y dirección en la que se apoya,
 * en radianes sobre la foto. Vacío si el dispositivo no informa del ángulo.
 */
export function posture(
  { altitudeAngle, azimuthAngle }: Pick<PointerEvent, 'altitudeAngle' | 'azimuthAngle'>,
  mirror: boolean,
): Posture {
  if (!Number.isFinite(altitudeAngle)) return {}
  // Al escribir, el lápiz forma entre 50° y 90°. Por debajo empieza a sombrear.
  const degrees = (altitudeAngle * 180) / Math.PI
  const tilt = Math.min(1, Math.max(0, (50 - degrees) / 30))
  if (!tilt) return {}
  const azimuth = Number.isFinite(azimuthAngle) ? azimuthAngle : undefined
  return { tilt, azimuth: azimuth !== undefined && mirror ? Math.PI - azimuth : azimuth }
}
