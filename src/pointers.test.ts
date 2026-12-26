import { describe, expect, it } from 'vitest'
import { PalmGuard, penGrace, posture } from './pointers'

describe('rechazo de la palma', () => {
  it('sin lápiz, el tacto funciona como siempre', () => {
    expect(new PalmGuard().ignoresTouch(0)).toBe(false)
  })

  it('ignora el tacto con el lápiz apoyado, por largo que sea el trazo', () => {
    const palm = new PalmGuard()
    palm.touchdown(7, 100)
    expect(palm.ignoresTouch(60_000)).toBe(true)
    // Levantar otro contacto no libera el lápiz.
    palm.release(8, 60_000)
    expect(palm.ignoresTouch(60_000 + penGrace)).toBe(true)
  })

  it('mantiene la protección un momento después de levantarlo o acercarlo', () => {
    const palm = new PalmGuard()
    palm.touchdown(7, 0)
    palm.release(7, 5000)
    expect(palm.ignoresTouch(5000 + penGrace - 1)).toBe(true)
    expect(palm.ignoresTouch(5000 + penGrace)).toBe(false)
    palm.pen(9000)
    expect(palm.ignoresTouch(9100)).toBe(true)
    expect(palm.seen).toBe(true)
  })
})

describe('ángulo del lápiz', () => {
  const degrees = (value: number) => (value * Math.PI) / 180

  it('no afecta al escribir en vertical ni si el dispositivo no lo informa', () => {
    expect(posture({ altitudeAngle: degrees(60), azimuthAngle: 1 }, false)).toEqual({})
    const missing = {} as Pick<PointerEvent, 'altitudeAngle' | 'azimuthAngle'>
    expect(posture(missing, false)).toEqual({})
  })

  it('crece al tumbar el lápiz y refleja la dirección en modo espejo', () => {
    expect(posture({ altitudeAngle: degrees(35), azimuthAngle: 0.5 }, false)).toEqual({
      tilt: expect.closeTo(0.5),
      azimuth: 0.5,
    })
    const mirrored = posture({ altitudeAngle: degrees(10), azimuthAngle: 0.5 }, true)
    expect(mirrored).toEqual({ tilt: 1, azimuth: Math.PI - 0.5 })
  })
})
