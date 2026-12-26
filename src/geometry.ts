import type { Point } from './detection'
import demo from './demo.json'

export const demoPoints = demo.map(([x, y]) => ({ x, y }))
export const defaults = {
  x: 0,
  y: 0,
  scale: 1,
  angle: 0,
  cx: 0,
  cy: 0,
  radius: 1,
  pins: {} as Record<string, Point>,
}
export const jawLine = [
  127, 234, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 454, 356,
]
const jawNodes = [127, 172, 152, 397, 356]
const features = [
  [105, 70, 63, 66, 107, 55, 65, 52, 53, 46],
  [334, 300, 293, 296, 336, 285, 295, 282, 283, 276],
  [468, 469, 470, 471, 472, 33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  [
    473, 474, 475, 476, 477, 263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390,
    249,
  ],
  [2, 168, 6, 197, 195, 5, 4, 1, 129, 98, 97, 326, 327, 358],
  [
    13, 61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 78,
    81, 311, 308,
  ],
]

export type Adjustment = typeof defaults
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export function template(width: number, height: number) {
  const size = Math.min(width / 1122, height / 1402)
  return demoPoints.map((p) => ({
    x: (p.x - 520) * size + width / 2,
    y: (p.y - 700) * size + height / 2,
  }))
}

// Todas las medidas se expresan en píxeles de la foto, antes del zoom de pantalla.
export function construction(points: Point[], adjustment: Adjustment = defaults) {
  const a = adjustment
  const origin = points[9]
  const turn = (a.angle * Math.PI) / 180
  const face = points.map((p) => {
    const x = (p.x - origin.x) * a.scale,
      y = (p.y - origin.y) * a.scale
    return {
      x: origin.x + a.x + x * Math.cos(turn) - y * Math.sin(turn),
      y: origin.y + a.y + x * Math.sin(turn) + y * Math.cos(turn),
    }
  })
  const estimatedBrow = face[9]
  const estimatedChin = face[152]
  const brow = estimatedBrow
  const angle = Math.atan2(face[263].y - face[33].y, face[263].x - face[33].x)
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const from = (base: Point, x: number, y: number): Point => ({
    x: base.x + x * cos - y * sin,
    y: base.y + x * sin + y * cos,
  })
  const local = (p: Point, base = brow) => {
    const x = p.x - base.x,
      y = p.y - base.y
    return { x: x * cos + y * sin, y: y * cos - x * sin }
  }
  const span = Math.max(1, distance(brow, estimatedChin))
  const half = span / 2
  const width = Math.abs(local(face[454]).x - local(face[234]).x)
  // El desplazamiento respecto a las sienes aproxima el giro en profundidad.
  const shift = (local(face[454]).x + local(face[234]).x) * 0.5
  const skull = clamp(width * 0.29 + span * 0.48, 0.64 * span, 0.91 * span)
  const direction = clamp((shift * 1.22) / skull, -0.78, 0.78)
  const center = from(brow, skull * direction + a.cx, -span * 0.072 + a.cy)
  const radius = skull * a.radius
  const side = direction >= 0 ? 1 : -1
  const shiftPoint = (point: Point, key: string | number, weight = 1) => {
    const offset = a.pins[key]
    if (!offset) return point
    const x = offset.x * a.scale * weight,
      y = offset.y * a.scale * weight
    return {
      x: point.x + x * Math.cos(turn) - y * Math.sin(turn),
      y: point.y + x * Math.sin(turn) + y * Math.cos(turn),
    }
  }
  // Correcciones locales posteriores a la estimación. No desplazan el cráneo.
  const cut = shiftPoint(
    from(center, radius * side * (0.86 - 0.36 * Math.abs(direction)), span * 0.064),
    'cut',
  )
  const hair = shiftPoint(from(brow, -local(estimatedChin).x * 0.32, -half), 'hair')
  face[9] = shiftPoint(face[9], 9)
  for (const group of features) for (const id of group) face[id] = shiftPoint(face[id], group[0])
  for (let k = 1; k < jawNodes.length; k++) {
    const first = jawLine.indexOf(jawNodes[k - 1]),
      last = jawLine.indexOf(jawNodes[k])
    for (let i = first + (k > 1 ? 1 : 0); i <= last; i++) {
      const t = (i - first) / (last - first),
        id = jawLine[i]
      face[id] = shiftPoint(shiftPoint(face[id], jawNodes[k - 1], 1 - t), jawNodes[k], t)
    }
  }
  return {
    face,
    center,
    radius,
    angle,
    brow: face[9],
    chin: face[152],
    nose: face[2],
    hair,
    local,
    from,
    cut,
    side,
    direction,
    half,
    span,
  }
}

export type Geometry = ReturnType<typeof construction>

/** Nombre de cada marcador, visto sobre la foto sin espejo. */
export const pinNames: Record<string, string> = {
  9: 'Entrecejo',
  2: 'Base de la nariz',
  152: 'Mentón',
  cut: 'Plano lateral',
  hair: 'Nacimiento del pelo',
  127: 'Sien izquierda',
  356: 'Sien derecha',
  172: 'Ángulo izquierdo de la mandíbula',
  397: 'Ángulo derecho de la mandíbula',
  105: 'Ceja izquierda',
  334: 'Ceja derecha',
  468: 'Ojo izquierdo',
  473: 'Ojo derecho',
  13: 'Boca',
}
export function handles(g: Geometry, step: number) {
  const keys =
    ['', '9 2 152', 'cut', jawNodes.join(' '), 'hair 9 2 152', features.map((ids) => ids[0]).join(' ')][
      step
    ] ?? ''
  return keys
    ? keys
        .split(' ')
        .map((key) => ({ key, point: key === 'cut' ? g.cut : key === 'hair' ? g.hair : g.face[+key] }))
    : []
}

export function offsetPin(a: Adjustment, key: string, dx: number, dy: number): Adjustment {
  const turn = (-a.angle * Math.PI) / 180
  const p = a.pins[key] ?? { x: 0, y: 0 }
  const x = p.x + (dx * Math.cos(turn) - dy * Math.sin(turn)) / a.scale
  const y = p.y + (dx * Math.sin(turn) + dy * Math.cos(turn)) / a.scale
  return { ...a, pins: { ...a.pins, [key]: { x, y } } }
}

export const guideColor = '#ff5824'
const tau = Math.PI * 2

export function drawGuide(ctx: CanvasRenderingContext2D, g: Geometry, index: number, opacity = 1) {
  const {
    face: f,
    center: c,
    radius: r,
    angle,
    brow,
    chin,
    hair,
    nose,
    from,
    local,
    side,
    cut,
    direction,
    span,
  } = g
  const u = Math.max(0.5, span / 232)
  ctx.save()
  ctx.strokeStyle = ctx.fillStyle = guideColor
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const path = (line: () => void, weight = 1.9, alpha = 1, dash = 0) => {
    ctx.beginPath()
    ctx.lineWidth = weight * u
    ctx.globalAlpha = alpha * opacity
    ctx.setLineDash(dash ? [dash * u, dash * u * 0.9] : [])
    line()
    ctx.stroke()
  }
  const start = (p: Point) => ctx.moveTo(p.x, p.y)
  const to = (p: Point) => ctx.lineTo(p.x, p.y)
  const curve = (p: Point, end: Point) => ctx.quadraticCurveTo(p.x, p.y, end.x, end.y)
  const line = (a: Point, b: Point, weight = 1.65, alpha = 1, dash = 0) =>
    path(
      () => {
        start(a)
        to(b)
      },
      weight,
      alpha,
      dash,
    )
  const poly = (ids: number[], weight = 1.85) =>
    path(() => {
      start(f[ids[0]])
      for (const id of ids.slice(1)) to(f[id])
    }, weight)
  const ellipse = (p: Point, rx: number, ry: number, rotation = angle) =>
    ctx.ellipse(p.x, p.y, rx, ry, rotation, 0, tau)
  const mark = (p: Point, size = 3.25) => {
    ctx.globalAlpha = opacity
    ctx.beginPath()
    ctx.arc(p.x, p.y, size * u, 0, tau)
    ctx.fill()
  }
  const equator = () => {
    start(from(c, -r, 0))
    curve(from(c, 0, g.span * 0.16), from(c, r, 0))
  }
  const meridian = () => {
    start(from(c, 0, -r))
    curve(from(c, -2 * r * direction, 0), from(c, 0, r))
  }
  if (index === 0) {
    path(() => ellipse(c, r, r), 2.45)
    // Dos arcos de tanteo y los arcos ocultos describen una esfera, no un disco.
    path(() => ctx.arc(c.x + u * 1.7, c.y + u * 2.2, r + u * 2.9, 3.58, 5.79), 0.85, 0.72)
    path(() => ctx.arc(c.x - u * 2, c.y - u * 1.3, r + u * 3.4, 0.11, 2.78), 0.85, 0.67)
    path(equator, 1.55, 0.88, 5)
    path(meridian, 1.55, 0.88, 5)
    const s = 7 * u
    line(from(c, -s, 0), from(c, s, 0), 1.6)
    line(from(c, 0, -s), from(c, 0, s), 1.6)
  }
  if (index === 1) {
    path(() => {
      start(from(c, -r * 1.12, -span * 0.045))
      const q = local(brow, c)
      curve(from(c, (q.x - r * 1.12) / 2, q.y), brow)
      curve(from(c, (q.x + r * 1.12) / 2, q.y), from(c, r * 1.12, -span * 0.045))
    }, 2.1)
    path(() => {
      start(from(c, 0, -r * 1.08))
      curve(from(brow, 0, -span * 0.76), brow)
      curve(from(nose, 0, -span * 0.25), nose)
      curve(from(nose, 0, span * 0.25), chin)
      to(from(chin, local(chin, nose).x * 0.4, span * 0.075))
    }, 2.2)
    mark(brow)
  }
  if (index === 2) {
    const rx = r * (0.13 + Math.abs(direction) * 0.44),
      ry = r * 0.61
    path(() => ellipse(cut, rx, ry), 2.35)
    line(from(cut, -rx * 1.16, 0), from(cut, rx * 1.16, 0))
    line(from(cut, 0, -ry * 1.1), from(cut, 0, ry * 1.15))
    mark(cut)
  }
  if (index === 3) {
    poly(jawLine, 2.4)
    for (const i of [172, 397, 152]) mark(f[i])
    line(from(chin, -span * 0.18, 0), from(chin, span * 0.18, 0), 1.3)
    line(cut, f[side === 1 ? 397 : 172], 1.5, 0.9, 4)
  }
  if (index === 4) {
    const x = -side * span * 0.59
    const levels = [hair, brow, nose, chin]
    const rule = (p: Point) => from(brow, x, local(p, brow).y)
    line(rule(hair), rule(chin), 1.25)
    for (const p of levels) {
      const t = rule(p)
      line(from(t, -span * 0.035, 0), from(t, span * 0.035, 0), 2)
      line(t, from(brow, side * span * 0.91, local(p, brow).y), 1.65, 1, 6)
      mark(p)
    }
  }
  if (index === 5) {
    poly([70, 63, 105, 66, 107, 55, 65, 52, 53, 46, 70], 1.3)
    poly([300, 293, 334, 296, 336, 285, 295, 282, 283, 276, 300], 1.3)
    poly([33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7, 33])
    poly([263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249, 263])
    poly([168, 6, 197, 195, 5, 4, 1], 1.3)
    poly([129, 98, 97, 2, 326, 327, 358])
    poly(
      [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146, 61],
      1.4,
    )
    poly([61, 78, 81, 13, 311, 308, 291], 1.4)
    for (const i of [468, 473]) {
      const rad = distance(f[i], f[i + 1])
      path(() => ellipse(f[i], rad, rad), 1.25)
      mark(f[i], 2)
    }
  }
  ctx.restore()
}
