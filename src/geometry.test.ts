import { describe, expect, it } from 'vitest'
import { construction, defaults, demoPoints, distance, template, offsetPin, handles } from './geometry'

describe('Geometría en coordenadas de la fotografía', () => {
  it('conserva los puntos originales de MediaPipe y sus proporciones', () => {
    const g = construction(demoPoints)
    expect(g.face).toHaveLength(478)
    for (const i of [9, 33, 133, 2, 152, 291, 473]) {
      expect(g.face[i].x).toBeCloseTo(demoPoints[i].x, 8)
      expect(g.face[i].y).toBeCloseTo(demoPoints[i].y, 8)
    }
    expect(g.direction).toBeGreaterThan(0.25)
    expect(g.direction).toBeLessThan(0.65)
    expect(distance(g.center, g.brow)).toBeLessThan(g.radius)
    expect(distance(g.center, g.chin)).toBeGreaterThan(g.radius)
    expect(distance(g.hair, g.brow)).toBeCloseTo(g.span / 2, 1)
  })
  it('rotación y escala tienen como pivote el entrecejo y se aplican antes del traslado', () => {
    const original = construction(demoPoints)
    const g = construction(demoPoints, { ...defaults, x: 15, y: 32, angle: 90, scale: 1.75 })
    expect(g.brow.x - original.brow.x).toBeCloseTo(15)
    expect(g.brow.y - original.brow.y).toBeCloseTo(32)
    expect(g.angle - original.angle).toBeCloseTo(Math.PI / 2)
    expect(g.radius / original.radius).toBeCloseTo(1.75)
    expect(g.chin.x - g.brow.x).toBeCloseTo(-1.75 * (original.chin.y - original.brow.y))
    expect(g.chin.y - g.brow.y).toBeCloseTo(1.75 * (original.chin.x - original.brow.x))
  })
  it('ajustar el cráneo por separado preserva el registro de los rasgos', () => {
    const original = construction(demoPoints)
    const g = construction(demoPoints, { ...defaults, radius: 1.15, cx: 27, cy: -12 })
    expect(g.radius / original.radius).toBeCloseTo(1.15)
    expect(g.face).toEqual(original.face)
    expect(g.local(g.center, original.center).x).toBeCloseTo(27)
    expect(g.local(g.center, original.center).y).toBeCloseTo(-12)
  })
  it('desplaza un ojo y su iris sin alterar otras facciones ni el eje original', () => {
    const a = { ...defaults, scale: 1.75, angle: 18 }
    const before = construction(demoPoints, a)
    const after = construction(demoPoints, offsetPin(a, '468', 13, -6))
    expect(handles(before, 5)).toHaveLength(6)
    for (const id of [468, 469, 33, 133]) {
      expect(after.face[id].x - before.face[id].x).toBeCloseTo(13)
      expect(after.face[id].y - before.face[id].y).toBeCloseTo(-6)
    }
    expect(after.face[473]).toEqual(before.face[473])
    expect(after.center).toEqual(before.center)
    expect(after.angle).toEqual(before.angle)
  })
  it('interpola los vértices de la mandíbula alrededor del mentón sin puntos dobles', () => {
    const before = construction(demoPoints)
    const after = construction(demoPoints, offsetPin(defaults, '152', 0, 12))
    expect(after.chin.y - before.chin.y).toBeCloseTo(12)
    expect(after.face[148].y - before.face[148].y).toBeCloseTo(10)
    expect(after.face[397]).toEqual(before.face[397])
    expect(after.nose).toEqual(before.nose)
  })
  it('el plano lateral sigue el giro incluso con la foto reflejada', () => {
    const a = construction(demoPoints)
    const b = construction(
      demoPoints
        .map(({ x, y }) => ({ x: 1122 - x, y }))
        .map((p, i, all) => (i === 33 ? all[263] : i === 263 ? all[33] : p)),
    )
    expect(b.direction).toBeCloseTo(-a.direction)
    expect(a.side).toBe(-b.side)
    expect(a.cut.x + b.cut.x).toBeCloseTo(1122)
  })
  it.each([
    [100, 100],
    [3000, 500],
    [250, 850],
  ])('la plantilla queda centrada en una imagen de %i × %i px', (w, h) => {
    const g = construction(template(w, h))
    expect(g.center.x).toBeCloseTo(w / 2, -Math.floor(Math.log10(w)))
    expect(g.center.x - g.radius).toBeGreaterThan(0)
    expect(g.center.y - g.radius).toBeGreaterThan(0)
    expect(g.center.x + g.radius).toBeLessThan(w)
    expect(g.chin.y).toBeLessThan(h)
  })
})
