/** Cuatro estudios en el mismo sistema de píxeles que la foto original. */
export interface PencilStudies {
  line: ImageData
  values: ImageData
  final: ImageData
  masses: ImageData
}

type Plane = Uint8ClampedArray

function gray(image: ImageData): Plane {
  const { width, height, data } = image
  const luminance = new Uint8ClampedArray(width * height)
  const histogram = new Uint32Array(256)
  for (let i = 0, j = 0; i < luminance.length; i++, j += 4) {
    const y = data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114
    // Las zonas transparentes del original dejan ver el blanco del papel.
    luminance[i] = 255 - ((255 - y) * data[j + 3]) / 255
    histogram[luminance[i]]++
  }

  // Ajuste de exposición acotado: evita amplificar el ruido en fotos planas.
  const tail = Math.max(1, Math.round(luminance.length * 0.012))
  let low = 0
  let high = 255
  let shadows = histogram[low]
  let highlights = histogram[high]
  while (low < 68 && shadows < tail) shadows += histogram[++low]
  while (high > 185 && highlights < tail) highlights += histogram[--high]
  const gain = 255 / (high - low)
  for (let i = 0; i < luminance.length; i++) luminance[i] = (luminance[i] - low) * gain
  return luminance
}

/**
 * Dos filtros de caja separables aproximan una campana. Cada recorrido mantiene
 * una suma deslizante. El coste no crece con el tamaño del pincel.
 */
function blur(source: Plane, scratch: Plane, width: number, radius: number): Plane {
  const count = source.length
  const destination = new Uint8ClampedArray(count)
  const diameter = radius * 2 + 1
  const offset = radius * width
  const last = count - width
  for (let pass = 0; pass < 2; pass++) {
    const pixels = pass === 0 ? source : destination
    for (let row = 0; row < count; row += width) {
      const end = row + width - 1
      let sum = pixels[row] * (radius + 1)
      for (let j = 1; j <= radius; j++) sum += pixels[Math.min(row + j, end)]
      for (let i = row; i <= end; i++) {
        scratch[i] = sum / diameter
        sum += pixels[Math.min(i + radius + 1, end)] - pixels[Math.max(i - radius, row)]
      }
    }
    for (let col = 0; col < width; col++) {
      const end = last + col
      let sum = scratch[col] * (radius + 1)
      for (let j = 1; j <= radius; j++) sum += scratch[Math.min(col + j * width, end)]
      for (let i = col; i <= end; i += width) {
        destination[i] = sum / diameter
        sum += scratch[Math.min(i + offset + width, end)] - scratch[Math.max(i - offset, col)]
      }
    }
  }
  return destination
}

// El mismo papel y las mismas marcas al alternar pasos, hacer zoom o exportar.
function pencilSeed() {
  let state = 0x2545a317
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

/**
 * Pequeños trazos cónicos con dirección preferente. La tangente local a la
 * luz guía la mina en bordes y mechones. En las sombras se cruzan dos tramas.
 */
function strokes(tones: Plane, width: number, height: number, scale: number) {
  const random = pencilSeed()
  const coverage = new Float32Array(tones.length)
  const reach = Math.max(1, Math.round(3 * scale))
  const count = Math.ceil(tones.length / (15 * scale * scale))
  for (let n = 0; n < count; n++) {
    const x = Math.floor(random() * width)
    const y = Math.floor(random() * height)
    if (x < reach || y < reach || x >= width - reach || y >= height - reach) continue
    const index = x + y * width
    const tone = tones[index]
    if (tone > 246) continue
    const gx = tones[index + reach] - tones[index - reach]
    const gy = tones[index + reach * width] - tones[index - reach * width]
    const magnitude = Math.sqrt(gx * gx + gy * gy)
    const cross = tone < 132 && random() < 0.32
    let angle = (cross ? 1.3 : -0.78) + 0.16 * Math.sin((x + y * 0.6) / (62 * scale))
    if (magnitude > 9 && !cross) {
      const tangent = Math.atan2(-gx, gy)
      const delta = tangent - angle
      angle += Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta)) * Math.min(0.5, (magnitude - 9) / 55)
    }
    angle += (random() - 0.5) * 0.24
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    const length = Math.max(2, Math.round(scale * (4 + random() * 15)))
    const pressure = 0.5 + random()
    for (let j = 1 - length; j < length; j++) {
      const u = x + j * dx
      const v = y + j * dy
      if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) continue
      const a = Math.floor(u)
      const b = Math.floor(v)
      const p = b * width + a
      const weight = pressure * (1 - (j * j) / (length * length))
      const mixX = u - a
      const mixY = v - b
      coverage[p] += weight * (1 - mixX) * (1 - mixY)
      coverage[p + 1] += weight * mixX * (1 - mixY)
      coverage[p + width] += weight * (1 - mixX) * mixY
      coverage[p + width + 1] += weight * mixX * mixY
    }
  }
  return coverage
}

