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
const hash = createHash('sha256').update(template)
let bytes = 0
for (const path of files) {
  const data = readFileSync(join(output, path))
  bytes += data.length
  hash.update(JSON.stringify([path, data.length])).update(data)
}
const version = hash.digest('hex').slice(0, 20)
const urls = files.map((path) => path.split(sep).map(encodeURIComponent).join('/'))
const script = template
  .replace('__VERSION__', version)
  .replace('/* ARCHIVOS */ []', () => JSON.stringify(urls, null, 2))

writeFileSync(join(output, 'sw.js'), script)
console.log(`Sin conexión · ${files.length} archivos · ${(bytes / 1e6).toFixed(2)} MB · ${version}`)
