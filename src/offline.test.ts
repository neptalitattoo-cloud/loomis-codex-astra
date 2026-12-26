import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const stage = mkdtempSync(join(tmpdir(), 'loomis-sw-'))
const output = resolve(stage, 'dist')
mkdirSync(resolve(output, 'vision'), { recursive: true })
writeFileSync(resolve(output, 'index.html'), '<title>Loomis</title>')
writeFileSync(resolve(output, 'vision/modelo 1.task'), 'a')
writeFileSync(resolve(output, 'vision/vision.wasm'), 'b')

function compileWorker() {
  execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd: stage })
  return readFileSync(resolve(output, 'sw.js'), 'utf8')
}

afterAll(() => rmSync(stage, { recursive: true, force: true }))

describe('precaché para GitHub Pages', () => {
  it('incluye recursos locales con rutas relativas y excluye su propio código', () => {
    const script = compileWorker()
    expect(script).toContain('"index.html"')
    expect(script).toContain('"vision/modelo%201.task"')
    expect(script).toContain('"vision/vision.wasm"')
    expect(script).not.toContain('"sw.js"')
    expect(script).not.toContain('__VERSION__')
  })

  it('repite la versión al reconstruir y la cambia al modificar un modelo', () => {
    const original = compileWorker()
    expect(compileWorker()).toBe(original)
    writeFileSync(resolve(output, 'vision/modelo 1.task'), 'c')
    expect(compileWorker()).not.toBe(original)
  })
})