function paint(data: Plane, pixel: number, value: number) {
  const index = pixel * 4
  data[index] = data[index + 1] = data[index + 2] = value
  data[index + 3] = 255
}

export function renderPencil(source: ImageData): PencilStudies {
  const { width, height } = source
  const scale = Math.max(0.5, Math.max(width, height) / 1200)
  const light = gray(source)
  const scratch = new Uint8ClampedArray(light.length)
  const fine = blur(light, scratch, width, Math.max(1, Math.round(scale)))
  const middle = blur(fine, scratch, width, Math.max(1, Math.round(2.9 * scale)))
  const soft = blur(middle, scratch, width, Math.round(8 * scale))
  const broad = blur(soft, scratch, width, Math.round(14 * scale))
  const hatching = strokes(middle, width, height, scale)
  const random = pencilSeed()
  const sample = Math.max(1, Math.round(3 * scale))
  const step = sample * width
  const line = new ImageData(width, height)
  const values = new ImageData(width, height)
  const final = new ImageData(width, height)
  const masses = new ImageData(width, height)

  for (let i = 0; i < light.length; i++) {
    const x = i % width
    const left = x > 0 ? i - 1 : i
    const right = x < width - 1 ? i + 1 : i
    const top = i >= width ? i - width : i
    const bottom = i < light.length - width ? i + width : i
    const gx = fine[right] - fine[left]
    const gy = fine[bottom] - fine[top]
    const gradient = Math.sqrt(gx * gx + gy * gy)
    // Diferencias de escala de un solo signo para marcar el lado en sombra
    // del borde sin crear un segundo contorno en el lado iluminado.
    const texture = fine[i] - light[i]
    const ridge = middle[i] - fine[i]
    const form = soft[i] - middle[i]
    const edge = Math.max(0, gradient * 0.86 + ridge * 3.9 + texture * 0.68 + form * 0.9 - 8)
    const contour = (edge * 268) / (edge + 91)

    // La silueta se simplifica a gran escala. En bordes de mucho contraste
    // se recupera parte de la forma para evitar franjas alrededor del pelo.
    const tone = 0.36 * fine[i] + 0.64 * middle[i]
    const mean = broad[i] * 0.68 + soft[i] * 0.32
    const separation = middle[i] - mean
    const shape = mean + separation * Math.min(0.9, Math.abs(separation) / 78)

    // En el estudio de línea, los máximos locales del gradiente ayudan a
    // perfilar el borde. El contraste medio filtra el ruido fino de la piel.
    const sx = middle[x < sample ? i : i - sample] - middle[x + sample >= width ? i : i + sample]
    const sy = middle[i < step ? i : i - step] - middle[i + step >= light.length ? i : i + step]
    const slope = Math.sqrt(sx * sx + sy * sy)
    const horizontal = Math.abs(gx) > Math.abs(gy)
    const inc = horizontal ? 1 : width
    const inside = horizontal ? x > 1 && x + 2 < width : i >= width * 2 && i + width * 2 < light.length
    const gain = Math.abs(horizontal ? gx : gy)
    const adjacent = inside
      ? Math.max(Math.abs(fine[i - inc * 2] - fine[i]), Math.abs(fine[i + inc * 2] - fine[i]))
      : gain
    const peak = Math.min(1, Math.max(0, 0.8 + (gain - adjacent) / (gain * 0.25 + 1)))
    const clean = Math.min(1, 0.17 + slope / 34 + edge / 210)
    const outline = Math.max(
      0,
      edge * clean * 0.9 + peak * Math.min(48, slope) * Math.min(1, gradient / 14) - 5,
    )
    paint(line.data, i, 255 - (outline * 257) / (outline + 70))
    paint(values.data, i, tone < 48 ? 34 : tone < 99 ? 86 : tone < 149 ? 145 : tone < 201 ? 202 : 255)
    paint(masses.data, i, shape < 84 ? 78 : shape < 151 ? 166 : shape < 204 ? 223 : 255)

    // La presión crece de forma no lineal. Las luces quedan en blanco y la
    // textura del papel sólo aparece donde se deposita grafito.
    const density = Math.max(0, 1 - tone / 248)
    const ink = 215 * density * Math.sqrt(density) * (0.78 + 0.22 * density)
    const detail = texture * 0.34 + ridge * 0.58 + form * 0.46
    const weight = Math.min(1, density * 3.2) * (1 - density * 0.32)
    const tooth = (random() + random() - 1) * 31
    const hatch = Math.min(3.2, hatching[i] * scale) - 0.9
    const graphite = ink + detail + contour * (0.56 - 0.23 * density) + weight * (tooth + hatch * 20)
    paint(final.data, i, 255 - graphite)
  }
  return { line, values, final, masses }
}
