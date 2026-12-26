import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterAll, describe, expect, it } from 'vitest'
import { isNativeApp } from './offline'

const stage = mkdtempSync(join(tmpdir(), 'loomis-sw-'))
const output = resolve(stage, 'dist')
const root = 'https://taller.example/loomis/'
const write = (path: string, data: string) => writeFileSync(resolve(output, path), data)
mkdirSync(resolve(output, 'vision'), { recursive: true })
write('index.html', '<title>Loomis</title>')
write('estilo.css', 'a{}')
write('vision/modelo 1.task', 'a')
write('vision/vision_wasm_internal.wasm', 'b')
write('vision/vision_wasm_nosimd_internal.wasm', 'c')

function compileWorker() {
  execFileSync(process.execPath, [resolve('scripts/offline.mjs')], { cwd: stage })
  return readFileSync(resolve(output, 'sw.js'), 'utf8')
}

/** Ejecuta el service worker generado con una caché en memoria. */
function run(script: string, stored: Map<string, Set<string>>, simd = true) {
  const handlers: Record<string, (event: unknown) => void> = {}
  const downloads: string[] = []
  const self = {
    registration: { scope: root },
    clients: { claim: async () => {} },
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
  }
  const caches = {
    keys: async () => [...stored.keys()],
    delete: async (key: string) => stored.delete(key),
    open: async (name: string) => {
      const cache = stored.get(name) ?? new Set<string>()
      stored.set(name, cache)
      return {
        keys: async () => [...cache].map((url) => ({ url })),
        addAll: async (requests: { url: string }[]) => {
          for (const { url } of requests) {
            downloads.push(url.slice(root.length))
            cache.add(url)
          }
        },
      }
    },
  }
  class Request {
    constructor(public url: string) {}
  }
  const WebAssembly = { validate: () => simd }
  runInNewContext(script, { self, caches, Request, URL, Set, Map, Uint8Array, WebAssembly })
  const fire = async (type: string) => {
    let work: Promise<unknown> | undefined
    handlers[type]({ waitUntil: (promise: Promise<unknown>) => (work = promise) })
    await work
  }
  return { downloads, install: () => fire('install'), activate: () => fire('activate') }
}

afterAll(() => rmSync(stage, { recursive: true, force: true }))

describe('precaché para GitHub Pages', () => {
  it('incluye recursos locales con rutas relativas y excluye su propio código', () => {
    const script = compileWorker()
    expect(script).toContain('"index.html"')
    expect(script).toContain('"vision/modelo%201.task"')
    expect(script).not.toContain('"sw.js"')
    expect(script).not.toMatch(/__APP__|__VISION__|ARCHIVOS|\/\* VISION/)
  })

  it('repite la versión al reconstruir sin cambios', () => {
    expect(compileWorker()).toBe(compileWorker())
  })

  it('un cambio de CSS no vuelve a descargar los modelos, y uno de modelo sí', async () => {
    const stored = new Map([[`loomis:${root}:version-anterior`, new Set(['viejo'])]])
    stored.set('otra-app', new Set())
    const first = run(compileWorker(), stored)
    await first.install()
    expect(first.downloads).toContain('vision/modelo%201.task')
    await first.activate()
    // Se retira la caché única de la versión anterior, y nunca las de otras apps.
    expect([...stored.keys()].filter((key) => !key.startsWith(`loomis:${root}:`))).toEqual(['otra-app'])
    expect(stored.size).toBe(3)

    write('estilo.css', 'b{}')
    const styles = run(compileWorker(), stored)
    await styles.install()
    expect(styles.downloads.sort()).toEqual(['estilo.css', 'index.html'])
    await styles.activate()
    expect(stored.size).toBe(3)

    write('vision/modelo 1.task', 'z')
    const model = run(compileWorker(), stored)
    await model.install()
    expect(model.downloads.every((path) => path.startsWith('vision/'))).toBe(true)
    expect(model.downloads).toContain('vision/modelo%201.task')
  })

  it.each([
    [true, 'vision/vision_wasm_internal.wasm'],
    [false, 'vision/vision_wasm_nosimd_internal.wasm'],
  ])('descarga solo la variante de WebAssembly que usa el navegador (SIMD: %s)', async (simd, file) => {
    const worker = run(compileWorker(), new Map(), simd)
    await worker.install()
    expect(worker.downloads.filter((path) => path.endsWith('.wasm'))).toEqual([file])
  })
})

it('la app nativa de Capacitor no registra el service worker', () => {
  expect(isNativeApp({ Capacitor: { isNativePlatform: () => true } })).toBe(true)
  // La biblioteca de Capacitor también puede cargarse en la web.
  expect(isNativeApp({ Capacitor: { isNativePlatform: () => false } })).toBe(false)
  expect(isNativeApp({})).toBe(false)
})
