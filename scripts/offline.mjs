import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const template = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
const output = 'dist'
const files = readdirSync(output, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(output, join(entry.parentPath, entry.name)))
  .filter((path) => path !== 'sw.js')
  .sort()

// Una foto o un modelo pueden cambiar conservando el mismo nombre.
function group(paths) {
  const hash = createHash('sha256')
  let bytes = 0
  for (const path of paths) {
    const data = readFileSync(join(output, path))
    bytes += data.length
    hash.update(JSON.stringify([path, data.length])).update(data)
  }
  const version = hash.digest('hex').slice(0, 20)
  const urls = paths.map((path) => path.split(sep).map(encodeURIComponent).join('/'))
  return { version, urls, bytes }
}

// Los modelos y el WebAssembly casi nunca cambian. Con su propia versión, un
// cambio de CSS o JavaScript no obliga a descargarlos otra vez.
const isVision = (path) => path.startsWith('vision' + sep)
const vision = group(files.filter(isVision))
const app = group(files.filter((path) => !isVision(path)))
const script = template
  .replace('__APP__', app.version)
  .replace('__VISION__', vision.version)
  .replace('/* ARCHIVOS */ []', () => JSON.stringify(app.urls, null, 2))
  .replace('/* VISION */ []', () => JSON.stringify(vision.urls, null, 2))

writeFileSync(join(output, 'sw.js'), script)
for (const [name, { urls, bytes, version }] of Object.entries({ app, vision }))
  console.log(
    `Sin conexión · ${name} · ${urls.length} archivos · ${(bytes / 1e6).toFixed(2)} MB · ${version}`,
  )
